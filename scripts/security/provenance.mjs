import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const target = process.argv[2];
if (!target) throw new Error("Choose an output file outside the checkout");
const digest = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (path === ".next/cache") return [];
    if (entry.isDirectory()) return files(path);
    if (!entry.isFile()) throw new Error("Unexpected non-regular build artifact: " + path);
    return [path];
  });
}
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
if (git("status", "--porcelain")) throw new Error("Provenance requires a clean tracked source snapshot");
const sha = git("rev-parse", "HEAD");
if (process.env.GITHUB_SHA && process.env.GITHUB_SHA !== sha) throw new Error("Build revision mismatch");
const metadata = {
  schema: 1,
  kind: "unsigned CI build evidence, not a release attestation",
  revision: sha,
  run: process.env.GITHUB_RUN_ID ?? null,
  attempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
  node: process.version,
  platform: process.platform,
  architecture: process.arch,
  lockfiles: Object.fromEntries(["package-lock.json", "backend/package-lock.json"].map((path) => [path, digest(path)])),
  files: Object.fromEntries(
    [...files(".next"), ...files("backend/dist")].sort().map((path) => [path, digest(path)])
  ),
};
for (const file of [".next/BUILD_ID", "backend/dist/server.js"]) {
  if (!metadata.files[file]) throw new Error("Expected fresh build output is missing: " + file);
}
writeFileSync(target, JSON.stringify(metadata, null, 2) + "\n", { mode: 0o600, flag: "wx" });
