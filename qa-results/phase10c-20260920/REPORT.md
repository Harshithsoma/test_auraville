# Phase 10C pre-deployment verification

## Verdict
PHASE 10 NOT READY FOR DEPLOYMENT

## Isolation and preservation
The configured backend database is non-local and was NOT connected to.
The rehearsal used a newly created database, auraville_phase10c_legacy, in the
existing audit-only postgres:16-alpine container codex-auraville-phase10b. Docker
inspection confirmed its binding is 127.0.0.1:55432, not a production host.
No reset, truncate, drop-table, production write, real payment or historical migration
edit was performed. The SQL fixture and before/after files contain synthetic IDs only.
Earlier dirty Phase 9/10 application files were preserved.

## Legacy migration rehearsal: PASS
Applied the first 16 unchanged migrations to the new database using Prisma migrate
deploy. Inserted representative legacy fixtures, snapshotted them, then applied
20260919090000_verified_product_ratings through migrate deploy without changing it.

| Entity | Before | After migration |
|---|---:|---:|
| User | 6 | 6 |
| Product | 7 | 7 |
| ProductVariant | 14 | 14 |
| Order | 7 | 7 |
| OrderItem | 7 | 7 |
| Review | 12 | 12 |

Two general testimonials and ten legacy verified rows were preserved. Seven rows
became canonical: one historical duplicate and two rows missing user/product identity
were excluded. The latest updated row won the duplicate user/product group, even
though its variant differed. No historical review row was deleted.
A legacy verified row with user/product but null order provenance remained canonical;
the migration trusts its persisted verification flag, not reconstructed catalog data.
All original Review fields, all User/Variant/Order/OrderItem rows, and Product fields
other than rating/count had unchanged comparison hashes.

All products started with deliberately stale rating=4.9/count=999. Expected and actual
post-migration average/count: p1=4/1, p2=5/1, p3=3/2, p4=3/2, p5=0/0, p6=0/0,
p7=3/1. p5 has no reviews; p6 has only a general testimonial. Products have two
variants each. Rating-only rows mapped to NONE; approved/pending text preserved.
The old schema has no distinct rejected-text state, so a pre-migration REJECTED
fixture cannot truthfully be represented. Post-migration rejection was tested.

Application services against this migrated database passed: ownership, delivery,
manipulated product/item rejection; 0/6 validation rejection; 1/5 acceptance; updating
an existing canonical review; switching purchased variant without count inflation;
second-customer count increase; rating-only; optional text pending/approve/reject;
general testimonial independence. Final independent SQL aggregate comparison found
zero mismatches and zero duplicate canonical groups.

Migration duration in this tiny fixture: 39.64 ms, NOT a production estimate.
The migration updates Review and all Product caches and uses ordinary index creation;
DDL and non-concurrent indexing can block writes. There are no dropped tables or
unsafe no-default NOT NULL additions. Ranking precedes unique-index creation. The
old order-item unique index is intentionally replaced. SQL has no explicit BEGIN/
COMMIT wrapper; no claim of tested failure rollback or online migration safety is made.
Production-sized timing, lock contention and backup recovery remain deployment planning.

## Genuine schema drift corrected
Prisma migrate status alone said up-to-date, but migrate diff found the existing
schema's ProductNotifyRequest(productId,userId,isActive) index missing from migration
history. Severity: medium (schema consistency/query performance; no row loss).
Smallest correction: new additive migration 20260920094500_product_notify_lookup_index.
No historical migration or application business logic changed. Applied only locally.
Afterward migrate status reported all 18 applied; migrate diff --exit-code reported
No difference detected. Ordinary index construction may block notification writes.
Production drift was not inspected, and this is not a production drift certification.

## Razorpay test-mode E2E: BLOCKED
The configured key has rzp_test_ prefix, but a read-only authenticated Razorpay orders
request returned HTTP 401. The configured webhook secret is a placeholder. No complete
credential or returned order data was logged. No provider order/payment/refund was made.

Successful hosted payment, frontend verification with a real provider response, real
webhook delivery/replay, exactly-once inventory across real verify/webhook timing,
hosted cancellation/failure, and session retention during hosted payment: BLOCKED.
Existing local signature/concurrency/terminal replay tests passed as supplemental
regressions, not hosted E2E. Nine customer/admin status views passed using local data.

## Phase 10B regression reruns
1. Rating aggregate concurrency: PASS, twelve rounds.
2. Paid/refunded payment replay preservation: PASS, local signed event suite.
3. Late cart-pricing protection: PASS, saved state tests.
4. Delayed 401 refresh reuse: PASS; eight concurrent local authenticated requests
   used one real local refresh, cookie rotation/logout/relogin passed.
5. Rate-limit separation: PASS for ordinary auth scenario; high-volume browser reloads
   hit the unchanged session throttle. The first status batch was therefore inconclusive.
   Restarted only the local process and reran isolated status/cart batches successfully;
   no limit/security configuration was weakened.
6. Stock snapshot/hydration: PASS, final broad browser run had no page errors.
7. Guest/account pricing scope: PASS, saved freshness and in-flight scope tests.

Guest/account cart add/remove/coupons passed with five pricing requests for five changes;
account test explicitly asserted authenticated Checkout. Quantity progress DOM stability
and guest persistence passed. All nine status states matched customer/admin list/detail.
Products, PDP, Featured, Best Selling and search aggregates agreed. Responsive checks
at 375/430/768/1280/1440 passed document-overflow assertions, including rating editor,
checkout and admin tables. Shop sorting and pagination were source-reviewed, not newly
exercised through every control in this phase. No physical-device claim is made.

## Validation commands
From frontend root: npm run lint; npm run typecheck; npm run build;
NEXT_PUBLIC_API_BASE_URL=http://localhost:8080 backend/node_modules/.bin/tsx --tsconfig tsconfig.json --test tests/phase10b-state.test.ts

From backend: npm run typecheck; npm run build; npx prisma validate;
RUN_PHASE10B_DB_TESTS=1 DATABASE_URL=<explicit isolated phase10b test DB> with local-only
signing secrets: ./node_modules/.bin/tsx tests/phase10b-regression.ts

Migration checks used explicit isolated DATABASE_URL on every command:
prisma migrate deploy; prisma migrate status;
prisma migrate diff --from-url <isolated DB> --to-schema-datamodel backend/prisma/schema.prisma --exit-code

Repository: git diff --check.
All above passed after the additive migration. Existing Next multiple-lockfile warning
and Node-test unavailable-browser-storage warnings remain non-failing.

## Next gate
Obtain functioning Razorpay TEST credentials and a real TEST webhook secret/endpoint,
then execute the requested hosted success/cancel/failure, ordering/replay, stock and
session checks against an isolated database. Do not deploy until that gate passes.
