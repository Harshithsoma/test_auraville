import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { once } from "node:events";
import test from "node:test";
import { confirmTestDatabase } from "./local-test-database";

test("Batch 1 isolated identity boundaries", { timeout: 45_000 }, async (t) => {
  assert.equal(process.env.RUN_BATCH1_DB_TESTS, "1");
  await confirmTestDatabase(["auraville_phase14a_lab"]);
  const { prisma } = await import("../src/prisma/prisma.service");
  const { env } = await import("../src/config/env");
  const auth = await import("../src/modules/auth/auth.service");
  const { createApp } = await import("../src/app");
  const { hashOtpChallenge } = await import("../src/utils/otp-challenge");
  const { passwordHash } = await import("../src/utils/password");
  const { signAccessToken, signRefreshToken } = await import("../src/utils/jwt");
  const { sha256 } = await import("../src/utils/hash");
  const key = "b1-" + Date.now();
  const email = key + "@example.invalid";
  const absent = key + "-absent@example.invalid";
  const signupEmail = key + "-signup@example.invalid";
  const password = randomUUID();
  const nextPassword = randomUUID();
  const otp = "526817";
  const owner = await prisma.user.create({ data: { email, passwordHash: await passwordHash(password) } });
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = "http://127.0.0.1:" + address.port;
  const code = (status: number) => (error: unknown) => error instanceof Error && (error as { statusCode?: number }).statusCode === status;
  const protectedRead = (path: string, token?: string) => fetch(base + path, { headers: token ? { authorization: "Bearer " + token } : {} });
  async function insert(purpose: "LOGIN" | "PASSWORD_RESET" | "SIGNUP", dest = email, expires = Date.now() + 120_000) {
    return prisma.otpChallenge.create({ data: {
      identifier: dest, identifierType: "EMAIL", channel: "EMAIL", purpose, expiresAt: new Date(expires),
      maxAttempts: env.OTP_MAX_ATTEMPTS, codeHash: hashOtpChallenge({ identifier: dest, purpose, otp })
    } });
  }
  async function clear(purpose: "LOGIN" | "PASSWORD_RESET") {
    await prisma.otpChallenge.deleteMany({ where: { identifier: email, purpose } });
  }
  async function login() { return auth.loginWithPassword({ identifier: email, password }); }
  const trials: { protected: number[]; refresh: number[] } = { protected: [], refresh: [] };
  const time = async <T>(bucket: number[], fn: () => Promise<T>) => {
    const start = performance.now(); const result = await fn(); bucket.push(performance.now() - start); return result;
  };
  try {
    await t.test("password login, server-side role, protected-read timing, and family logout", async () => {
      const signed = await login();
      assert.equal((await protectedRead("/auth/me")).status, 401);
      for (let i = 0; i < 6; i++) assert.equal((await time(trials.protected, () => protectedRead("/auth/me", signed.data.accessToken))).status, 200);
      assert.equal((await protectedRead("/admin/products", signed.data.accessToken)).status, 403);
      assert.equal((await protectedRead("/auth/me", signed.data.accessToken + "x")).status, 401);
      assert.equal((await protectedRead("/orders/not-an-owned-order", signed.data.accessToken)).status, 404);
      assert.equal((await protectedRead("/account/addresses", signed.data.accessToken)).status, 200);
      const jwt = (await import("jsonwebtoken")).default;
      const claims = jwt.decode(signed.data.accessToken) as { sub: string; familyId: string; role: "USER" };
      const expired = jwt.sign({ type: "access", familyId: claims.familyId, role: claims.role }, env.JWT_ACCESS_SECRET, { subject: claims.sub, issuer: "auraville-api", audience: "auraville-access", expiresIn: -1 });
      assert.equal((await protectedRead("/auth/me", expired)).status, 401);
      const wrong = signAccessToken({ sub: owner.id, role: "USER", familyId: "unpersisted-family" });
      assert.equal((await protectedRead("/auth/me", wrong)).status, 401);
      assert.equal((await protectedRead("/auth/me", signed.data.accessToken)).status, 200);
      await auth.logoutSession(signed.refreshToken);
      assert.equal((await protectedRead("/auth/me", signed.data.accessToken)).status, 401);
      await assert.rejects(auth.refreshSession(signed.refreshToken), code(401));
    });
    await t.test("refresh rotation, overlapping replay revokes the whole family, no replacement survives", async () => {
      let session = await login();
      for (let i = 0; i < 6; i++) session = await time(trials.refresh, () => auth.refreshSession(session.refreshToken));
      const competed = await Promise.allSettled([auth.refreshSession(session.refreshToken), auth.refreshSession(session.refreshToken)]);
      const winner = competed.find(r => r.status === "fulfilled");
      assert.equal(competed.filter(r => r.status === "fulfilled").length, 1);
      assert.ok(winner?.status === "fulfilled");
      const family = await prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: sha256(session.refreshToken) } });
      assert.equal(await prisma.refreshToken.count({ where: { familyId: family.familyId, revokedAt: null } }), 0);
      assert.equal((await protectedRead("/auth/me", winner.value.data.accessToken)).status, 401);
      const signed = await login();
      await Promise.allSettled([auth.refreshSession(signed.refreshToken), auth.logoutSession(signed.refreshToken)]);
      const old = await prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: sha256(signed.refreshToken) } });
      assert.equal(await prisma.refreshToken.count({ where: { familyId: old.familyId, revokedAt: null } }), 0);
    });
    await t.test("account deactivation and current admin role block stale access and refresh", async () => {
      const signed = await login();
      await prisma.user.update({ where: { id: owner.id }, data: { isActive: false } });
      assert.equal((await protectedRead("/auth/me", signed.data.accessToken)).status, 401);
      await assert.rejects(auth.refreshSession(signed.refreshToken), code(401));
      await prisma.user.update({ where: { id: owner.id }, data: { isActive: true, role: "ADMIN" } });
      const admin = await login();
      assert.equal((await protectedRead("/admin/products", admin.data.accessToken)).status, 200);
      await prisma.user.update({ where: { id: owner.id }, data: { role: "USER" } });
      assert.equal((await protectedRead("/admin/products", admin.data.accessToken)).status, 401);
      await assert.rejects(auth.refreshSession(admin.refreshToken), code(401));
    });
    await t.test("account-existence replies are neutral and challenge sends serialize", async () => {
      await clear("LOGIN");
      const [known, unknown] = await Promise.all([auth.loginOtpSend({ identifier: email }), auth.loginOtpSend({ identifier: absent })]);
      assert.deepEqual(known, unknown);
      assert.equal(await prisma.otpChallenge.count({ where: { identifier: absent } }), 0);
      await Promise.all([auth.loginOtpSend({ identifier: email }), auth.loginOtpSend({ identifier: email })]);
      assert.equal(await prisma.otpChallenge.count({ where: { identifier: email, purpose: "LOGIN" } }), 1);
      for (const identifier of [email, absent]) {
        await assert.rejects(auth.loginOtpVerify({ identifier, otp: "invalid" }), code(400));
      }
    });
    await t.test("registration claims one pending OTP and creates exactly one active family", async () => {
      const phone = "+919811" + String(Date.now()).slice(-6);
      await auth.signupOtpSend({ name: "Synthetic", email: signupEmail, phone, password });
      const pending = await prisma.pendingSignup.findFirstOrThrow({ where: { email: signupEmail } });
      await prisma.otpChallenge.update({ where: { id: pending.otpChallengeId }, data: {
        codeHash: hashOtpChallenge({ identifier: signupEmail, purpose: "SIGNUP", otp })
      } });
      const results = await Promise.allSettled([auth.signupOtpVerify({ email: signupEmail, otp }), auth.signupOtpVerify({ email: signupEmail, otp })]);
      assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
      const user = await prisma.user.findUniqueOrThrow({ where: { email: signupEmail } });
      assert.equal(user.role, "USER");
      assert.equal(await prisma.refreshToken.count({ where: { userId: user.id, revokedAt: null } }), 1);
      assert.ok((await prisma.pendingSignup.findUniqueOrThrow({ where: { id: pending.id } })).consumedAt);
    });
    await t.test("OTP expiry, replay, attempt saturation and resend carry-over", async () => {
      await clear("LOGIN");
      await insert("LOGIN", email, Date.now() - 1000);
      await assert.rejects(auth.loginOtpVerify({ identifier: email, otp }), code(400));
      await clear("LOGIN");
      const row = await insert("LOGIN");
      const results = await Promise.allSettled([auth.loginOtpVerify({ identifier: email, otp }), auth.loginOtpVerify({ identifier: email, otp })]);
      assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
      assert.ok((await prisma.otpChallenge.findUniqueOrThrow({ where: { id: row.id } })).consumedAt);
      await clear("LOGIN");
      const attempts = await insert("LOGIN");
      await Promise.allSettled(Array.from({ length: env.OTP_MAX_ATTEMPTS + 2 }, () => auth.loginOtpVerify({ identifier: email, otp: "000000" })));
      assert.equal((await prisma.otpChallenge.findUniqueOrThrow({ where: { id: attempts.id } })).attempts, env.OTP_MAX_ATTEMPTS);
      await assert.rejects(auth.loginOtpVerify({ identifier: email, otp }), code(400));
      await auth.loginOtpSend({ identifier: email });
      assert.equal(await prisma.otpChallenge.count({ where: { identifier: email, purpose: "LOGIN" } }), 1);
      await prisma.otpChallenge.update({ where: { id: attempts.id }, data: { attempts: 2, createdAt: new Date(Date.now() - 60_000) } });
      await auth.loginOtpSend({ identifier: email });
      const newRow = await prisma.otpChallenge.findFirstOrThrow({ where: { identifier: email, purpose: "LOGIN", consumedAt: null } });
      assert.equal(newRow.maxAttempts, env.OTP_MAX_ATTEMPTS - 2);
    });
    await t.test("overlapping recovery consumes once and revokes every old family", async () => {
      const [a, b] = await Promise.all([login(), login()]);
      assert.deepEqual(await auth.forgotPasswordOtpSend({ identifier: email }), await auth.forgotPasswordOtpSend({ identifier: absent }));
      await clear("PASSWORD_RESET");
      await clear("LOGIN");
      await insert("LOGIN");
      await assert.rejects(auth.forgotPasswordReset({ identifier: email, otp, newPassword: nextPassword }), code(400));
      await insert("PASSWORD_RESET");
      const results = await Promise.allSettled([auth.forgotPasswordReset({ identifier: email, otp, newPassword: nextPassword }),
        auth.forgotPasswordReset({ identifier: email, otp, newPassword: nextPassword })]);
      assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
      for (const session of [a, b]) {
        assert.equal((await protectedRead("/auth/me", session.data.accessToken)).status, 401);
        await assert.rejects(auth.refreshSession(session.refreshToken), code(401));
      }
      assert.equal(await prisma.refreshToken.count({ where: { userId: owner.id, revokedAt: null } }), 0);
      await assert.rejects(login(), code(401));
      const current = await auth.loginWithPassword({ identifier: email, password: nextPassword });
      const { updateUserPassword } = await import("../src/modules/account/account.service");
      await updateUserPassword({ userId: owner.id, currentPassword: nextPassword, newPassword: password });
      assert.equal((await protectedRead("/auth/me", current.data.accessToken)).status, 401);
    });
    await t.test("legacy customer cookies can rehydrate, not legacy privileged cookies", async () => {
      const jwt = (await import("jsonwebtoken")).default;
      const legacy = (familyId: string) => jwt.sign({ sub: owner.id, familyId, type: "refresh" }, env.JWT_REFRESH_SECRET, { expiresIn: "1h" });
      const fresh = signRefreshToken({ sub: owner.id, familyId: "b1-test", role: "USER" });
      assert.ok(fresh.expiresAt > new Date());
      const familyId = key + "-legacy";
      const token = legacy(familyId);
      await prisma.refreshToken.create({ data: { userId: owner.id, familyId, tokenHash: sha256(token), expiresAt: fresh.expiresAt, createdAt: new Date(0) } });
      await assert.rejects(auth.refreshSession(token), code(401));
      const family = key + "-legacy-live";
      const live = legacy(family);
      await prisma.refreshToken.create({ data: { userId: owner.id, familyId: family, tokenHash: sha256(live), expiresAt: fresh.expiresAt, createdAt: new Date(Date.now() + 1000) } });
      assert.ok((await auth.refreshSession(live)).data.accessToken);
      await prisma.user.update({ where: { id: owner.id }, data: { role: "ADMIN" } });
      await assert.rejects(auth.refreshSession(live), code(401));
    });
    for (const [name, ms] of Object.entries(trials)) {
      ms.sort((a,b) => a-b);
      t.diagnostic(`${name}: candidate only n=${ms.length}, median=${(((ms[2] ?? 0) + (ms[3] ?? 0)) / 2).toFixed(1)} ms`);
    }
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await prisma.pendingSignup.deleteMany({ where: { email: { in: [email, signupEmail] } } });
    await prisma.otpChallenge.deleteMany({ where: { identifier: { in: [email, signupEmail] } } });
    await prisma.user.deleteMany({ where: { email: { in: [email, signupEmail] } } });
    await prisma.$disconnect();
  }
});
