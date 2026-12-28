# Phase 12B consolidated performance report

**Disposition: partially verified.** Batches 1-3 core changes are locally verified; Batch 4 is an assessment with partial hosted attribution; Batch 5 reverified key behavior and completed the prior rating save and payment-label checks but did not meet every local or field acceptance criterion. Not deployed or production verified. Production release remains blocked.

## Nine subphases and five batches

| Subphase | Batch | Original finding | Implemented or assessed | Current verification |
| --- | --- | --- | --- | --- |
| 12B.1 Pagination | 1 | Tied timestamps omitted/repeated records | Stable secondary ID ordering, existing offset semantics | Locally verified: all 1,206 products, 13 guarded traversal scenarios. Concurrent insert/update/offset limitations remain. |
| 12B.2 Admin dashboard | 1 | 16 dashboard-specific requests, 1,345,243 decoded B | Authorized date-bound metrics API, private/no-store | Locally verified: one request in each sampled dashboard load, integrated metric parity. Prior 110 B and 6.81 ms matched median retained as historical comparisons, not new timings. |
| 12B.3 Loading stability | 2 | Checkout, order and admin layout shifts | Stable reserved shells, identity-bound retained state and loading panels | Locally verified scoped CLS: 50/50 within 0.1, no overflow. Detail timing variability remains in 14A. |
| 12B.4 Search | 2 | Global 81,887 B warm-up; first-100 cap | Intent-only compact suggestions and catalog-wide bounded matches | Locally verified with 0 idle hits at five widths, 140 ms median (128-155), 15 samples, freshness/keyboard/race/limits guards. Hosted scale unverified. |
| 12B.5 Backend / DB | 1 | Category counts scaled with categories | Grouped count query plus categories query | Locally verified: two data queries across six dataset sizes. Broader price-sort, pooling and stock work remains deferred/evidence-gated. |
| 12B.6 Homepage rendering | 3 | CMS delayed both shelf queries | Concurrent starts without new shared cache, category edit invalidates product-list cache on serving process | Locally verified: 255 ms original to 127 ms Batch 3 and 128 ms current in controlled delayed-request window. Public CMS/category snapshots verified; ordinary cache TTL and cross-instance caveats remain. |
| 12B.7 Media/frontend | 3 | Offscreen Best Sellers preload | Removed only its eager flag; kept hero and Featured | Locally verified: one fewer preload on mobile and desktop, lazy paint on scroll. No transfer reduction or isolated LCP benefit claimed. |
| 12B.8 Hosting | 4 | Slow hosted samples, unknown provider attribution | Assessment only, no configuration or purchase | Assessment completed, partially verified; exact hosted revision/regions and causal timing, India and real-user metrics, and commercial eligibility remain open. |
| 12B.9 Complete verification | 5 | Combined regression risk and earlier rating harness timeout | Consolidated reruns; test-harness corrections only | Partially verified: significant local paths passed, cart objective missed and extended browser/field coverage still open. No implementation correction authorized by evidence. |

Individual reports: [Batch 1](PERFORMANCE_BATCH_1_EVIDENCE.md), [Batch 2](PERFORMANCE_BATCH_2_EVIDENCE.md), [Batch 3](PERFORMANCE_BATCH_3_EVIDENCE.md), [Batch 4](PERFORMANCE_BATCH_4_EVIDENCE.md), [Batch 5](PERFORMANCE_BATCH_5_EVIDENCE.md), and [Phase 12A](PERFORMANCE_AUDIT.md). Read the methodology and confidence limits in the individual reports as well as this summary.

## What can be concluded

- Dashboard request count fell 93.75% and prior fixture payload approximately 99.99%. Category work remains bounded; at 65 categories the original 66 events became two, about 97% fewer. Current guard reruns confirm counts/semantics, not historical latency on a new environment.
- Idle search transfer is eliminated in the sampled unrelated routes. Exact warm suggestion median moved 137 to 140 ms with overlapping ranges, below the 300 ms lab target. Current controlled CMS/shelf request window is ~50% shorter than Batch 3's baseline. Controlled mobile home TTFB 279 to 142 ms and desktop 271 to 142 ms do not estimate hosted gains.
- Current constrained mobile home LCP 796 ms vs 740 ms after Batch 3; ranges overlap and the response is fixture-dependent. Order Details final H1 and zero CLS persisted, with mobile/desktop variability and an existing session/cart activation wait. No production CWV or INP verdict.
- Phase 11A: real isolated persistence, coalescing, rollback/retry, and one product rating across variants/repeat purchase. Phase 11B: 11 customer/admin browser pairs; no sensitive instrument/raw data in tested detail responses. Synthetic payment flow verifies application behavior, not provider delivery.
- Browser guest/account representative flow passed with a stub. Cart quantity feedback 445 ms median across three interaction samples did not meet the approximately 100 ms lab objective; no matched evidence that Phase 11 or 12B introduced this delay. Complete delayed browser pricing race, account-switch and payment failure matrix remains open.

## Phase 14 continuity

[Phase 14 consolidated verification and handoff](PHASE_14_AUTH_AND_CONSISTENCY_CONSOLIDATED_REPORT.md) preserves the five-sample cold catalog measurements (5 plain vs 8 price-aware Prisma statements, 0 on warm repeats), local 45.39 s cross-process expiry observation, and zero idle Search requests in the five-width Shop sweep. It separates the historical Search and Order Details measurements from the Phase 14B repeats. The old 445 ms cart feedback was not reproduced, a like-for-like filtered baseline is unavailable, and hosted attribution and Phase 12B scope remain partially verified.

## Deferred issues and explicit gates

| Finding | Owner / next action |
| --- | --- |
| P-01 delayed failure can demote paid/refunded; P-02 webhook-first UI can fail; P-03 unpaid fulfillment/rating boundary | 13A, 13B, 13C respectively. Release remains blocked. |
| Payment-driven stock cache freshness | Phase 13C locally verified post-commit invalidation of the API instance product-list cache. TTL remains 45 s per populated entry. Phase 14B locally measured roughly 45 s cross-instance stale stock/price/availability; uncached detail and checkout stayed authoritative. Hosted load/freshness and further cache decisions remain open. [Payment/cache evidence](PHASE_13C_FULFILLMENT_INTEGRITY.md). |
| Order Details readiness and auth/cart/coupon races | 14A locally verified: authorized detail request no longer waits for cart; zero measured detail CLS at five widths. Matched warm quantity median 39 ms before / 42 ms after; no claim of a field speedup. [Phase 14A evidence](PHASE_14A_AUTH_SESSION_CART_INTEGRITY.md). |
| Wider consistency and security/advisory applicability | 14B and 15. No new critical exposure confirmed; previous findings remain open. |
| Accessibility and real device QA | 16G and 19F. |
| Hosted timing/regions/parity, staging, commercial plan | Batch 4 owner checklist; explicitly authorize any implementation. Preserve historical 6.472/1.127 s home TTFB and separate 66 ms TTFB/3.288 s LCP trace; not an India-verified sample. |
| Monitoring, backups/restore, release regression, live-provider Test Mode and recovery | 19A-19F, in particular hosted Razorpay 19E, and migration/rollback rehearsal in 20A. No production provider or data writes. |

**Next decision:** Phase 13A can safely be considered as a separate, approved isolated engineering task on P-01. It does not require declaring Phase 12B fully closed or authorizing deployment. Complete the remaining local matrix and obtain owner/provider evidence before broader claims. No Phase 13A, commits, pushes, or deployment were performed. Production data, application source, dependencies, schema, migrations and hosting configuration were unchanged during Batch 5.
