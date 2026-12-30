import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { selectLocalDatabase, selectProductionMigration, verifyLocalTarget } from "../src/config/database-safety";

async function main() {
  const [operation, ...extra] = process.argv.slice(2);
  if (extra.length || !["migrate:dev", "migrate:deploy", "production:deploy"].includes(operation ?? "")) {
    throw new Error("Database safety: select one supported migration command without additional flags.");
  }
  const production = operation === "production:deploy";
  let url: string;
  if (production) {
    url = selectProductionMigration();
  } else {
    const target = selectLocalDatabase();
    if (operation === "migrate:dev" && process.env.NODE_ENV !== "development") {
      throw new Error("Database safety: use the local deployment command for test databases.");
    }
    await verifyLocalTarget(target);
    url = target.url;
  }

  const args = operation === "migrate:dev" ? ["dev", "--skip-seed", "--skip-generate"] : ["deploy"];
  const result = spawnSync(process.execPath, [resolve(__dirname, "../node_modules/prisma/build/index.js"), "migrate", ...args], {
    cwd: resolve(__dirname, ".."),
    env: { ...process.env, DATABASE_URL: url, AURAVILLE_PRISMA_OPERATION: operation },
    stdio: "inherit"
  });
  if (result.error || result.status !== 0) process.exitCode = result.status ?? 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error && error.message.startsWith("Database safety:")
    ? error.message : "Database safety: migration did not start.");
  process.exitCode = 1;
});
