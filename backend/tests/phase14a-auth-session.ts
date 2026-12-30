import assert from "node:assert/strict";
import { confirmTestDatabase } from "./local-test-database";
import { once } from "node:events";
import test from "node:test";

test("Phase 14A local refresh and account session boundary", { timeout: 20_000 }, async t => {
  assert.equal(process.env.RUN_PHASE14A_DB_TESTS, "1");
  await confirmTestDatabase(["auraville_phase14a_lab"]);
  assert.equal(process.env.NODE_ENV, "test");
  const target = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(target.pathname, "/auraville_phase14a_lab");
  assert.equal(process.env.RAZORPAY_API_BASE_URL, "http://127.0.0.1:8091");
  assert.equal(process.env.OTP_DELIVERY_MODE, "dev_log");
  const { prisma } = require("../src/prisma/prisma.service") as typeof import("../src/prisma/prisma.service");
  const [database] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(database?.name, "auraville_phase14a_lab");
  const { createApp } = require("../src/app") as typeof import("../src/app");
  const { signRefreshToken } = require("../src/utils/jwt") as typeof import("../src/utils/jwt");
  const { sha256 } = require("../src/utils/hash") as typeof import("../src/utils/hash");
  const { env } = require("../src/config/env") as typeof import("../src/config/env");
  const origin = createApp().listen(0, "127.0.0.1");
  await once(origin, "listening");
  const addr = origin.address();
  assert.ok(addr && typeof addr === "object");
  const path = "http://127.0.0.1:" + addr.port;
  const prefix = "p14a-auth-" + Date.now();
  const owner = await prisma.user.create({ data: { email: prefix + "@example.invalid" } });
  const csrf = "fixture-csrf-only";
  async function establish(suffix: string, state: "live" | "expired" | "revoked" = "live") {
    const familyId = prefix + "-" + suffix;
    const issued = signRefreshToken({ sub: owner.id, familyId, role: owner.role });
    await prisma.refreshToken.create({ data: {
      userId: owner.id, familyId, tokenHash: sha256(issued.token), expiresAt: state === "expired" ? new Date(0) : issued.expiresAt,
      revokedAt: state === "revoked" ? new Date() : null
    } });
    return { familyId, token: issued.token };
  }
  function post(endpoint: "refresh" | "logout", token?: string, header?: string, cookie = csrf) {
    return fetch(path + "/auth/" + endpoint, { method: "POST", headers: {
      ...(token ? { cookie: env.REFRESH_COOKIE_NAME + "=" + token + "; " + env.CSRF_COOKIE_NAME + "=" + cookie } : {}),
      ...(header ? { "x-csrf-token": header } : {})
    } });
  }
  try {
    await t.test("a missing refresh cookie is 401; a cookie-bearing refresh cannot skip CSRF", async () => {
      assert.equal((await post("refresh")).status, 401);
      const fixture = await establish("csrf");
      assert.equal((await post("refresh", fixture.token)).status, 403);
      assert.equal((await post("refresh", fixture.token, "mismatch")).status, 403);
      const rows = await prisma.refreshToken.findMany({ where: { familyId: fixture.familyId } });
      assert.equal(rows.length, 1);
      assert.equal(rows[0]?.revokedAt, null);
    });
    await t.test("real rotation, backend identity and subsequent reuse detection", async () => {
      const fixture = await establish("rotation");
      const response = await post("refresh", fixture.token, csrf);
      assert.equal(response.status, 200);
      const rotatedCookies = response.headers.getSetCookie();
      assert.match(rotatedCookies.find(c => c.startsWith(env.REFRESH_COOKIE_NAME + "=")) ?? "", /HttpOnly; SameSite=Lax/i);
      const result = await response.json() as { data: { accessToken: string; user: { id: string } } };
      assert.equal(result.data.user.id, owner.id);
      const me = await fetch(path + "/auth/me", { headers: { authorization: "Bearer " + result.data.accessToken } });
      assert.equal(me.status, 200);
      assert.equal((await post("refresh", fixture.token, csrf)).status, 401);
      assert.equal(await prisma.refreshToken.count({ where: { familyId: fixture.familyId, revokedAt: null } }), 0);
    });
    await t.test("expired/revoked sessions and explicit logout stay definitively invalid", async () => {
      for (const state of ["expired", "revoked"] as const) {
        const row = await establish(state, state);
        assert.equal((await post("refresh", row.token, csrf)).status, 401);
      }
      const fixture = await establish("logout");
      const response = await post("logout", fixture.token, csrf);
      assert.equal(response.status, 200);
      assert.equal(await prisma.refreshToken.count({ where: { familyId: fixture.familyId, revokedAt: null } }), 0);
      assert.equal((await post("refresh", fixture.token, csrf)).status, 401);
    });
  } finally {
    origin.closeAllConnections();
    await new Promise<void>(resolve => origin.close(() => resolve()));
    await prisma.refreshToken.deleteMany({ where: { userId: owner.id } });
    await prisma.user.delete({ where: { id: owner.id } });
    await prisma.$disconnect();
  }
});
