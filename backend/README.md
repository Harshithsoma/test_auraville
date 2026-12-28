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

## Environment Setup

1. Copy env template:

```bash
cp .env.example .env
```

2. Fill all required values in `.env`:
- App: `NODE_ENV`, `PORT`, `FRONTEND_URL`, `CORS_ORIGINS`
- App runtime: `TRUST_PROXY`
- Database: `DATABASE_URL`
- Auth: `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL`, `OTP_TTL_MINUTES`, `OTP_MAX_ATTEMPTS`, `OTP_HASH_PEPPER`, `REFRESH_COOKIE_NAME`, `CSRF_COOKIE_NAME`
- Cloudinary: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_UPLOAD_FOLDER`
- Razorpay: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_API_BASE_URL`, `RAZORPAY_WEBHOOK_SECRET`
- External API timeout: `EXTERNAL_API_TIMEOUT_MS`

Do not commit real secrets. Use an explicit disposable local DATABASE_URL for development and tests and verify its host and database name before connecting or seeding. A file named .env.test is not automatically selected.

## Install

```bash
npm install
```

## Scripts

- `npm run dev` start dev server with watch
- `npm run build` compile TypeScript to `dist`
- `npm run start` run compiled server
- `npm run typecheck` run strict TypeScript check
- `npm run prisma:generate` generate Prisma client
- `npm run prisma:validate` validate Prisma schema
- `npm run prisma:migrate:dev` create/apply local migrations
- `npm run prisma:migrate:deploy` apply committed migrations in production
- `npm run prisma:seed` seed database

## Local Database Workflow

Generate Prisma client:

```bash
npm run prisma:generate
```

Create/apply migrations locally:

```bash
npm run prisma:migrate:dev
```

Seed data:

```bash
npm run prisma:seed
```

Run app:

```bash
npm run dev
```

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
