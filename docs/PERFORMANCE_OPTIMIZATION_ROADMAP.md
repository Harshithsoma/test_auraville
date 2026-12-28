# Auraville Phase 12B: performance optimization roadmap

**Status:** Phase 12A local investigation completed; hosted performance attribution pending. **Batches 1 and 2 are locally verified within their documented scope. Batch 3 targeted changes are locally verified. Batch 4 assessment is complete with partial hosted attribution; no infrastructure change was implemented.** See [Batch 1](PERFORMANCE_BATCH_1_EVIDENCE.md), [Batch 2 evidence](PERFORMANCE_BATCH_2_EVIDENCE.md), and [Batch 4 evidence](PERFORMANCE_BATCH_4_EVIDENCE.md).

This roadmap translates the [accepted Phase 12A evidence](PERFORMANCE_AUDIT.md) into separately approvable changes. The [master roadmap](DEVELOPMENT_ROADMAP.md), [engineering standards](ENGINEERING_STANDARDS.md), [baseline](CURRENT_BASELINE.md) and [production readiness register](PRODUCTION_READINESS.md) still govern implementation and release. Each batch needs its own approval. Combine batches only after explaining the shared dependency, isolation and rollback tradeoffs and receiving approval. A favorable local result does not authorize a production deploy.

## Evidence and sequence

The owner reports slowness on almost every part of the application, on mobile and laptop, on every visit over Wi-Fi in India. This is useful qualitative evidence, not a causal diagnosis. Treat warm-path latency as a separate question from idle wake-up. Phase 12A recorded homepage TTFB of 0.985–8.405 s (median 1.129 s) and catalog TTFB of 0.263–1.701 s (median 0.268 s), four paced samples per URL from one host. Those traces do not isolate hosting, SSR, API execution, or PostgreSQL.

| Batch | Priority / reasoning effort | Dependency and scope boundary |
|---|---|---|
| 12B.1 Pagination correctness | High / Medium | Locally verified. Deterministic tie ordering and complete traversal match the isolated database. |
| 12B.2 Admin dashboard | High / High | Locally verified against corrected pagination and independent SQL. |
| 12B.3 Loading states | High / High | Locally verified for sampled CLS, width and core regression gates; field attribution and broader timing profiles remain open. |
| 12B.4 Search | Medium-high / High | Locally verified for intent-only traffic, bounded catalog-wide search, stale response protection and warm suggestion target. |
| 12B.5 Backend and database | Medium / High | Category aggregates locally verified; price sort, projections, pooling and indexes remain evidence-gated. |
| 12B.6 Homepage rendering | High investigation / High | Local critical-path work may be evaluated independently; hosted cache or latency claims require 12B.8 attribution and private-cache isolation. |
| 12B.7 Media and frontend | Medium investigation / High | Collect representative asset and bundle traces first. Coordinate LCP changes with 12B.3 and 12B.6. No visual redesign. |
| 12B.8 Hosting and infrastructure | High investigation / Very high | Assessment complete, partially verified. Public timing and commercial eligibility review recorded; deployed parity, India traces and owner telemetry remain open. No configuration changes without explicit owner approval. |
| 12B.9 Consolidated verification | High / High | Reassess accepted batches in an identified candidate; record deferred or untested criteria. Does not close release gates. |

Security triage runs through its own approval and readiness process. In particular, confirm deployed dependency/advisory applicability and effective private-response cache isolation before expanding any public cache. The Phase 12A local Next/Image Optimization advisory match is not evidence of a production incident. Payment integrity (P-01–P-03), auth and data consistency (14A/14B), cybersecurity, industry benchmarking/UI/UX, accessibility and responsive design, regulatory and food commerce compliance, SEO/AEO/GEO, monitoring, backup/restore, hosted payment verification and controlled deployment all remain in the master roadmap. The Phase 16 redesign is out of scope here.

## Consolidated execution batches

| Execution batch | Subphases | Status |
|---|---|---|
| 1 | 12B.1, 12B.2, 12B.5 (in that order) | Locally verified; no hosted or release verification. |
| 2 | 12B.3, 12B.4 | Locally verified within measured scope; field verification remains open. |
| 3 | 12B.6, 12B.7 | Targeted local optimization and Order Details investigation recorded in [Batch 3 evidence](PERFORMANCE_BATCH_3_EVIDENCE.md). Hosted attribution and stock freshness stay open. |
| 4 | 12B.8 | Assessment complete, partially verified. [Batch 4 evidence](PERFORMANCE_BATCH_4_EVIDENCE.md). No hosting changes. |
| 5 | 12B.9 | Partially verified. [Batch 5 evidence](PERFORMANCE_BATCH_5_EVIDENCE.md) and [consolidated report](PERFORMANCE_CONSOLIDATED_REPORT.md); remaining local/hosted checks open. |

## Shared measurement, change control and rollback

- Use the [Phase 12A protocol](PERFORMANCE_AUDIT.md#scope-baseline-and-evidence-labels): explicit disposable PostgreSQL target, production-mode local build, the same fixture/cardinality/filter, viewport, network and CPU profile, browser state and observation window. Preserve existing Phase 11 working changes. Never use the remote dotenv default or share raw fixture harness credentials.
- Record revision and configuration, sample count, UTC timing, cold browser versus warm browser versus cold process/compute, errors, min/median/max and exact metrics. Use roughly five repeated local observations per important timing cell where practical and more for noisy decisions; include cache-hit/miss separately. Use field percentiles only with adequate, reported volumes. Reuse existing evidence when it matches; capture narrow before/after evidence where it does not. Local performance and hosted measurements are different evidence.
- Report isolated mechanism and risk, not promised savings. Capture redacted counts/latencies without credentials, tokens, order addresses or provider payloads. No production writes, destructive DB steps, live payments, induced sleep/restarts or load testing are part of this roadmap task or implied by it.
- Run affected tests and builds under [engineering standards](ENGINEERING_STANDARDS.md) at implementation time. Maintain role/owner checks, refresh rotation and CSRF, server-authoritative pricing/GST/coupons/stock, stored order facts, verified ratings, payment signatures/idempotence and accessibility. Prefer reversible, compatible code changes; identify rollback owner, previous known-good revision and abort criteria before any future release approval. Schema migrations are not presumed. An evidence-backed schema proposal, if ever needed, requires separate review, compatible rollout and isolated rehearsal.

## 12B.1 Pagination correctness

**Objective and evidence.** Make the eligible dataset fully traversable with stable order. Admin Products sorts by updatedAt alone before skip/take; on the static tied-timestamp fixture 100 rows over five pages contained only 83 unique IDs. Admin Orders, Admin Reviews and other timestamp-sorted lists are candidates for equivalent verification, not confirmed reproductions. Include Admin Coupons, customer My Orders and applicable catalog/variant lists in a bounded contract review; compare existing unique tiebreakers and do not rewrite already deterministic paths.

**Approach and benefit.** Preserve the existing primary and secondary sorting rules and append a unique stable tiebreaker at the database level wherever needed. Keep filters before pagination, existing limits, offset semantics, response shape and counts. Fix repeats/omissions on a static dataset without an API or client redesign.

**Acceptance and measurement.** Compare a full traversal with an independent expected eligible ID set and ordered query result. Assert same ID set, no duplicates, correct count, stable order across reruns and boundaries, and correct empty/final/out-of-range behavior. Cover timestamp ties spanning pages, non-tied ordering, representative filters/page sizes, limit validation and deep offsets; verify no result crosses users or roles. Record before/after query and response costs using the same data. Document that offset results can shift under concurrent writes; snapshot/cursor semantics are excluded.

**Release and rollback.** No schema/migration expected. If plan costs materially regress, re-evaluate instead of adding an unmeasured index. A compatible rollback restores the prior code path, including the known tie risk; defer rollout if stable ordering, filtering or access checks regress.

## 12B.2 Admin dashboard optimization

**Objective and evidence.** Replace the dashboard's browser-side walk of active products and today's orders. The scaled visit returned 13 product pages plus three order calls, within 19 total API calls and about 1.35 MB of overall API response bodies. The sequential loops make payload and latency grow with the datasets.

**Approach and benefit.** Add an authorized metrics response with bounded query work, without replacing existing paginated tables. Keep total/pending order semantics; compute today's order count using the same client-local date boundaries mapped to UTC (including the existing inclusive-end behavior unless proven equivalent). Revenue uses persisted totals for paid orders in the dashboard's existing successful status set. Count active products with at least one active variant whose stock is <=10, once per product. Do not infer paid revenue from displayed labels or change fulfillment status.

**Acceptance and measurement.** One dashboard metrics call instead of the 16 product/order calls on the same fixture, ignoring global auth/cart/search calls. Compare counts and totals to an independent reference on zero, mixed and large fixtures, including day-boundary and time-zone cases, pending/failed/refunded payments, and active/inactive variants. Check requests, decoded bytes, Prisma events and readiness time. Unauthorized callers must not get metrics; responses must not contain customer details or be shared-cached. Keep the existing error/retry experience.

**Release and rollback.** No migration expected. In a separately approved rollout, land compatible API support before switching the UI; the old table endpoints remain intact. Roll back the dashboard UI first if parity or authorization fails. Legacy browser-loop timing is historical, not proof of hosted savings.

## 12B.3 Loading states and layout stability

**Objective and evidence.** Reduce avoidable movement when loading shells give way to page content. Mobile/desktop checkout CLS was 0.373/0.298, My Orders 0.475, Order Details 0.589 and Admin Products 0.742. Largest shifts were tied to footer displacement plus admin form/table movement. Some non-layout waits are only source-supported, such as first-use checkout SDK loading.

**Approach and benefit.** Align loading/empty/error shell geometry with content and keep independent interactions available. Evaluate blocking waits only if reproduced. Keep auth checks, live-price/stock gates, payment sequencing, visible retry/status, keyboard focus and accessible announcements. Do not redesign routes, expose protected content while auth resolves, or add artificial delays.

**Acceptance and measurement.** CLS <=0.1 in comparable repeated mobile and desktop labs for applicable logged-in, guest, empty, populated, slow and failed states; pursue representative field validation separately. Capture shift attribution, paint, request counts and visual feedback. Retest no auth flash, stable cart rows/free-shipping bar, rating feedback, no blocked accessible controls, no overflow and no new pricing/auth round trips. Use the same local widths and add intermediate widths for responsive sanity.

**Release and rollback.** UI-only, no migration; revert affected shell changes independently. Hosted field evidence and provider timeouts remain separate. Payment flow correctness changes are excluded.

## 12B.4 Search performance and accuracy

**Objective and evidence.** Remove irrelevant catalog warm-up and first-100/staleness limitations. The global header preloads 100 full catalog records after a timer; measured transfer was about 83 KB on unrelated routes. Browser memory may remain stale after external changes.

**Approach and benefit.** Test scoped/on-intent warm-up and compact server suggestions with bounded TTL/invalidation, request cancellation, stale-response protection and a measured debounce. Preserve full search pagination and decide suggestion fallback/empty/error behavior. Use an allowlisted public projection only; never share-cache account or private search context. Treat losing the current speed of immediate local suggestions as a regression risk.

**Acceptance and measurement.** No global catalog index request on excluded routes; compare cold/warm request count, wire bytes and input-to-rendered suggestions against the Phase 12A sample. Target <=300 ms in comparable representative cases, including debounce; disclose cold-network outliers. Verify relevance of agreed queries, eligible items outside the initial 100, keyboard/touch navigation, rapid typing, accessibility and freshness after catalog, price, availability or rating changes. Preserve case/category/sort semantics and fallback.

**Release and rollback.** No schema change assumed. A compatible public endpoint, if chosen, ships before the UI switch. Restore the prior suggestion path if relevance/freshness or error rates regress. DB tuning depends on actual plans under 12B.5; do not add a search service or index speculatively.

## 12B.5 Backend and database optimization

**Objective and evidence.** Bound category query growth and attribute other database cost. At 65 categories, admin categories made 67–69 Prisma query events; the admin product selector inherits the overhead. Catalog price-sort misses were 47.0 and 65.3 ms locally versus <=1.1 ms on identical hits. A representative lateral plan is not the full Prisma plan or a production estimate.

**Approach and benefit.** Compare grouped active counts or filtered relation counts for categories, and measure exact plans and projection sizes for price sort, selection, filters, duplicate reads and page offsets. Separate pool acquisition, query execution, cache behavior and serialization. Coordinate production pool evidence with 12B.8. Keep canonical variant ordering and the authoritative totals, rating and inventory transactions; no unmeasured denormalization, pooling adjustment or index.

**Acceptance and measurement.** Category queries do not grow with category count and agree with the old totals for disabled, active and zero-product categories. Compare query counts, plans, buffers, p50/range and payload at matched cardinalities, filters and cache keys. Only accept other changes with a repeatable gain and unchanged stock/price/rating and availability-aware sort, count and page boundaries. Preserve privacy-safe telemetry.

**Release and rollback.** No migration or infrastructure change in the base batch. Revert query/projection changes if read parity, tail behavior or write consistency regresses. Index/DDL, actual pool config and migration work require separate approval, lock/rollout assessment and rollback plan.

## 12B.6 Homepage rendering and caching

**Batch 3 result.** CMS and both shelves now start together, with no additional cache or payload change. Same-instance category rename invalidation is verified. Timings, limits and stock follow-up: [Batch 3 evidence](PERFORMANCE_BATCH_3_EVIDENCE.md).

**Objective and evidence.** Isolate TTFB from render and fetch work. The homepage awaits CMS before rendering independent sections; CMS/catalog are fetched with no-store, and the sampled public HTML was private/no-store with Vercel CDN MISS. This supports a source-level sequential dependency, not a proven explanation for hosted delays.

**Approach and benefit.** Trace CMS, product shelves, secondary content and downstream work separately. Evaluate safe parallel scheduling, streaming or bounds on public CMS caching only after measuring the dependency. Do not let a noncritical degraded service blank the page. For any public caching, document eligible fields, key, TTL, invalidation on publish, stock/price/rating freshness and provider failure behavior. No account, cart, auth, checkout, order or admin responses go into public caches.

**Acceptance and measurement.** Compare cold/normal and repeated main-document TTFB, meaningful content/LCP, waterfall, API requests and cache behavior. Verify CMS publish/disable/fallback, unchanged rendered metadata/canonical/structured data, representative variant/price/stock/rating updates and anonymous versus authenticated isolation. Compare hosted timings only with 12B.8 matched evidence. No guaranteed savings.

**Release and rollback.** No schema expected. Stage policy and cache keys with a documented bypass/purge and return-to-dynamic path for staleness or disclosure. No customer data, business-semantics or infrastructure changes without approval. Resolve cache isolation and relevant security applicability before widening caching.

## 12B.7 Media, assets and frontend optimization

**Batch 3 result.** Removed the homepage Best Sellers eager image priority only. Local preload reduction verified; no image-byte or independent LCP gain established. Preserve the hero and Featured priority; hosted media attribution remains open. See [Batch 3 evidence](PERFORMANCE_BATCH_3_EVIDENCE.md).

**Objective and evidence.** Reduce proven excess transfer or work on a constrained client. Source shows responsive priority paths and a CMS native-image fallback. Local cold scripts were about 189–203 KB on initial public routes; fixture-dependent image timings and request counts do not prove which assets or prefetches are wasteful on the live site. Real provider and delivery timings remain unverified.

**Approach and benefit.** Inspect actual chosen srcset and dimensions, MIME/encoding, CSS slot and DPR, loading order, bytes and CDN/cache age for hero, Shop and PDP. Attribute run-time JS, components, Next link prefetch, fonts/static assets and third-party SDKs to specific routes before changing them. Prefer narrow fixes to a verified slow asset or boundary. For checkout SDK, separate authorized staging network/retry evidence from payment-integrity work; for Brevo distinguish provider acceptance from inbox delivery, and for Cloudinary distinguish upload from public image delivery.

**Acceptance and measurement.** Before/after cold and warm desktop/mobile plus constrained profile: compare route-specific bytes, image candidates, LCP, layout shift, request count and interaction cost. Preserve mobile fidelity, image alt text, responsive media, priority for the genuine LCP asset, keyboard operation, CMS assets and gateway availability/retry; no shared caching of user data. Accept each adjustment only with measured benefit and no meaningful regression.

**Release and rollback.** No migration expected. Prefer reversible image/asset config or component changes with fallbacks for previous asset URLs. No broad bundler/dependency upgrade, vendor migration, new font dependency, or Phase 16 redesign in this batch.

## 12B.8 Hosting and infrastructure optimization

**Batch 4 result:** [Batch 4 evidence](PERFORMANCE_BATCH_4_EVIDENCE.md) records slow post-TLS homepage waiting, an image LCP path, current costs and eligibility, and precise owner requests. The serving layers cannot yet be isolated. No implementation or Batch 5 approval is implied.

**Owner-confirmed configuration, not independently timed:**

| Service | Reported by owner | Still needed |
|---|---|---|
| Render | Free Node.js web service, repository Harshithsoma/test_auraville, branch main, live commit reported as 7356ada. | Backend execution region, running deploy ID/runtime, instance start/restart/idle events, CPU/memory and event-loop/request timing, replicas and effective connection reuse/pool settings. |
| Neon | Free, AWS Singapore, one reported production branch, 35.56 MB storage, 30.94 CU-hours since 2026-12-01. | Effective compute size/capacity, actual suspension/resume events, app-to-DB RTT, pool wait/connection acquisition versus query time, connection counts, egress and backup/restore requirements. Usage is cumulative, not a saturation measurement. |
| Vercel | Free tier, Fluid Compute enabled, 1 vCPU/2 GB standard function resources, Node.js 24.x, Cold Start Prevention off, reported usage below allowances. Sandbox iad1 (Washington, DC). | Production deployment SHA and actual function execution region(s), SSR/outbound spans, cold/warm instance markers, CDN and optimizer status and real-user telemetry. Sandbox iad1 is not production region evidence. |

**Objective, evidence and method.** Determine which layer is slow, including on ordinary repeat visits. Render policies allow idle spin-down on Free and Neon documents scale-to-zero; neither proves an event occurred in a measured Auraville visit. On separately approved diagnostics, pair natural slow and normal initial/repeat visits from India with request IDs and UTC timestamps, browser DNS/TLS/TTFB and route waterfalls; align Vercel edge/function/render/outbound timing, Render service arrival/instance boot/middleware/API and Neon pool/wake/SQL spans. Separate reused browser caches and connections from warmed services. Check region and workload counters, DNS/CDN and safe provider traces. Use ongoing telemetry where available rather than repeated probes; no forced wake-up, keep-alive pings or load tests. The [Phase 12A owner checklist](PERFORMANCE_AUDIT.md#hosted-timing-and-ownership-checklist) specifies what to export without secrets.

**Commercial suitability and options.** Verify the exact Vercel plan/contract. If it is Hobby, the [Vercel terms](https://vercel.com/legal/terms) limit it to personal or non-commercial use; commercial ecommerce needs a permitted plan or host before launch, independently of speed. [Render's Free guidance](https://render.com/docs/free) advises against production use and describes idle spin-down; treat availability and performance as separate decisions. [Neon plan guidance](https://neon.com/docs/introduction/plans) describes Free for smaller/prototype workloads; verify actual terms, headroom, backup/restore and support needs rather than inferring a commerce ban. Have the owner confirm plan eligibility and applicable obligations.

| Option | Cost reference and likely tradeoff |
|---|---|
| Keep the current free topology for permitted dev/preview use while profiling | No new base subscription. App-side request/byte reductions are still worth measuring. No assurance of commercial eligibility, continuous availability or improved warm latency. |
| Targeted same-provider upgrade or closer supported service region | Public USD reference reviewed 2026-12-27: [Vercel Pro](https://vercel.com/pricing) lists $20/month base before additional usage/taxes; [Render Starter compute](https://render.com/articles/render-vs-railway) is listed at $7/month per instance before applicable workspace, egress and add-ons. [Neon paid plans](https://neon.com/docs/introduction/plans) are metered; quote from current CU-hours, storage, backups and egress, using always-on versus suspending scenario assumptions. These are comparison inputs, not a required bundle or savings estimate. |
| Compare a permitted co-located free or paid alternative | Verify usage rights, region availability, quota/SLA, expected traffic and backup/egress costs; price the full recurring stack, seats, monitoring and support. Migration can change network latency, data locality, cookie/CORS behavior, webhook routing, dynamic rendering and operational burden. No provider selected. |

**Acceptance and rollback.** Produce a correlated root-cause account or explicitly state what is inconclusive. Compare warm and naturally idle paths, saturation and cost, with date/window and sample counts. Any approved plan/region proposal must name its expected benefit and measured proof, an eligible commercial option, outage allowance and break-even assumptions. Before a separate approved cutover, rehearse backup/restore and health, HTTPS/DNS, session/CORS and webhook continuity in staging; require a tested old-origin routing rollback, data reconciliation if replication/cutover is involved and a release owner. This roadmap authorizes no hosting, database, region, contract or configuration change.

## 12B.9 Consolidated performance verification

**Batch 5 result:** [Batch 5 evidence](PERFORMANCE_BATCH_5_EVIDENCE.md) completed major local reruns, closed the rating-submit harness timeout, and verified the isolated customer/admin payment method matrix. Cart feedback missed the local objective; extended browser and field results remain open. See the [consolidated report](PERFORMANCE_CONSOLIDATED_REPORT.md).

**Objective and evidence.** Establish comparable before/after evidence for accepted changes and identify remaining bottlenecks. The current baseline combines local fixtures and sparse public samples; there is no production field sign-off. Use the same release-candidate SHAs, settings and scenarios when interpreting gains.

| Proposed engineering target | Measure |
|---|---|
| LCP <=2.5 s, INP <=200 ms, CLS <=0.1 | Field p75 by mobile/desktop when sample size permits, with date range and coverage. Matched lab LCP/CLS plus Event Timing where available; TBT is a diagnostic, not INP. [Web Vitals guidance](https://web.dev/articles/vitals) |
| Subsequent navigation <=1 s where feasible | Start at activation/navigation, end at meaningful route content, not at spinner; record prefetch/router cache state. |
| Search suggestions <=300 ms | Input to correct suggestions rendered, including debounce; distinguish cold/warm and failure paths. |
| Cart and rating feedback <=100 ms | Input to visible feedback; separately verify authoritative reconciliation, failure/retry, persistence and stock/discount correctness. |
| Typical warm API from India <=300–500 ms | Specify representative endpoint, payload and request conditions; report median and range, network and origin where available. Do not present this range as an SLA. |
| Complete static pagination | The union of IDs across pages equals the independently computed filtered set, with no duplicates and stable tied ordering. |

**Approach and acceptance.** Compare affected storefront, search, variants, cart, checkout, auth, orders, rating, admin and asset paths with matched lab metrics and representative authorized hosted evidence where available. Retest ownership/roles, authoritative pricing and payment invariants, freshness, focus, keyboard/touch and responsive layouts, SEO and error recovery. Capture page/API/DB evidence, costs and acceptance per batch; mark insufficient data or environment parity as unverified, not passed. Payment smoke is isolated/stubbed unless separately approved provider Test Mode evidence exists. Evaluate cumulative gain and regressions without claiming launch readiness.

**Release and rollback.** No migration or deployment is part of verification. Revert or hold the responsible approved batch when an acceptance gate fails; keep the previous candidate identifiable and preserve open risks for the review owner. Release can proceed only through the existing readiness and controlled rollout phases.
