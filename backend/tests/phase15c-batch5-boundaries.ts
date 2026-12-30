import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { confirmTestDatabase } from "./local-test-database";

test("Batch 5 private responses, origin validation and diagnostics", { timeout: 20_000 }, async t => {
  assert.equal(process.env.RUN_BATCH5_DB_TESTS, "1");
  await confirmTestDatabase(["auraville_phase14a_lab"]);
  const { prisma } = await import("../src/prisma/prisma.service");
  const { createApp } = await import("../src/app");
  const { env } = await import("../src/config/env");
  const { passwordHash } = await import("../src/utils/password");
  const { sendEmailOtp } = await import("../src/utils/otp-delivery");
  const { fixtureAccessToken } = await import("./fixture-access-token");
  const tag = "b5-" + Date.now();
  const password = randomUUID();
  const userA = await prisma.user.create({ data: { email: tag + "-a@example.invalid", passwordHash: await passwordHash(password) } });
  const userB = await prisma.user.create({ data: { email: tag + "-b@example.invalid" } });
  const admin = await prisma.user.create({ data: { email: tag + "-admin@example.invalid", role: "ADMIN" } });
  const tokens = await Promise.all([userA, userB, admin].map(user => fixtureAccessToken(prisma, user)));
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const api = "http://127.0.0.1:" + addr.port;
  const get = (path: string, token?: string) => fetch(api + path, { headers: token ? { Authorization: "Bearer " + token } : {} });
  const privateHeaders = (response: Response) => {
    assert.match(response.headers.get("cache-control") ?? "", /private.*no-store/i);
    const vary = response.headers.get("vary") ?? "";
    for (const value of ["Origin", "Authorization", "Cookie"]) assert.ok(vary.split(/,\s*/).includes(value));
    assert.match(response.headers.get("x-request-id") ?? "", /^[0-9a-f-]{36}$/);
  };
  const origin = new URL(env.FRONTEND_URL).origin;
  try {
    await t.test("private representations never have public cache semantics", async () => {
      const paths = ["/auth/me", "/account/addresses", "/cart/items", "/orders", "/orders/not-found",
        "/admin/orders", "/admin/products", "/admin/dashboard/metrics", "/reviews/verified/prompt"];
      for (const path of paths) {
        for (const token of [tokens[0], tokens[1], undefined, tokens[2]]) {
          const response = await get(path, token);
          privateHeaders(response);
          await response.arrayBuffer();
        }
      }
      const [a, b, guest] = await Promise.all([get("/auth/me", tokens[0]), get("/auth/me", tokens[1]), get("/auth/me")]);
      assert.equal((await a.json()).data.user.email, userA.email);
      assert.equal((await b.json()).data.user.email, userB.email);
      assert.equal(guest.status, 401);
      assert.equal((await get("/admin/orders", tokens[0])).status, 403);
      assert.equal((await get("/admin/orders", tokens[2])).status, 200);
      const publicResponse = await get("/products");
      assert.equal(publicResponse.status, 200);
      assert.doesNotMatch(publicResponse.headers.get("cache-control") ?? "", /private/);
      const search = await get("/catalog/search?search=Palmyra");
      assert.equal(search.headers.get("cache-control"), "no-store");
    });

    await t.test("cookie bootstrap requires a refresh cookie and does not replace refresh CSRF checks", async () => {
      const login = await fetch(api + "/auth/login/password", {
        method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: userA.email, password })
      });
      assert.equal(login.status, 200);
      privateHeaders(login);
      const setCookies = login.headers.getSetCookie();
      assert.equal(setCookies.length, 2);
      for (const cookie of setCookies) {
        assert.match(cookie, /HttpOnly/);
        assert.match(cookie, /SameSite=Lax/);
        assert.doesNotMatch(cookie, /Domain=/i);
      }
      const cookie = setCookies.map(value => value.split(";")[0]).join("; ");
      const noCookie = await get("/auth/csrf");
      assert.equal(noCookie.status, 401);
      privateHeaders(noCookie);
      const before = await prisma.refreshToken.count({ where: { userId: userA.id } });
      const bootstrap = await fetch(api + "/auth/csrf", { headers: { Origin: origin, Cookie: cookie } });
      assert.equal(bootstrap.status, 204);
      privateHeaders(bootstrap);
      assert.equal(bootstrap.headers.get("access-control-allow-origin"), origin);
      assert.equal(bootstrap.headers.get("access-control-allow-credentials"), "true");
      assert.equal(bootstrap.headers.get("x-csrf-token"), login.headers.get("x-csrf-token"));
      assert.equal(await prisma.refreshToken.count({ where: { userId: userA.id } }), before);

      const unsafe = await fetch(api + "/auth/csrf", { headers: { Origin: "https://unknown.example.invalid", Cookie: cookie } });
      assert.equal(unsafe.status, 403);
      privateHeaders(unsafe);
      assert.equal(unsafe.headers.get("x-csrf-token"), null);
      assert.equal(unsafe.headers.get("access-control-allow-origin"), null);

      const preflight = await fetch(api + "/auth/refresh", { method: "OPTIONS", headers: {
        Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "X-CSRF-Token"
      } });
      assert.equal(preflight.status, 204);
      assert.match(preflight.headers.get("access-control-allow-headers") ?? "", /X-CSRF-Token/i);
      const absent = await fetch(api + "/auth/refresh", { method: "POST", headers: { Origin: origin, Cookie: cookie } });
      assert.equal(absent.status, 403);
      const refreshed = await fetch(api + "/auth/refresh", { method: "POST", headers: {
        Origin: origin, Cookie: cookie, "X-CSRF-Token": bootstrap.headers.get("x-csrf-token")!
      } });
      assert.equal(refreshed.status, 200);
      privateHeaders(refreshed);
      assert.equal((await refreshed.json()).data.user.id, userA.id);
    });

    await t.test("OTP diagnostics exclude codes and destinations", async () => {
      const original = console.log;
      const logged: unknown[][] = [];
      console.log = (...args: unknown[]) => { logged.push(args); };
      try {
        await sendEmailOtp({ email: tag + "@example.invalid", otp: "724615", purpose: "PASSWORD_RESET" });
      } finally {
        console.log = original;
      }
      assert.deepEqual(logged, [["otp_delivery_simulated", { channel: "email", purpose: "PASSWORD_RESET" }]]);
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await prisma.user.deleteMany({ where: { id: { in: [userA.id, userB.id, admin.id] } } });
    await prisma.$disconnect();
  }
});
