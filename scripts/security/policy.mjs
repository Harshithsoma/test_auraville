import { readFileSync, readdirSync, lstatSync } from "node:fs";
import { join } from "node:path";
const ts = process.argv[2] === "--lock-only" ? null : (await import("typescript")).default;

const read = (file) => JSON.parse(readFileSync(file));
let failures = 0;
const issue = (file, check) => { console.error(file + ": " + check); failures++; };

function checkLock(dir) {
  if (readdirSync(dir).includes(".npmrc")) issue(dir, "CI does not allow per-project npm configuration");
  const manifest = read(join(dir, "package.json"));
  const file = join(dir, "package-lock.json");
  const lock = read(file);
  if (lock.lockfileVersion !== 3 || !lock.packages?.[""]) {
    issue(file, "require an npm v3 lockfile with a root entry");
    return;
  }
  for (const key of ["name", "version", "dependencies", "devDependencies", "optionalDependencies"]) {
    const normalize = (value) => typeof value === "object" && value !== null
      ? JSON.stringify(Object.entries(value).sort()) : value;
    if (normalize(manifest[key]) !== normalize(lock.packages[""][key])) issue(file, "manifest mismatch: " + key);
  }
  for (const [name, pkg] of Object.entries(lock.packages)) {
    if (!name) continue;
    // npm bundled dependencies inherit the containing tarball's verified integrity.
    const parent = name.slice(0, name.lastIndexOf("/node_modules/"));
    if (pkg.inBundle && parent && lock.packages[parent]?.integrity && !pkg.resolved && !pkg.link) continue;
    if (pkg.link || !/^https:\/\/registry\.npmjs\.org\/[^?#]+$/.test(pkg.resolved ?? "") ||
        !/^sha512-[A-Za-z0-9+/]{86}==$/.test(pkg.integrity ?? "")) {
      issue(file, "dependency is not pinned to a public registry tarball with SHA-512 integrity");
    }
  }
}

function scan(file) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  function name(expr) {
    if (ts.isIdentifier(expr) || ts.isStringLiteralLike(expr)) return expr.text;
    if (ts.isPropertyAccessExpression(expr)) return expr.name.text;
    if (ts.isElementAccessExpression(expr) && ts.isStringLiteralLike(expr.argumentExpression)) return expr.argumentExpression.text;
  }
  function visit(node) {
    let rule;
    if ((ts.isCallExpression(node) || ts.isNewExpression(node)) &&
        ["eval", "Function", "$queryRawUnsafe", "$executeRawUnsafe"].includes(name(node.expression))) {
      rule = "dynamic code or unsafe Prisma SQL";
    }
    if (ts.isPropertyAssignment(node) && name(node.name) === "rejectUnauthorized" &&
        node.initializer.kind === ts.SyntaxKind.FalseKeyword) rule = "TLS verification disabled";
    if (rule) issue(file + ":" + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1), rule);
    ts.forEachChild(node, visit);
  }
  visit(source);
}
function walk(path) {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) return issue(path, "source symlink requires review");
  if (stat.isDirectory()) for (const item of readdirSync(path)) walk(join(path, item));
  else if (/\.[cm]?[jt]sx?$/.test(path)) scan(path);
}

if (process.argv[2] === "--source") {
  const paths = process.argv.slice(3);
  if (!paths.length) throw new Error("Specify source paths");
  for (const path of paths) walk(path);
} else if (process.argv[2] === "--lock-only" && process.argv.length === 3) {
  checkLock(".");
  checkLock("backend");
} else if (process.argv.length === 2) {
  checkLock(".");
  checkLock("backend");
  for (const path of ["app", "components", "hooks", "lib", "services", "stores", "backend/src", "next.config.ts"]) walk(path);
  const backend = read("backend/package.json");
  if (backend.scripts["prisma:migrate:deploy"] !== "tsx scripts/database-command.ts production:deploy") {
    issue("backend/package.json", "production migrations must keep the reviewed deployment entry point");
  }
  for (const path of [".", "backend"]) {
    if (readdirSync(path).some((name) => name === ".env" || (name.startsWith(".env.") && name !== ".env.example"))) {
      issue(path, "run in a clean CI snapshot without dotenv profiles");
    }
  }
} else {
  throw new Error("Unknown security policy arguments");
}
if (failures) process.exitCode = 1;
else console.log("Security policy checks passed");
