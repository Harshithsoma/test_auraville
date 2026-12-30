import { AuthIdentifierType, OtpPurpose, Prisma, type OtpChallenge } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { env } from "../../config/env";
import { prisma } from "../../prisma/prisma.service";
import { resolveIdentifier } from "../../utils/identifier";
import { sha256 } from "../../utils/hash";
import { signAccessToken, signRefreshToken, verifyRefreshToken } from "../../utils/jwt";
import { hashOtpChallenge, verifyOtpChallenge, generateOtpCode } from "../../utils/otp-challenge";
import { sendEmailOtp } from "../../utils/otp-delivery";
import { passwordHash, verifyPassword } from "../../utils/password";
import { normalizePhone, PhoneNormalizationError } from "../../utils/phone";
import { logFailure } from "../../utils/diagnostics";
import { HttpError } from "../../utils/http-error";
import { lockSessionUser, replacePassword, revokeSessions } from "./session-state";
import type { AuthMessageResponse, AuthUserResponse, MeResponse, VerifyOtpResponse } from "./auth.types";

type SessionUser = AuthUserResponse;
type SessionResponse = VerifyOtpResponse & { refreshToken: string; refreshExpiresAt: Date };
const invalidCode = () => new HttpError(400, "Invalid or expired OTP");
const invalidCredentials = () => new HttpError(401, "Invalid credentials", undefined, "INVALID_CREDENTIALS");
const unauthorized = () => new HttpError(401, "Unauthorized");
const accepted = { data: { message: "If eligible, a verification code will be sent." } };
const otpWindow = 15 * 60 * 1000;
const resendCooldown = 30_000;

function mapUser(user: SessionUser): AuthUserResponse {
  const { id, email, name, phone, role } = user;
  return { id, email, name, phone, role };
}

async function issueSession(tx: Prisma.TransactionClient, user: SessionUser, familyId: string = randomUUID()): Promise<SessionResponse> {
  const refresh = signRefreshToken({ sub: user.id, familyId, role: user.role });
  await tx.refreshToken.create({
    data: { userId: user.id, familyId, tokenHash: sha256(refresh.token), expiresAt: refresh.expiresAt }
  });
  return {
    data: { user: mapUser(user), accessToken: signAccessToken({ sub: user.id, familyId, role: user.role }) },
    refreshToken: refresh.token, refreshExpiresAt: refresh.expiresAt
  };
}

function normalizedPhone(input: string) {
  try { return normalizePhone(input); } catch (error) {
    if (!(error instanceof PhoneNormalizationError)) throw error;
    throw new HttpError(400, "Invalid identifier", undefined, "INVALID_IDENTIFIER");
  }
}

function findUser(input: string) {
  let identifier: ReturnType<typeof resolveIdentifier>;
  try { identifier = resolveIdentifier(input); } catch (error) {
    if (!(error instanceof PhoneNormalizationError)) throw error;
    throw new HttpError(400, "Invalid identifier", undefined, "INVALID_IDENTIFIER");
  }
  return identifier.identifierType === "EMAIL"
    ? prisma.user.findUnique({ where: { email: identifier.value } })
    : prisma.user.findFirst({ where: { OR: [{ phoneNormalized: identifier.value }, { phone: identifier.value }] } });
}

async function lockOtp(tx: Prisma.TransactionClient, keys: string[]) {
  for (const key of [...new Set(keys)].sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }
}

async function issueCode(tx: Prisma.TransactionClient, email: string, purpose: OtpPurpose) {
  const now = new Date();
  const where = { identifier: email, purpose, createdAt: { gte: new Date(now.getTime() - otpWindow) } };
  const history = await tx.otpChallenge.aggregate({ where, _sum: { attempts: true }, _max: { createdAt: true }, _count: true });
  if (history._count >= 5 || (history._sum.attempts ?? 0) >= env.OTP_MAX_ATTEMPTS ||
      (history._max.createdAt && now.getTime() - history._max.createdAt.getTime() < resendCooldown)) return null;
  const otp = generateOtpCode();
  const challenge = await tx.otpChallenge.create({
    data: {
      identifierType: AuthIdentifierType.EMAIL, identifier: email, purpose, channel: "EMAIL",
      codeHash: hashOtpChallenge({ identifier: email, purpose, otp }),
      expiresAt: new Date(now.getTime() + env.OTP_TTL_MINUTES * 60_000),
      maxAttempts: env.OTP_MAX_ATTEMPTS - (history._sum.attempts ?? 0)
    }
  });
  await tx.otpChallenge.updateMany({
    where: { identifier: email, purpose, consumedAt: null, id: { not: challenge.id } },
    data: { consumedAt: now }
  });
  return { otp, challenge };
}

async function takeCode(tx: Prisma.TransactionClient, challenge: OtpChallenge | null, otp: string): Promise<boolean> {
  if (!challenge) return false;
  const correct = verifyOtpChallenge({
    identifier: challenge.identifier, purpose: challenge.purpose, otp, expectedHash: challenge.codeHash
  });
  const result = await tx.otpChallenge.updateMany({
    where: { id: challenge.id, consumedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: challenge.maxAttempts } },
    data: correct ? { consumedAt: new Date() } : { attempts: { increment: 1 } }
  });
  return correct && result.count === 1;
}

async function deliver(email: string, purpose: OtpPurpose, otp: string) {
  try {
    await sendEmailOtp({ email, purpose, otp });
  } catch {
    // Keep the same response for existing and absent accounts. Never include provider data.
    logFailure("otp_delivery_failed", { status: 502 });
  }
}

export async function signupOtpSend(params: {
  name: string; email: string; phone: string; password: string;
}): Promise<AuthMessageResponse> {
  const email = params.email.trim().toLowerCase();
  const phoneNormalized = normalizedPhone(params.phone);
  const hash = await passwordHash(params.password);
  const issued = await prisma.$transaction(async (tx) => {
    await lockOtp(tx, [`signup-email:${email}`, `signup-phone:${phoneNormalized}`]);
    const where = { OR: [{ email }, { phoneNormalized }, { phone: phoneNormalized }] };
    if (await tx.user.findFirst({ where, select: { id: true } })) return null;
    const recentPhone = await tx.pendingSignup.count({ where: { phoneNormalized, createdAt: { gte: new Date(Date.now() - otpWindow) } } });
    if (recentPhone >= 5) return null;
    const code = await issueCode(tx, email, "SIGNUP");
    if (!code) return null;
    await tx.pendingSignup.updateMany({ where: { OR: [{ email }, { phoneNormalized }], consumedAt: null }, data: { consumedAt: new Date() } });
    await tx.pendingSignup.create({
      data: { email, phoneNormalized, name: params.name.trim(), passwordHash: hash,
        otpChallengeId: code.challenge.id, expiresAt: code.challenge.expiresAt }
    });
    return code;
  });
  if (issued) await deliver(email, "SIGNUP", issued.otp);
  return accepted;
}

export async function signupOtpVerify(params: { phone?: string; email?: string; otp: string }): Promise<SessionResponse> {
  const candidate = await prisma.pendingSignup.findFirst({
    where: { consumedAt: null, ...(params.email ? { email: params.email.trim().toLowerCase() } : { phoneNormalized: normalizedPhone(params.phone ?? "") }) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }]
  });
  if (!candidate) throw invalidCode();
  const result = await prisma.$transaction(async (tx) => {
    await lockOtp(tx, [`signup-email:${candidate.email}`, `signup-phone:${candidate.phoneNormalized}`]);
    const pending = await tx.pendingSignup.findUnique({ where: { id: candidate.id } });
    if (!pending || pending.consumedAt || pending.expiresAt <= new Date()) return null;
    const challenge = await tx.otpChallenge.findUnique({ where: { id: pending.otpChallengeId } });
    if (challenge?.purpose !== "SIGNUP" || challenge.identifier !== pending.email ||
        !await takeCode(tx, challenge, params.otp)) return null;
    if (await tx.user.findFirst({ where: { OR: [
      { email: pending.email }, { phoneNormalized: pending.phoneNormalized }, { phone: pending.phoneNormalized }
    ] }, select: { id: true } })) return null;
    const user = await tx.user.create({ data: {
      email: pending.email, name: pending.name, phone: pending.phoneNormalized, phoneNormalized: pending.phoneNormalized,
      passwordHash: pending.passwordHash, role: "USER", lastLoginAt: new Date()
    } });
    await tx.pendingSignup.update({ where: { id: pending.id }, data: { consumedAt: new Date() } });
    return issueSession(tx, user);
  });
  if (!result) throw invalidCode();
  return result;
}

async function sendAccountCode(identifier: string, purpose: "LOGIN" | "PASSWORD_RESET") {
  const user = await findUser(identifier);
  if (!user?.isActive) return accepted;
  const issued = await prisma.$transaction(async (tx) => {
    const current = await lockSessionUser(tx, user.id);
    return current?.isActive && current.email === user.email ? issueCode(tx, current.email, purpose) : null;
  });
  if (issued) await deliver(user.email, purpose, issued.otp);
  return accepted;
}

export const loginOtpSend = ({ identifier }: { identifier: string }) => sendAccountCode(identifier, "LOGIN");
export const forgotPasswordOtpSend = ({ identifier }: { identifier: string }) => sendAccountCode(identifier, "PASSWORD_RESET");

async function getCode(tx: Prisma.TransactionClient, email: string, purpose: OtpPurpose) {
  return tx.otpChallenge.findFirst({
    where: { identifierType: "EMAIL", identifier: email, purpose, consumedAt: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }]
  });
}

export async function loginOtpVerify(params: { identifier: string; otp: string }): Promise<SessionResponse> {
  const user = await findUser(params.identifier);
  if (!user?.isActive) throw invalidCode();
  const result = await prisma.$transaction(async (tx) => {
    const current = await lockSessionUser(tx, user.id);
    if (!current?.isActive || current.email !== user.email) return null;
    if (!await takeCode(tx, await getCode(tx, current.email, "LOGIN"), params.otp)) return null;
    await tx.user.update({ where: { id: current.id }, data: { lastLoginAt: new Date() } });
    return issueSession(tx, current);
  });
  if (!result) throw invalidCode();
  return result;
}

// A bounded process-local account budget complements existing IP limits; cross-instance quotas remain open.
const passwordAttempts = new Map<string, { used: number; expires: number }>();
function trackPasswordAttempt(identifier: string) {
  const now = Date.now();
  if (passwordAttempts.size >= 4096) {
    for (const [key, entry] of passwordAttempts) if (entry.expires <= now) passwordAttempts.delete(key);
  }
  const key = sha256(identifier);
  let entry = passwordAttempts.get(key);
  if (!entry || entry.expires <= now) {
    if (!entry && passwordAttempts.size >= 4096) throw invalidCredentials();
    entry = { used: 0, expires: now + otpWindow };
    passwordAttempts.set(key, entry);
  }
  if (entry.used >= 10) throw invalidCredentials();
  entry.used++;
  return key;
}

export async function loginWithPassword(params: { identifier: string; password: string }): Promise<SessionResponse> {
  const user = await findUser(params.identifier);
  const key = trackPasswordAttempt(user?.email ?? params.identifier.trim().toLowerCase());
  // Equal Argon2 work for nonexistent, disabled and passwordless identities.
  if (!await verifyPassword(params.password, user?.passwordHash ?? dummyPasswordHash) || !user?.isActive || !user.passwordHash) {
    throw invalidCredentials();
  }
  const session = await prisma.$transaction(async (tx) => {
    const current = await lockSessionUser(tx, user.id);
    if (!current?.isActive || current.passwordHash !== user.passwordHash) throw invalidCredentials();
    await tx.user.update({ where: { id: current.id }, data: { lastLoginAt: new Date() } });
    return issueSession(tx, current);
  });
  passwordAttempts.delete(key);
  return session;
}

// A fixed Argon2id hash is only for equal-cost failed verification; never an account credential.
const dummyPasswordHash = "$argon2id$v=19$m=65536,t=3,p=4$Zml4dHVyZS1vbmx5LXNhbHQ$Ad6Pxjz2WhwxFy7aodF4O7TSbqXaYPVqKReijqNYVpw";

export async function forgotPasswordReset(params: { identifier: string; otp: string; newPassword: string }): Promise<AuthMessageResponse> {
  const user = await findUser(params.identifier);
  if (!user?.isActive) throw invalidCode();
  const challenge = await getCode(prisma, user.email, "PASSWORD_RESET");
  const likelyValid = challenge && challenge.expiresAt > new Date() && challenge.attempts < challenge.maxAttempts &&
    verifyOtpChallenge({ identifier: user.email, purpose: "PASSWORD_RESET", otp: params.otp, expectedHash: challenge.codeHash });
  const hash = likelyValid ? await passwordHash(params.newPassword) : null;
  const result = await prisma.$transaction(async (tx) => {
    const current = await lockSessionUser(tx, user.id);
    if (!current?.isActive || current.email !== user.email || current.passwordHash !== user.passwordHash ||
        !await takeCode(tx, challenge, params.otp) || !hash) return false;
    await replacePassword(tx, current.id, current.passwordHash, hash);
    return true;
  });
  if (!result) throw invalidCode();
  return { data: { message: "Password updated successfully. Please sign in again." } };
}

export async function refreshSession(refreshToken: string): Promise<SessionResponse> {
  let claims: ReturnType<typeof verifyRefreshToken>;
  try { claims = verifyRefreshToken(refreshToken); } catch { throw unauthorized(); }
  const hash = sha256(refreshToken);
  const result = await prisma.$transaction(async (tx) => {
    const user = await lockSessionUser(tx, claims.sub);
    if (!user) return null;
    const current = await tx.refreshToken.findUnique({ where: { tokenHash: hash } });
    if (!user.isActive || !current || current.userId !== user.id || current.familyId !== claims.familyId ||
        current.revokedAt || current.expiresAt <= new Date() ||
        (claims.role ? claims.role !== user.role : user.role === "ADMIN" || !!user.passwordUpdatedAt && current.createdAt <= user.passwordUpdatedAt)) {
      await revokeSessions(tx, user.id, claims.familyId);
      return null;
    }
    await tx.refreshToken.update({ where: { id: current.id }, data: { revokedAt: new Date() } });
    return issueSession(tx, user, current.familyId);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  if (!result) throw unauthorized();
  return result;
}

export async function logoutSession(refreshToken?: string): Promise<void> {
  if (!refreshToken) return;
  let claims: ReturnType<typeof verifyRefreshToken>;
  try { claims = verifyRefreshToken(refreshToken); } catch { return; }
  await prisma.$transaction(async (tx) => {
    if (await lockSessionUser(tx, claims.sub)) await revokeSessions(tx, claims.sub, claims.familyId);
  });
}

export function getMe(user: SessionUser): MeResponse {
  return { data: { user: mapUser(user) } };
}
