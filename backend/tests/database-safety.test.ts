import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import test from "node:test";
import { selectLocalDatabase, selectProductionMigration, selectTestDatabase, verifyLocalIdentity } from "../src/config/database-safety";

function fixtureDatabaseUrl(endpoint: string): string {
  const url = new URL(endpoint);
  url.password = randomUUID(); // Parser-only input, not a PostgreSQL credential.
  return url.href;
}

const database = "auraville_phase14a_lab";
const safe: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  AURAVILLE_DB_MODE: "local",
  AURAVILLE_DB_NAME: database,
  AURAVILLE_DB_PORT: "55432",
  AURAVILLE_DB_MARKER: "a".repeat(32),
  DATABASE_URL: fixtureDatabaseUrl(`postgresql://auraville_local@127.0.0.1:55432/${database}`),
  OTP_DELIVERY_MODE: "dev_log",
  RAZORPAY_API_BASE_URL: "http://127.0.0.1:8091"
};

test("an explicitly opted-in loopback test target can be selected", () => {
  assert.equal(selectTestDatabase([database], safe).database, database);
});

const invalid: Record<string, NodeJS.ProcessEnv> = {
  "missing database target": { DATABASE_URL: undefined },
  "mismatched loopback port": { AURAVILLE_DB_PORT: "55433" },
  "missing mode": { AURAVILLE_DB_MODE: undefined },
  "missing Node environment": { NODE_ENV: undefined },
  "non-isolated test mode": { NODE_ENV: "development" },
  "production environment": { NODE_ENV: "production" },
  "ambiguous database name": { AURAVILLE_DB_NAME: undefined },
  "wrong database name": { AURAVILLE_DB_NAME: "auraville_wrong_lab" },
  "missing identity marker": { AURAVILLE_DB_MARKER: undefined },
  "invalid identity marker": { AURAVILLE_DB_MARKER: "development" },
  "remote Neon named test": { DATABASE_URL: safe.DATABASE_URL!.replace("127.0.0.1", "fixture-test.neon.tech") },
  "remote production-like target": { DATABASE_URL: safe.DATABASE_URL!.replace("127.0.0.1", "prod.example.invalid") },
  "remote DNS alias even when resolving locally": { DATABASE_URL: safe.DATABASE_URL!.replace("127.0.0.1", "localhost") },
  "ambiguous user": { DATABASE_URL: safe.DATABASE_URL!.replace("auraville_local:", "postgres:") },
  "TCP override": { DATABASE_URL: safe.DATABASE_URL + "?host=fixture.example.invalid" },
  "competing direct URL": { DIRECT_URL: safe.DATABASE_URL },
  "competing shadow target": { SHADOW_DATABASE_URL: safe.DATABASE_URL },
  "libpq service override": { PGSERVICE: "fixture" },
  "libpq host override": { PGHOST: "fixture.example.invalid" },
  "provider does not target stub": { RAZORPAY_API_BASE_URL: "https://example.invalid" },
  "delivery is not isolated": { OTP_DELIVERY_MODE: "provider" },
  "unexpected mail credential": { BREVO_API_KEY: "fixture-only-unexpected" }
};

for (const [name, change] of Object.entries(invalid)) {
  test(`rejects ${name}`, () => {
    assert.throws(() => selectTestDatabase([database], { ...safe, ...change }), /Database safety:/);
  });
}
test("rejects a database assigned to another suite", () => {
  assert.throws(() => selectTestDatabase(["auraville_other_lab"], safe), /own named disposable/);
});

test("identity probe rejects mismatched database, role, marker or an unavailable connection", async () => {
  type DB = Parameters<typeof verifyLocalIdentity>[0];
  const target = selectLocalDatabase(safe);
  const row = { database, role: "auraville_local", marker: safe.AURAVILLE_DB_MARKER };
  const probe = (result: object) => ({ $queryRaw: async () => [result] }) as DB;
  await verifyLocalIdentity(probe(row), target);
  for (const bad of [{ database: "other" }, { role: "other" }, { marker: null }]) {
    await assert.rejects(verifyLocalIdentity(probe({ ...row, ...bad }), target), /did not match/);
  }
  const offline = { $queryRaw: async () => { throw new Error("redact this"); } } as DB;
  await assert.rejects(verifyLocalIdentity(offline, target), (e: Error) =>
    /could not confirm/.test(e.message) && !e.message.includes("redact this"));
});

test("production migration selection is distinct and requires explicit approval, TLS and matching endpoint", () => {
  const prod = {
    NODE_ENV: "production", AURAVILLE_DB_MODE: "production", AURAVILLE_PRODUCTION_MIGRATION: "approved",
    AURAVILLE_APPROVED_DB_TARGET: "example.invalid:5432/fixture",
    DATABASE_URL: fixtureDatabaseUrl("postgresql://fixture@example.invalid/fixture?sslmode=verify-full")
  };
  assert.equal(selectProductionMigration(prod), prod.DATABASE_URL); // No connection.
  for (const patch of [
    { NODE_ENV: "test" }, { AURAVILLE_PRODUCTION_MIGRATION: undefined },
    { AURAVILLE_APPROVED_DB_TARGET: "other" }, { DATABASE_URL: prod.DATABASE_URL + "&sslmode=require" },
    { DATABASE_URL: prod.DATABASE_URL + "&host=other.example.invalid" },
    { DATABASE_URL: prod.DATABASE_URL.replace("verify-full", "disable") }, { DIRECT_URL: prod.DATABASE_URL }
  ]) {
    assert.throws(() => selectProductionMigration({ ...prod, ...patch }), /Database safety:/);
  }
});

test("seed, migration, raw Prisma and legacy suite invocations refuse unselected targets despite an on-disk .env", () => {
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "test", RUN_PHASE10B_DB_TESTS: "1" };
  const cwd = resolve(__dirname, "..");
  const tsx = require.resolve("tsx/cli");
  const prisma = resolve(cwd, "node_modules/prisma/build/index.js");
  const modes = [
    [tsx, "prisma/seed.ts"],
    [tsx, "scripts/database-command.ts", "migrate:dev"],
    [tsx, "scripts/database-command.ts", "migrate:deploy"],
    [tsx, "scripts/database-command.ts", "production:deploy"],
    [tsx, "tests/phase10b-regression.ts"],
    [prisma, "migrate", "deploy"],
    [prisma, "db", "push"]
  ];
  for (const args of modes) {
    const run = spawnSync(process.execPath, args, { cwd, env, encoding: "utf8", timeout: 15_000 });
    assert.equal(run.status, 1, args.slice(1).join(" "));
    assert.match(run.stderr + run.stdout, /Database safety:/);
    assert.doesNotMatch(run.stderr + run.stdout, /postgresql:\/\/|Environment variables loaded from \.env/);
  }
});

test("generated Prisma does not import or construct with implicit dotenv data", () => {
  const cwd = resolve(__dirname, "..");
  const js = `const before=JSON.stringify(process.env); const {PrismaClient}=require("@prisma/client"); new PrismaClient(); if(JSON.stringify(process.env)!==before)process.exit(1);`;
  const run = spawnSync(process.execPath, ["-e", js], { cwd, env: { PATH: process.env.PATH, HOME: process.env.HOME } });
  assert.equal(run.status, 0, "run npm run prisma:generate to remove generated dotenv fallback");
});
