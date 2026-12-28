# Phase 12B Batch 1 evidence

**Scope:** 12B.1 pagination, 12B.2 admin dashboard, then 12B.5 category queries. Implemented and verified in isolation. Phase 12A local baseline remains accepted; hosted attribution is pending. The owner has not authorized Batch 2 or a deployment.

## 12B.1: deterministic pagination

Admin Products sorted by updatedAt alone before SQL OFFSET/LIMIT. Tied timestamps could be split differently by the planner, repeating some records and omitting others. Added id ASC after all existing keys in Admin Products, Admin Orders, Admin Reviews, Admin Coupons, customer orders, public reviews, and public catalog popular/newest. Admin Orders/Reviews and catalog popular did not reproduce a repeat on these fixture traversals, but had the same non-unique ordering defect. Catalog SQL for price ascending/descending already orders by unique product ID after its existing availability, canonical price and creation keys and was not changed. Variants are not separately paginated by these APIs and their ordering and selection were untouched. No new frontend requests, count/query calls, filters, limits, response changes or paging UI changes.

| Traversal | Before distinct / returned | After distinct / expected, matched independent DB set |
|---|---:|---:|
| Admin Products first five, limit 20 | 83 / 100 | 100 / 100 |
| Admin Products full | 1,079 / 1,206 | 1,206 / 1,206 |
| Admin Orders full | 5,041 / 5,041 | 5,041 / 5,041 |
| Admin Reviews full | 3,098 / 3,098 | 3,098 / 3,098 |
| Admin Coupons, tied fixture, limit 7 | 71 / 75 | 75 / 75 |
| Customer orders full, one owner | 492 / 501 | 501 / 501 |
| Public reviews, tied product fixture, limit 20 | 89 / 90 | 90 / 90 (verified at limit 11 and a repeated first-five run at limit 20) |
| Public catalog newest full | 1,136 / 1,206 | 1,206 / 1,206 |
| Catalog popular and both price directions, full | 1,206 / 1,206 each | 1,206 / 1,206 each |

The guarded regression checks first, middle, last, out-of-range and empty pages, page metadata and repeats, independent ID sets and timestamp ordering, combined admin product filters, category/search and both price directions, HTTP maximum accepted limits and invalid limits/pages, and customer ownership (including detail 404). Deterministic offset pagination does **not** guarantee a stable snapshot across concurrent inserts, deletes or updates. No cursor, schema or index change.

## 12B.2: dashboard aggregate endpoint

The previous browser loaded every active catalog page and every order page for the operator's local calendar day, plus separate counts for all and pending orders. Affected metrics were low-stock product count, today's count and today's revenue because those used row traversal. Total and pending used database counts. The dashboard has five cards and shortcuts; no other product-status counts, recent-order list or chart was present.

`GET /admin/dashboard/metrics?dateFrom=<UTC ISO>&dateTo=<UTC ISO>` keeps authenticated admin authorization, validates required date bounds and sends only the five numbers under data with private/no-store. It uses count and sum queries, not full records. All orders and status=pending are unbounded totals; today's count is all states within the same inclusive client-local start/end converted to UTC. Revenue sums persisted order totals only for paid payments in confirmed, packed, shipped, out_for_delivery or delivered orders. Cancelled, refunded, failed, pending payment and missing payments do not count toward revenue. Low stock counts distinct active products with at least one active variant at stock <=10, including zero. It does not multiply by variant count. No global time-zone or accounting policy was introduced. The range represents the viewing operator's local day, not a separately defined business time zone.

Parity matched independent SQL and the corrected paginated calculation on scaled data, an empty fixture, and a mixed boundary fixture (including exact endpoints and one millisecond outside). Admin 200, anonymous 401, non-admin 403, malformed/reversed ranges 400 and private/no-store were verified. The UI uses the existing rendering, loading, error and refresh path.

## 12B.5: category aggregates and query investigation

Admin Categories fetched ordered categories/all-product counts and issued one additional active-product count per category. It now fetches categories ordered by name and product counts grouped by category ID and active flag. Empty groups map to zero. Independent SQL verified totals and active counts including disabled products and empty categories at 1, 60 and 260 categories, with exactly two SELECTs for each. The repeated performance fixture at 65, 125 and 325 categories likewise used two data queries; one 125-category sample also emitted a connection-management event. Admin category mutation routes and UI contracts were not changed.

Price-sort IDs use a ranked lateral variant selection and an availability-aware sort before SQL pagination, followed by hydration of only the winning page. The total-count query and relation projections are bounded by existing contracts. Paired miss timings varied even for this unchanged path; no low-risk change with a demonstrated isolated gain was established. No speculative index, raw SQL rewrite, smaller public contract, cache change, or pool tuning. Retain exact selective price-sort/payload profiling in later evidence-driven work; hosted pool wait, service RTT and compute wake-up belong to 12B.8. The public loaded-page price filter and stale browser cache remain assigned to their existing phases.

Readonly EXPLAIN ANALYZE on the clone: grouped category count was a hash aggregate over 1,206 products (~0.68 ms in one plan); low-stock count used matching product/variant predicates (~1.82 ms in one plan). Deep Admin Orders ID-only offset 4,780 used the existing createdAt index plus incremental sorting, 1.75–1.90 ms after versus 0.89–1.73 ms before (two alternating samples each). Existing indexes do not cover every secondary sort. This small measured sort cost is accepted for correctness locally; larger workloads require more evidence, not an unapproved index.

## Matched measurements

Loopback, macOS Node 20.11.1, PostgreSQL 16.15, Prisma 6.19.3, Next production build, synthetic fixture (1,206 products, 2,412 variants, 65 original categories, 5,041 orders before the final checkout smoke). No remote database or provider used. Decoded response sizes exclude unrelated global browser calls. Service calls measure code/API work separately from real browser or production timings. Latencies below are min / median / max in ms (even-sample median averages the middle two); query events can include connection setup on cold runs.

| Operation / method | Before | After | Change |
|---|---|---|---|
| Admin Product page 2 service, n=7 each | 3.94 / 6.04 / 7.33; 5 events | 4.04 / 4.42 / 4.93; 5 events | -1.62 ms median; no added data queries |
| Admin Orders page 2 service, n=7 each | 1.16 / 1.55 / 2.38; 3 events | 1.33 / 1.38 / 1.76; 3 events | -0.17 ms; no added data queries |
| Admin Reviews page 2 service, n=7 each | 0.75 / 0.88 / 1.36; 2 events | 0.92 / 0.97 / 1.02; 2 events | +0.09 ms |
| Customer Orders page 2 service, n=7 each | 2.65 / 3.50 / 3.72; 6 events | 3.10 / 3.34 / 4.18; 6 events | -0.16 ms |
| Public Reviews page 2 service, n=7 each | 0.81 / 0.95 / 1.00; 2 events | 1.05 / 1.10 / 1.18; 2 events | +0.15 ms |
| Catalog popular/newest page 2, uncached service, n=7 each | 2.83 / 3.04 / 4.17; 3.79 / 3.99 / 5.06 | 3.71 / 3.90 / 4.27; 3.84 / 3.96 / 5.05 | +0.86 / -0.03 ms median; 5 events each both runs |
| Dashboard browser, n=4 each, same timezone/viewport | 16 calls, 1,345,243 B; 241.8 / 292.5 / 701.2 | 1 call, 110 B; 61.1 / 74.7 / 370.5 | -15 calls (-93.8%); -1,345,133 B (-99.99%); -217.8 ms observed median |
| Dashboard fixed 25-order instant, corrected old HTTP versus new, n=6/7 | 136.08 / 144.28 / 256.79; 90 steady events | 5.03 / 6.81 / 12.27; 6 events incl. admin auth | -137.47 ms (-95.3%); -84 events (-93.3%) |
| Dashboard matched service check, n=7 each | 100.97 / 106.51 / 117.42; 74 events | 1.32 / 1.95 / 2.44; 5 events | -104.56 ms (-98.2%); -69 events (-93.2%) |
| Categories 65 / service, n=7 each | 9.44 / 13.12 / 18.54; 66 events | 1.08 / 1.20 / 3.17; 2 | -11.92 ms (-90.9%); -64 events |
| Categories 125 / service, n=7 each | 19.38 / 20.06 / 25.98; 126 events | 1.19 / 1.29 / 1.35; 2 steady | -18.77 ms (-93.6%); -124 events |
| Categories 325 / service, n=7 each | 33.18 / 38.66 / 174.67; 326 events | 2.39 / 2.63 / 6.24; 2 | -36.03 ms (-93.2%); -324 events |

Browser navigation timing is exploratory and includes auth/render, not a hosted user metric. Browser metric counts and payload sizes were constant in all four samples. Offset latency differences are local and small in absolute terms on this fixture; do not extrapolate to production scale.

## Regression, safeguards and rollout

- Frontend lint, typecheck, production build (known parent-lockfile warning), backend typecheck/build, Prisma schema validation, diff checks, and ten Phase 10B/11A/11B state tests passed. The existing Phase 10B DB test initially failed on a reused fixture containing other verified ratings. It passed on a clean local clone with fixture ratings reset coherently; only the disposable target guard/import paths changed in the temporary test copy. No committed legacy test change.
- New guarded tests: `backend/tests/phase12b-pagination.ts`, `phase12b-dashboard.ts`, `phase12b-categories.ts`. Use explicit loopback settings and RUN_PHASE12B_DB_TESTS=1. Pagination requires the scaled Phase 12A clone plus 75 synthetic tied coupons and 90 approved tied reviews. The empty dashboard fixture must start with zero products/orders. Category tests require a disposable empty/small fixture; generated rows are scoped by test prefix. Raw diagnostic scripts use synthetic data and must not be shared with literal fixture credentials.
- Chromium verified the dashboard, Admin Products/Orders/Reviews page 2, category rendering, mobile customer order list/detail and rating save, guest PDP/add-to-cart pricing and authenticated cart/coupon pricing parity. No page errors in the final smoke. Earlier selectors matched a hidden category menu and one repeated run reached the local limiter; the final scope-specific smoke passed without changes to application limits. Phase 11B method labels and matching-attempt rules were covered by state tests; the full payment-method browser matrix was not rerun. Guest and authenticated order creation/verification returned 200 using local Razorpay stub only; server retained the account email. No external payment or provider was touched. Neither this nor isolated capture replay closes P-01–P-03.
- No dependencies, schema, migrations, hosting, production data, commits, pushes or deployments changed. Existing Phase 11 work was preserved. No infrastructure or cold-start attribution was attempted. Roll back the dashboard client before removing the additive endpoint; category grouping and ordering can be reverted separately, with pagination rollback restoring the known tie defect.
- Next recommended batch: Batch 2 (12B.3 loading stability then 12B.4 search), awaiting explicit approval. Batch 3: 12B.6/12B.7; Batch 4: 12B.8; Batch 5: 12B.9. All payment, authentication, security, compliance, backup/restore and release gates remain assigned and open.
