# Current baseline

Current Phase 16A checkpoint (2026-12-30 UTC): main HEAD fffb7116c43b987315311fbccf6a3dd68eefff30 with retained uncommitted work. Node 24.24.0 is locally qualified; production runtime remains unverified. See [Phase 15 handoff](PHASE_15_SECURITY_HANDOFF.md) and [Phase 16A](PHASE_16A_UI_UX_BENCHMARK_AND_ASSESSMENT.md).

Historical audit date 2026-12-27 UTC. Repository `/Users/harshithsoma/Projects/auraville`, branch `main`, commit `7356ada3d6ac7d12b684c83900e4a596ac9be35e`, last commit 2026-09-20. Remote main was checked with `git ls-remote` and matched. Start and pre-documentation worktrees were clean. This audit adds only the three requested documents and root guidance. Validation refreshed ignored build artifacts.

**AURAVILLE READY TO RESUME DEVELOPMENT WITH KNOWN LIMITATIONS**

**PRODUCTION DEPLOYMENT STATUS: BLOCKED**

## Performance follow-up

[Phase 12A](PERFORMANCE_AUDIT.md) completed its accepted local investigation; hosted attribution remains pending. The [Phase 12B roadmap](PERFORMANCE_OPTIMIZATION_ROADMAP.md) records nine subphases in five separately approvable batches and later owner-reported hosting facts. Render's reported live revision is not independent deployment verification and does not verify the Phase 11 working changes or production migration state. [Batch 1](PERFORMANCE_BATCH_1_EVIDENCE.md) is locally verified for 12B.1 pagination, 12B.2 dashboard aggregates and 12B.5 category aggregates. [Batch 2](PERFORMANCE_BATCH_2_EVIDENCE.md) reached the local CLS and warm suggestion targets in the documented scenarios and removed the first-100 global preload for search. Larger-scale/field evidence is open; 14B still owns remaining catalog filter and stock freshness debt. [Batch 3 evidence](PERFORMANCE_BATCH_3_EVIDENCE.md) adds local homepage scheduling and category invalidation verification, a scoped preload reduction, and Order Details attribution. Payment-driven list stock lag is still open. [Batch 4 evidence](PERFORMANCE_BATCH_4_EVIDENCE.md) corroborates hosted post-connection waiting and the image LCP path; origin attribution, production SHA parity, configured function/service regions and India field results remain open. The [consolidated report](PERFORMANCE_CONSOLIDATED_REPORT.md) preserves individual evidence. Batch 5 reverified the core changes, rating persistence and isolated method labels. Cart quantity feedback and extended local/hosted coverage remain open. Production remains blocked; no existing readiness finding is closed.

## Phase 11A follow-up

My Orders and Order Details now share a product rating dialog. Current-page eligibility and canonical review data drive the actions and pending reminder. A single click sends one rating POST, and the list no longer requests a separate review prompt. The backend order view also excludes archived products from rating eligibility. No schema, migration, or payment code changed.

Local Chromium measured 1,533 ms before and 12 ms after with 1,500 ms of simulated response delay. A normal post-change click showed selection in 14 ms. Successful isolated API round trips were 14-60 ms through the browser harness, excluding simulated delay. The old implementation waited for the save. The new implementation gives immediate feedback while the same backend transaction completes.

Isolated Chromium covered single/multi-product orders, duplicate variants, repeat purchases, page-scoped pending counts, non-delivered suppression, slow and failed responses, retry, rapid changes, reopening, order details, reload persistence, text submission, email-token rating, and overflow at 375/430/768/1280/1440 px. Database assertions checked the rating count and average. The existing integration suite checked moderation, ownership, consistency and capture replay. The extra frontend test covers rapid request serialization and rollback/retry. Separate concurrent browser tabs, delivered review email sending and physical devices were not exercised. The deployment blockers below remain open.

## Current validation

Phase 11B passed frontend lint, typecheck, build and 10 state tests, plus backend typecheck, build, Prisma validation and the existing guarded integration suite. Isolated PostgreSQL and Chromium covered UPI, card, net banking, attempted/unknown method, pending and legacy orders, ownership, invalid signatures, replay, inventory, and the Phase 11A rating action. Customer and admin detail overflow checks passed at 375, 768 and 1280 px. Wallet, EMI and Pay Later labels passed unit tests.

Order details use an allowlisted method from signed Razorpay webhook metadata already retained on Payment. A matching capture can fill in missing metadata after browser verification. Payment status, fulfillment, inventory and coupon behavior retain existing rules. Details add no new client request, separate database lookup or live provider call. No schema or migration changed. Orders without suitable metadata use Online payment. Historical webhook-event replay or lookup for verify-only records is outside this change. Hosted Razorpay and production deployment are still unverified.

| Verification | Result |
|---|---|
| Root `npm run lint`, `npm run typecheck` | PASS |
| `NEXT_PUBLIC_API_BASE_URL=<loopback API> npm run build` | PASS, workspace-root warning caused by a parent lockfile |
| `NEXT_PUBLIC_API_BASE_URL=<loopback API> backend/node_modules/.bin/tsx --tsconfig tsconfig.json --test tests/phase10b-state.test.ts` | PASS, 7/7, expected storage warnings in Node |
| Backend `npm run typecheck`, `npm run build`, `npm run prisma:validate` | PASS, build generates Prisma client |
| Backend `./node_modules/.bin/tsx tests/phase10b-regression.ts` with explicit opt-in, loopback disposable database and local-only payment signing configuration | PASS, verified rating/moderation and capture replay branches |
| Backend Prisma `migrate status` and `migrate diff --from-url <isolated database> --to-schema-datamodel prisma/schema.prisma --exit-code` against the existing legacy rehearsal DB | PASS, 18 applied, zero schema difference |
| Compiled `node dist/server.js` and `npm run start -- --hostname 127.0.0.1 --port 3090` with isolated configuration | PASS, storefront/API connected, PDP and search fixture rendered, health/readiness and sorted catalog pages HTTP 200, anonymous orders/admin APIs HTTP 401 |
| Public read-only storefront, API `/health` and `/health/ready` | HTTP 200; Vercel and Render hosting headers present |
| Targeted local late payment failure diagnostic | FAIL, reproduced terminal-state corruption |
| `git diff --check` | PASS |
| Hosted checkout/payment/webhook, deployment commit and production migration state | Unverified. No production writes, account/order creation, provider calls or migration execution during the audit. |

Existing Docker PostgreSQL 16.15 was verified bound to loopback. The dedicated Phase 10B regression database has 17 migrations. The separate Phase 10C rehearsal database has all 18. Current tests used each only for its stated purpose. The public readiness endpoint verifies a database connection. Hosted commit, migration status and drift remain unknown.

In the historical audit, Node 20.11.1 and npm 10.2.4 worked. Next requires Node >=20.9. The two v3 lockfiles agree with installed direct versions checked. To restore dependencies use `npm ci` independently at root and inside backend. For source development use `npm run dev` in each, with the API on 8080 and Next normally on 3000. Choose a loopback database and align frontend/CORS origins first. Prisma generation is already part of backend dev and build. Backend startup starts Express and shutdown disconnects Prisma. The checked package scripts do not automatically migrate or seed. Actual Render/Vercel dashboard commands are unknown.

## Environment limitations

- Frontend public API is configured as loopback locally. Backend dotenv files point to remote Neon, including the file named .env.test. Default dotenv load is cwd-relative and does not select .env.test automatically. Use explicit isolated overrides before running DB commands or the application.
- Backend required DB, frontend URL, signing/OTP, Cloudinary and Razorpay settings are present in the local configuration. The local Razorpay key has a test prefix and webhook secret is a placeholder. The previous read-only API authentication failure was not retested. Hosted secrets were not inspected.
- Brevo API/sender configuration is present. SMS and SMTP alternatives are unfilled. Actual external delivery, media operations and payment remain unverified in this audit.
- Render and Vercel are corroborated by public headers. Local Neon configuration supports the historical architecture. Production database host/account identity is unverified. Keep migration release placement explicit, rehearse backups and recovery, and verify the schema before routing traffic to a build that requires it.

## Phase 10B protections

| Protection | Source | Evidence |
|---|---|---|
| Rating aggregation serialization | `reviews.service.ts:337`, product lock/aggregate transaction | Current backend concurrency suite PASS |
| Capture replay and delayed failures after payment/refund | Capture terminal guard and Phase 13A failure allowlist | Locally verified with signed fixtures, including overlap. Webhook-first checkout is locally verified. [Phase 13A evidence](PHASE_13A_PAYMENT_FAILURE_PROTECTION.md) · [Phase 13B evidence](PHASE_13B_PAYMENT_RECONCILIATION.md). |
| Late pricing after clear/account switch | `cart-store.ts:522`, request generation and cart identity | Current frontend suite PASS for pricing responses. Phase 14A adds coupon/activation/session-context coverage. [Phase 14A evidence](PHASE_14A_AUTH_SESSION_CART_INTEGRITY.md). |
| Redundant delayed 401 refresh | `services/api.ts:319`, token comparison | Current frontend suite PASS |
| Credential quota isolation | `rate-limit.middleware.ts:24`, excludes session routes from credential budget | Source confirmed. Historical auth runtime evidence. |
| React stock hydration | `hooks/use-cart-stock.ts:6` and card/PDP subscriptions | Source confirmed. Historical Chromium evidence. |
| Account-aware pricing reuse | `cart-store.ts:536`, pricing scope and in-flight key | Current frontend suite PASS |

## Defects and debt

| Severity and evidence | Impact and proposed correction | Blocks |
|---|---|---|
| HIGH, originally reproduced in isolation | A late signed failure previously demoted paid fulfillment and refunded orders. The original narrow paid/confirmed guard is recorded in [Phase 13A evidence](PHASE_13A_PAYMENT_FAILURE_PROTECTION.md). P-01 locally corrected and verified; hosted confirmation remains open. | No local gate; payment release remains blocked |
| HIGH, source: `payments.service.ts:180`, `components/checkout/checkout-client.tsx:785` and `:817` | Webhook-first payment originally returned HTTP 409, skipping cart reconciliation and success navigation. Reproduced in Chromium and locally corrected with ownership-scoped same-payment replay. [Phase 13B evidence](PHASE_13B_PAYMENT_RECONCILIATION.md). | Hosted payment release qualification |
| HIGH, source: `backend/src/modules/admin/admin.service.ts:2104`, `:2294`, `reviews.service.ts:237` | Pending unpaid orders originally reached delivered, generated review links and could be rated. P-03 reproduced and locally corrected. [Phase 13C evidence](PHASE_13C_FULFILLMENT_INTEGRITY.md). Historical candidate records and hosted behavior remain unverified. | Hosted order/review integrity qualification |
| MEDIUM, source: `stores/auth-store.ts:54` | False guest state reproduced and locally corrected. Network/5xx stay unresolved with bounded retry; invalid refresh clears identity. Original hosted logout unverified. [Phase 14A evidence](PHASE_14A_AUTH_SESSION_CART_INTEGRITY.md). | Auth change validation |
| MEDIUM, source: `stores/cart-store.ts:463`, `:617` | Confirmed client cart/activation/coupon context races now have guarded state and transport handling. Local race and Chromium coverage; hosted and broader multi-tab conflict qualification remain open. [Phase 14A evidence](PHASE_14A_AUTH_SESSION_CART_INTEGRITY.md). | Cart change validation |
| MEDIUM, source: `components/product/product-json-ld.tsx:82`, `components/seo/json-ld.tsx:11` | Shared HTML-safe serialization verified locally with inert values and DOM parsing. No active exploit or hosted verification. [Phase 14B evidence](PHASE_14B_CATALOG_INTEGRITY.md). | Storefront security review |
| MEDIUM, source: `components/product/product-grid-client.tsx:114`, `lib/search-index-cache.ts:7`, `app/search/page.tsx:32` | Shop range now applies to canonical prices before pagination; stable paging locally verified. Batch 2 removed the first-100 search cap and 14B removed stale bundled Search error fallback. [Phase 14B evidence](PHASE_14B_CATALOG_INTEGRITY.md). | Catalog correctness work |
| MEDIUM, configuration: `backend/README.md:84`, `:98`, `backend/src/utils/cookies.ts:5` | Backend README now describes Lax cookies, committed migrations and explicit target/release verification. | Safe onboarding without this baseline |
| LOW, source: `backend/src/modules/products/products.service.ts:6`, `backend/src/modules/payments/payments.service.ts:210` | Reproduced stale warmed list stock after capture. Phase 13C invalidates the same-instance list cache after the paid transaction commits. Phase 14B reran the in-flight invalidation regression; a second process retained warmed list data for about 45 seconds, while tested PDP/cart reads stayed authoritative. Distributed coherence and hosted qualification remain open. [Phase 14 consolidated verification and handoff](PHASE_14_AUTH_AND_CONSISTENCY_CONSOLIDATED_REPORT.md). | No |
| LOW, tooling: Next workspace warning | Explicit Turbopack application root removed the parent-lockfile warning in the production-mode local build. | No |

The terminal failure diagnostic uses local application code and synthetic signed input. No provider webhook or browser payment was involved. Production-sized locking, hosted webhook order/retry, actual refund workflow, true responsive device behavior and multi-tab sessions remain open validation.

## Phase 15A security continuity

Source/configuration assessment completed on `main` at `fffb711`; deployed Vercel/Render revisions and settings remain unknown. Private evidence is stored outside Git in the local sibling directory `../auraville-security-private/phase-15a/`. Scope includes identity, provider/financial resilience, dependencies, browser/data isolation and operational controls. Recorded priority: 0 Critical, 5 High, 9 Medium, 1 Low, 1 Informational. These are local assessment priorities, not confirmed live vulnerabilities. Existing Phase 12–14 evidence and all readiness gates remain open where previously qualified. 15B begins only after explicit owner approval.

## Phase 15B infrastructure continuity

Infrastructure assessment is partially verified. Deployment identity, environment isolation, privileged access, and provider controls remain open. Private evidence is stored outside Git in the local sibling directory `../auraville-security-private/phase-15b/`. Consolidated risk priorities: 0 Critical, 6 High, 10 Medium, 1 Low, 1 Informational, not counts of live vulnerabilities. Prior local and isolated results retain their original scope. Owner dashboard evidence and explicit Phase 15C approval are required.

## Phase 15C-0 isolation

Supported local runtime and database commands require an explicit disposable target and verify its identity before writes. Guardrail and isolated PostgreSQL checks passed. Hosted environment isolation remains unverified. Private evidence is stored outside Git in `../auraville-security-private/phase-15c/`.

## Phase 15C Batch 1 continuity

Targeted session, authentication and recovery controls passed isolated verification. Broader acceptance, owner-dependent privileged access, and hosted qualification remain open. Restricted evidence is in the existing private Phase 15C directory. Await owner review before any further remediation.

## Phase 15C Batch 2 continuity

Priority dependency remediation and representative isolated tests passed. Full dependency acceptance is partial, including owner decisions on additional compatibility work and hosted verification. Private evidence and SBOMs are restricted to the existing private Phase 15C directory. Wait for owner review before starting Batch 3.

## Resumption order

1. Use explicit local database overrides and start from the passing checks above.
2. Preserve local P-01, P-02 and P-03 verification. Keep historical and hosted verification separate. Preserve scoped 14A/14B verification and obtain separate approval for Phase 15.
3. Capture hosted commit and migration metadata, then run hosted Razorpay Test Mode with an isolated account, safe inventory and webhook event evidence.
4. Address session/cart races and catalog/security debt alongside related enhancements. Keep changes scoped and update these documents with fresh evidence.

## Phase 15C Batch 3 continuity

Payment recovery and existing checkout/fulfillment behavior passed isolated verification. Hosted recovery ownership, provider Test Mode, retention and release checks remain open. Detailed evidence is private. Stop for owner review before Batch 4.

## Phase 15C Batch 4 continuity

Input, media and selected API abuse controls passed isolated checks. Hosted qualification, dependency compatibility and operational acceptance remain open. Detailed findings are private. Batch 5 requires owner approval.

## Phase 15C Batch 5 continuity

Scoped browser and sensitive-data controls were verified locally. Hosted compatibility and all release gates remain open; detailed evidence is private. Wait for explicit owner approval before Phase 15D or 15E.

## Security qualification step 1

Node 24.24.0 and backend Zod 4.6.7 passed scoped isolated macOS builds, database safety, regression and representative Chromium checks. The candidate retains the prior collection limits, request contracts and data guards. The shared source and lockfile reflect the backend change; hosted runtime and artifact parity remain unverified. Existing release gates are unchanged. Detailed evidence is in the private security records.

## Phase 16 continuity

[Greenhouse handoff](PHASE_16_UI_UX_HANDOFF.md) and [Phase 16G qualification](PHASE_16G_ACCESSIBILITY_AND_RESPONSIVE_QUALIFICATION.md) record scoped local browser, responsive and accessibility results. Physical-device and assistive-technology evidence, 200% text enlargement/zoom retests, owner visual and content acceptance, hosted verification and security gates remain open. Historical migrations and the retained backend are unchanged. No Git checkpoint or Phase 17 execution authorized.
