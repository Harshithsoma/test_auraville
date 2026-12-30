import { randomUUID } from "node:crypto";
import type { PrismaClient, Role } from "@prisma/client";

export async function fixtureAccessToken(db: PrismaClient, user: { id: string; role: Role }) {
  const { signAccessToken } = await import("../src/utils/jwt");
  const familyId = randomUUID();
  await db.refreshToken.create({ data: {
    userId: user.id, familyId, tokenHash: randomUUID(), expiresAt: new Date(Date.now() + 120_000)
  } });
  return signAccessToken({ sub: user.id, role: user.role, familyId });
}
