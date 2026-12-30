import type { Prisma } from "@prisma/client";
import { HttpError } from "../../utils/http-error";

export async function lockSessionUser(tx: Prisma.TransactionClient, userId: string) {
  // Rotation, password writes and revocation must share this ordering across processes.
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
  return tx.user.findUnique({ where: { id: userId } });
}

export async function revokeSessions(tx: Prisma.TransactionClient, userId: string, familyId?: string) {
  await tx.refreshToken.updateMany({
    where: { userId, familyId, revokedAt: null },
    data: { revokedAt: new Date() }
  });
}

export async function replacePassword(
  tx: Prisma.TransactionClient, userId: string, expectedHash: string | null, nextHash: string
) {
  const user = await lockSessionUser(tx, userId);
  if (!user?.isActive || user.passwordHash !== expectedHash) {
    throw new HttpError(401, "Unauthorized");
  }
  const now = new Date();
  await tx.user.update({ where: { id: userId }, data: { passwordHash: nextHash, passwordUpdatedAt: now } });
  await revokeSessions(tx, userId);
  await tx.otpChallenge.updateMany({
    where: { identifier: user.email, purpose: { in: ["LOGIN", "PASSWORD_RESET"] }, consumedAt: null },
    data: { consumedAt: now }
  });
}
