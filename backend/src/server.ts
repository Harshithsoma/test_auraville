import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./prisma/prisma.service";
import { selectLocalDatabase, verifyLocalIdentity } from "./config/database-safety";

const drainDeadlineMs = 45_000;

async function start() {
  if (env.NODE_ENV !== "production") await verifyLocalIdentity(prisma, selectLocalDatabase());

  let draining = false;
  const app = createApp({ isDraining: () => draining });

  const listening = () => {
    // eslint-disable-next-line no-console
    console.log(`Auraville backend listening on port ${env.PORT}`);
  };
  const server = env.NODE_ENV === "production"
    ? app.listen(env.PORT, listening)
    : app.listen(env.PORT, "127.0.0.1", listening);

  function shutdown(signal: string) {
    if (draining) return;
    draining = true;
    console.log(`Received ${signal}, shutting down...`);

    const deadline = setTimeout(() => {
      console.error("API drain deadline exceeded; reconcile any uncertain operations before retrying.");
      server.closeAllConnections();
      process.exit(1);
    }, drainDeadlineMs);

    server.close((error) => {
      void (async () => {
        try {
          await prisma.$disconnect();
          process.exit(error ? 1 : 0);
        } catch {
          console.error("API database client did not disconnect cleanly.");
          process.exit(1);
        } finally {
          clearTimeout(deadline);
        }
      })();
    });
  }

  process.on("SIGTERM", () => {
    shutdown("SIGTERM");
  });

  process.on("SIGINT", () => {
    shutdown("SIGINT");
  });
}

start().catch(() => {
  console.error("Auraville backend startup stopped: local database identity could not be verified.");
  process.exitCode = 1;
  void prisma.$disconnect();
});
