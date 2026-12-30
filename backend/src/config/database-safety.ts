import type { PrismaClient } from "@prisma/client";

type Environment = NodeJS.ProcessEnv;
export type LocalTarget = { url: string; database: string; user: string; marker: string };

const alternateTargets = [
  "DIRECT_URL", "SHADOW_DATABASE_URL", "PRISMA_DATABASE_URL", "PRISMA_DIRECT_URL",
  "DATABASE_DIRECT_URL", "DATABASE_URL_UNPOOLED", "POSTGRES_URL", "POSTGRES_URL_NON_POOLING",
  "POSTGRES_PRISMA_URL", "PGHOST", "PGHOSTADDR", "PGPORT", "PGDATABASE", "PGUSER",
  "PGPASSWORD", "PGPASSFILE", "PGSERVICE", "PGSERVICEFILE", "PGOPTIONS", "PGSSLMODE"
];

function deny(message: string): never {
  throw new Error(`Database safety: ${message}`);
}

function requireSingleTarget(env: Environment) {
  if (alternateTargets.some((key) => env[key] !== undefined)) {
    deny("clear alternate database target and PostgreSQL override variables.");
  }
}

export function selectLocalDatabase(env: Environment = process.env): LocalTarget {
  requireSingleTarget(env);
  if (env.AURAVILLE_DB_MODE !== "local" || !["development", "test"].includes(env.NODE_ENV ?? "")) {
    deny("select local mode with NODE_ENV=development or NODE_ENV=test explicitly.");
  }
  // Canonical loopback URL only: no DNS names, sockets, duplicate hosts or URL options.
  const match = /^postgresql:\/\/(auraville_local):([a-zA-Z0-9_-]+)@127\.0\.0\.1:([1-9][0-9]{3,4})\/(auraville_[a-z0-9_]{1,48}_(?:lab|test|empty|small))$/.exec(env.DATABASE_URL ?? "");
  if (!match || match[0] !== env.DATABASE_URL || match[3] !== env.AURAVILLE_DB_PORT || Number(match[3]) > 65535 ||
      match[4] !== env.AURAVILLE_DB_NAME) {
    return deny("set the explicit disposable loopback database URL and matching database name.");
  }
  if (!/^[a-f0-9]{32}$/.test(env.AURAVILLE_DB_MARKER ?? "") || env.AURAVILLE_DB_MARKER?.length !== 32) {
    return deny("set the disposable database marker from the local setup.");
  }
  return { url: match[0], user: match[1]!, database: match[4]!, marker: env.AURAVILLE_DB_MARKER };
}

export async function verifyLocalIdentity(
  db: Pick<PrismaClient, "$queryRaw">,
  target: LocalTarget
): Promise<void> {
  let row: { database: string; role: string; marker: string | null } | undefined;
  try {
    [row] = await db.$queryRaw<NonNullable<typeof row>[]>`
      SELECT pg_catalog.current_database() AS database, current_user AS role,
        pg_catalog.shobj_description(oid, 'pg_database') AS marker
      FROM pg_catalog.pg_database WHERE datname = pg_catalog.current_database()
    `;
  } catch {
    deny("could not confirm the disposable PostgreSQL instance; no writes were attempted.");
  }
  if (row?.database !== target.database || row.role !== target.user || row.marker !== target.marker) {
    deny("database name, role or disposable marker did not match; no writes were attempted.");
  }
}

export async function verifyLocalTarget(target: LocalTarget): Promise<void> {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ datasourceUrl: target.url });
  try {
    await verifyLocalIdentity(db, target);
  } finally {
    await db.$disconnect();
  }
}

export function selectTestDatabase(names: readonly string[], env: Environment = process.env): LocalTarget {
  if (env.NODE_ENV !== "test" || env.OTP_DELIVERY_MODE !== "dev_log" ||
      env.RAZORPAY_API_BASE_URL !== "http://127.0.0.1:8091" || env.BREVO_API_KEY || env.SMTP_PASS) {
    return deny("integration suites require test mode and isolated provider settings.");
  }
  const target = selectLocalDatabase(env);
  if (!names.includes(target.database)) return deny("this suite requires its own named disposable database.");
  return target;
}

export function selectProductionMigration(env: Environment = process.env): string {
  requireSingleTarget(env);
  if (env.NODE_ENV !== "production" || env.AURAVILLE_DB_MODE !== "production" ||
      env.AURAVILLE_PRODUCTION_MIGRATION !== "approved" || env.AURAVILLE_DB_MARKER !== undefined) {
    return deny("production migrations require explicit deployment approval and target identity.");
  }
  const raw = env.DATABASE_URL ?? "";
  try {
    const url = new URL(raw);
    const port = url.port || "5432";
    const target = `${url.hostname}:${port}${url.pathname}`;
    const ssl = url.searchParams.get("sslmode");
    const allowedOptions = ["sslmode", "schema", "connect_timeout", "pool_timeout", "connection_limit", "pgbouncer", "channel_binding"];
    const options = [...url.searchParams.keys()];
    if (raw !== raw.trim() || !/^postgresql:\/\//.test(raw) || url.protocol !== "postgresql:" ||
        !url.username || !url.password || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(url.hostname) ||
        /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) ||
        !/^\/[a-zA-Z0-9_-]+$/.test(url.pathname) || url.hash ||
        !ssl || !["require", "verify-ca", "verify-full"].includes(ssl) ||
        new Set(options).size !== options.length || options.some((key) => !allowedOptions.includes(key)) ||
        env.AURAVILLE_APPROVED_DB_TARGET !== target) {
      return deny("production database endpoint, TLS options or approved identity did not match.");
    }
    return raw;
  } catch {
    return deny("production database endpoint, TLS options or approved identity did not match.");
  }
}
