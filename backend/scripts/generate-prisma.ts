import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(__dirname, "..");
const cli = join(root, "node_modules/prisma/build/index.js");
const run = spawnSync(process.execPath, [cli, "generate", "--schema", "prisma/schema.prisma"], { cwd: root, stdio: "inherit" });
if (run.error || run.status !== 0) process.exit(run.status ?? 1);

// Prisma 6 embeds dotenv paths in generated clients even when CLI config disables loading.
const generated = join(root, "node_modules/.prisma/client");
let patched = 0;
for (const name of readdirSync(generated).filter((name) => name.endsWith(".js"))) {
  const file = join(generated, name);
  const source = readFileSync(file, "utf8");
  const pattern = /"relativeEnvPaths": \{\s*"rootEnvPath": (?:null|"[^"]*")(?:,\s*"schemaEnvPath": (?:null|"[^"]*"))?\s*\}/g;
  const stripped = source.replace(pattern, '"relativeEnvPaths": {"rootEnvPath":null,"schemaEnvPath":null}');
  if (source === stripped) continue;
  writeFileSync(file, stripped);
  patched++;
}
if (!patched || !readFileSync(join(generated, "index.js"), "utf8").includes('"relativeEnvPaths": {"rootEnvPath":null,"schemaEnvPath":null}')) {
  throw new Error("Database safety: unrecognized Prisma client output; do not start the backend.");
}
