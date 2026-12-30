# Auraville Backend

Production-focused backend for Auraville ecommerce using:
- Node.js + Express + TypeScript
- PostgreSQL + Prisma ORM
- JWT auth with HTTP-only refresh cookie
- Razorpay order/payment verification + webhook handling
- Cloudinary image upload/delete

## Prerequisites

- Node.js 20+
- npm 10+
- PostgreSQL 14+

## Local development and tests

Never load an existing `.env` or `.env.test` for local writes. Backend runtime,
Prisma tooling and integration suites require an explicitly injected profile;
`NODE_ENV` does not select a dotenv file. Do not use remote databases, SSH
tunnels to remote databases, or production credentials for these workflows.

From `backend/`:

```bash
bash scripts/setup-local-postgres.sh auraville_phase14a_lab
npm run prisma:generate
env -i PATH="$PATH" HOME="$HOME" bash -c '
  set -a; . ./.env.isolated; set +a
  npm run prisma:migrate:local &&
  npm run prisma:seed &&
  RUN_PHASE14A_DB_TESTS=1 node --import tsx --test tests/phase14a-auth-session.ts
'
```

The helper uses an already-installed PostgreSQL 16 image on local Docker
Desktop, never pulls, uses no existing volume and publishes only on a free
IPv4 loopback port. It creates an owner-only, ignored `.env.isolated` with
generated disposable database credentials and local/no-delivery provider
settings. Keep the reported cleanup command for this cluster; do not point
it at any existing container. The helper never replaces an existing profile.
After disposal archive or remove **only** that isolated profile by hand.

Docker is not required: with an already-installed PostgreSQL 16, initialize a
fresh data directory and listen only on `127.0.0.1` on a distinct explicit
port. Provision the named disposable database with owner `auraville_local`
(non-superuser, CREATEDB only if developing migrations). Give the database a
new randomly generated 32-character lowercase hex comment as its instance
marker. Use `backend/.env.example` for provider variable names and populate
an owner-only isolated profile with **synthetic** values. Set `AURAVILLE_DB_MODE=local`,
`AURAVILLE_DB_NAME`, `AURAVILLE_DB_PORT`, `AURAVILLE_DB_MARKER` and an explicit
`DATABASE_URL` matching the role, IPv4 loopback port and database. No URL
parameters, alternate database variables or libpq target overrides are allowed.
Use test mode, `OTP_DELIVERY_MODE=dev_log`, a loopback Razorpay stub URL
(`http://127.0.0.1:8091`), and no Brevo/SMTP credentials for integration suites.
Each suite still requires its own opt-in and named database (and any built-in
fixture/stub setup). These commands are not a provider egress sandbox.

- `npm run build`, `npm run prisma:generate` and `npm run start` use the
  controlled Prisma generation command. Prisma 6 otherwise embeds dotenv
  paths in its generated runtime; regenerate with npm after installs instead
  of running the raw generator. `npm run test:db-safety` checks this without
  a DB connection.
- `npm run prisma:migrate:local` applies committed migrations to the verified
  disposable database. This, not `migrate:dev`, is the test bootstrap.
- `npm run prisma:migrate:dev` requires `NODE_ENV=development` and the same
  local guard. It does not auto-seed or auto-generate; regenerate explicitly.
  Set development mode in the isolated shell before starting `npm run dev`.
  Non-production startup verifies the marker before binding to loopback.
- The raw Prisma CLI is not a supported write workflow. Manual clients and
  ad hoc SQL outside these project commands require separate target controls.
- Production runtime uses variables injected by the platform with
  `NODE_ENV=production`. It does not require a local marker or local profile.
  Production migration is a separate operator step:
  `npm run prisma:migrate:deploy` requires explicit production mode,
  `AURAVILLE_PRODUCTION_MIGRATION=approved`, a TLS-enabled injected
  `DATABASE_URL` and `AURAVILLE_APPROVED_DB_TARGET` (verified hostname,
  port and database path, with no credentials). That approval flag is a
  guardrail, not a deployment authorization or proof of backup/rollout.

## Production Readiness Notes

- Security:
  - `helmet()` enabled
  - strict CORS allowlist uses `FRONTEND_URL` plus optional `CORS_ORIGINS`
  - refresh token cookie is `httpOnly`, `secure` in production, and `sameSite=lax`; the existing production frontend and API are same-site
  - CSRF protection enforced on cookie-based `/auth/refresh` and `/auth/logout` via `X-CSRF-Token` matched to CSRF cookie
  - rate limiting enabled globally and on sensitive routes
  - all `/admin/*` routes require `requireAuth + requireAdmin`
  - Razorpay webhook route uses raw body parser before `express.json`

- Migrations are committed in `prisma/migrations`. Do not create an initial migration against an existing database, run development migration commands remotely, or seed a production database as a routine deployment step.
- Production release requires explicit approval: confirm the target and migration status, verify backups/restore, apply only the reviewed committed migrations using `prisma:migrate:deploy` at the approved step, then follow the candidate release and rollback plan in [production readiness](../docs/PRODUCTION_READINESS.md).

## Health Check

`GET /health` response:

```json
{
  "data": {
    "status": "ok"
  }
}
```

`GET /health/ready` returns `200` when database connectivity is healthy, otherwise `503`.
