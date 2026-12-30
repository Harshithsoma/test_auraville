import { PrismaClient } from "@prisma/client";
import { selectTestDatabase, verifyLocalIdentity } from "../src/config/database-safety";

export async function confirmTestDatabase(names: readonly string[]): Promise<void> {
  const target = selectTestDatabase(names);
  const probe = new PrismaClient({ datasourceUrl: target.url });
  try {
    await verifyLocalIdentity(probe, target);
  } finally {
    await probe.$disconnect();
  }
}
