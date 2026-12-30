import { selectLocalDatabase, verifyLocalTarget } from "../src/config/database-safety";

async function main() {
  const [mode, ...extra] = process.argv.slice(2);
  if (extra.length || (mode !== "--status" && mode !== "--retry")) {
    throw new Error("Use --status or --retry on a disposable database.");
  }

  await verifyLocalTarget(selectLocalDatabase());
  const { prisma } = await import("../src/prisma/prisma.service");
  try {
    if (mode === "--retry") {
      const { recoverPaymentWebhooks } = await import("../src/modules/payments/payments.service");
      const result = await recoverPaymentWebhooks();
      console.log(JSON.stringify(result));
      if (result.unavailable) process.exitCode = 1;
    }
    const { getWebhookRecoverySummary } = await import("../src/modules/payments/webhook-ledger");
    console.log(JSON.stringify(await getWebhookRecoverySummary()));
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch(() => {
  console.error("Recovery command did not complete. Check the isolated database target and command mode.");
  process.exitCode = 1;
});
