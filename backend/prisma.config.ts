import { defineConfig } from "prisma/config";
import { selectLocalDatabase, selectProductionMigration } from "./src/config/database-safety";

// The config deliberately does not load dotenv. Raw CLI writes must use a checked entry point.
const [group, command, ...args] = process.argv.slice(2);
const localOperation = process.env.AURAVILLE_PRISMA_OPERATION;
const exactLocal = ["migrate:dev", "migrate:deploy"].includes(localOperation ?? "") &&
  group === "migrate" && localOperation === `migrate:${command}` &&
  args.join(" ") === (command === "dev" ? "--skip-seed --skip-generate" : "");

if (process.argv.length > 2) {
  if (exactLocal) {
    selectLocalDatabase();
  } else if (localOperation === "production:deploy" && group === "migrate" && command === "deploy" && !args.length) {
    selectProductionMigration();
  } else if (!["generate", "validate", "-v", "--version", "-h", "--help"].includes(group ?? "")) {
    throw new Error("Database safety: use the guarded npm database commands, not direct Prisma CLI database operations.");
  }
}

export default defineConfig({ schema: "prisma/schema.prisma", migrations: { path: "prisma/migrations" } });
