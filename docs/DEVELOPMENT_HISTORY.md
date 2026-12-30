# Development history

Recovered on 2026-12-27 from Git, current source, migration files and QA reports. The dates and results below refer to their original evidence. Public deployment version is tracked separately.

| Milestone | Repository evidence and current status |
|---|---|
| Foundation, auth, addresses, indexes | April-May migrations and current auth/account modules. Password/OTP flows, refresh families, CSRF and ownership are source-confirmed. |
| Verified review flow and legacy notifications | May migration group and `reviews.service.ts`. Email-token flow remains. Legacy notification storage remains. Two May migration files are empty historical entries. |
| Product variants and coming-soon redesign | May merchandising and July lifecycle migrations. Variant stock/activity governs storefront eligibility. July `5fa6f13` restored the launch migration. |
| Account cart and tracking | `ed2152b`, `b45b472`, and July migrations. Account cart with merge idempotency, out-for-delivery and tracking present. |
| Phase 5/6 and Phase 7 cards/PDP | Shared cards and responsive PDP are present, with August commits `6cd2877`, `fcf8865`, `df31af2`, `3f46134`. The exact boundaries of older requested phases cannot be derived from current history. |
| Phase 8 orders | `83e169f` and current order components. Compact list, separate details, receipts, status timeline, pagination and ownership present. |
| Phase 9A cart | `7356ada` commits buffered repricing, stable rows and free-shipping progress. Historical QA includes browser quantity and coupon tests. |
| Phase 9B authentication and email | `7356ada` commits auth API/client and checkout changes. Account checkout email is fixed and server-selected. Refresh single-flight, Web Locks when available, and login hydration remain. Initial hydration error handling still has a gap, recorded in baseline. |
| Phase 9C admin and status | `7356ada` commits responsive review subject treatment and shared customer/admin status interpretation. |
| Phase 10A ratings | `7356ada` commits the canonical user/product rating migration and service/UI changes. Optional text moderation and testimonial separation remain. |
| Phase 10B corrections | All seven fixes committed at `7356ada`. Their regression coverage and remaining gaps are in the baseline. [Original audit](../qa-results/phase10b-20260920/AUDIT.md). |
| Phase 10C migration rehearsal | `7356ada` contains both last migrations, plus anonymized fixtures and reports. Rehearsal preserved 12 reviews and all other fixture rows, deduplicated canonical ratings and rebuilt the cache. Added the legacy notification index to remove drift. [Rehearsal report](../qa-results/phase10c-20260920/REPORT.md). |
| Phase 10D-1 local provider diagnostic | Historical task record reports HTTP 401 when the backend-loaded local test pair called the read-only Razorpay Orders API, and a placeholder webhook secret. Current source does not resolve provider credentials. |
| Phase 10D-2 deployed provider check | Historical task record reports publicly reachable Vercel/Render and a blocked hosted test because dedicated account, safe data, and provider/log evidence were unavailable. No later committed hosted E2E result was found. |
| Phase 11A rating experience | My Orders gained product-specific actions and a reminder scoped to the current page. Both order pages share a responsive rating dialog, immediate star feedback, serialized saving, rollback/retry, and optional text submission. The backend rating write and moderation paths are unchanged. |
| Phase 11B payment method display | Customer and admin details display recognized methods from trusted Razorpay webhook metadata already stored on Payment. A matching capture can fill in metadata after browser verification. No migration or provider lookup is required. Verified using local signed fixtures and Chromium. |

| Phase 12B Batch 1 | Local deterministic pagination, authorized dashboard metrics, and bounded category count queries. [Isolated acceptance and timings](PERFORMANCE_BATCH_1_EVIDENCE.md). No migration or deployment. |

| Phase 12B Batch 2 | Responsive loading stability and intent-driven catalog search locally verified. [Evidence and caveats](PERFORMANCE_BATCH_2_EVIDENCE.md). No migration or deployment. |
| Phase 12B Batch 3 | Parallel homepage data start, category list invalidation, and one fewer homepage shelf preload measured locally. Order Details retained zero CLS, with varying LCP and a documented auth/cart readiness dependency. [Batch 3 evidence](PERFORMANCE_BATCH_3_EVIDENCE.md). No migration or deployment. |

| Phase 12B Batch 4 | Bounded public HTTP and browser timings, hosting policy and cost assessment completed with partial attribution. [Batch 4 evidence](PERFORMANCE_BATCH_4_EVIDENCE.md). No infrastructure change or deployment. |

| Phase 12B Batch 5 | Combined local verification completed within measured scope; rating timeout traced to an unchanged stored rating; customer/admin payment display matrix repeated. Open cart timing and extended browser/field checks kept. [Batch 5 evidence](PERFORMANCE_BATCH_5_EVIDENCE.md) and [consolidated report](PERFORMANCE_CONSOLIDATED_REPORT.md). No deploy or migration. |

| Phase 13A | P-01 reproduced and locally corrected; signed fixture and browser coverage preserve terminal states, payment method and one stock/coupon write. [Phase 13A evidence](PHASE_13A_PAYMENT_FAILURE_PROTECTION.md). No deployment. |
| Phase 13B | P-02 reproduced in Chromium; matching-payment reconciliation, bounded recovery, scoped cart updates and concurrent transaction cases verified locally. [Phase 13B evidence](PHASE_13B_PAYMENT_RECONCILIATION.md). No deployment. |
| Phase 13C | Reproduced and locally corrected P-03, repaired process-local paid stock freshness, and verified the combined lifecycle. [Phase 13C evidence](PHASE_13C_FULFILLMENT_INTEGRITY.md) · [Consolidated report](PHASE_13_PAYMENT_INTEGRITY_CONSOLIDATED_REPORT.md). No deployment. |
| Phase 14A | Scoped local session/readiness and account/cart/coupon race correction with responsive Order Details timings, isolated Chromium and financial regression. Original hosted logout and durable guest recovery remain open. [Phase 14A evidence](PHASE_14A_AUTH_SESSION_CART_INTEGRITY.md). No deployment. |
| Phase 14B | Safe structured-data rendering, canonical server-side Shop ranges, stable paging, no stale Search fallback, and repeat local catalog/session/payment checks. Cross-instance stale window measured and remains bounded by local TTL. [Phase 14B evidence](PHASE_14B_CATALOG_INTEGRITY.md). No deployment. |
| Phase 14 completion verification | Consolidated the saved 14A/14B evidence and retained open projection, cache, hosted session/payment and release gates. [Phase 14 consolidated verification and handoff](PHASE_14_AUTH_AND_CONSISTENCY_CONSOLIDATED_REPORT.md). Documentation only; 15A awaits explicit approval. |

| Phase 15A | Scoped source/security assessment on `fffb711`, which the owner reported pushing to GitHub. Deployment not independently confirmed. Private evidence, prioritized follow-up and separate approval gate for 15B. No remediation or release action. |
| Phase 15B | Partially verified infrastructure assessment: local configuration, official provider guidance and bounded public metadata reviewed. Private evidence and owner checklist recorded; deployed revisions and settings not verified. No remediation or release action. |
| Phase 15C-0 | Verified fail-closed local database selection and isolated PostgreSQL bootstrap. Production rollout and main remediation batches not started. |
| Phase 15C Batch 1 | Targeted identity and authentication safeguards verified locally; privileged follow-up and hosted validation remain open. No release or later batch authorized. |
| Phase 15C Batch 2 | Priority dependency patches and clean installs verified locally. Additional compatibility and hosted verification remain open; no release or subsequent batch authorized. |
| Phase 15C Batch 3 | Payment recovery and representative checkout/fulfillment flows verified in isolation. Hosted and operational acceptance remain open. No release or subsequent batch authorized. |
| Phase 15C Batch 4 | Scoped API, media and review safeguards verified locally; the legacy regression fixture was restored in isolation. Hosted and dependency gates remain open. No release or subsequent batch authorized. |
| Phase 15C Batch 5 | Scoped browser, private-cache and data controls verified locally. Hosted acceptance and wider security readiness remain open. No subsequent phase or release authorized. |
| Security qualification step 1 | Node 24 and patched backend validation qualified locally in isolated scope. No schema, deployed runtime, or production changes. Further remediation and artifact promotion require separate approval. |

## Migration sequence

The chain has 18 SQL files. In order: init, auth phase 1, addresses, security/indexes, three verified-review entries (first two empty), product notify requests, variant merchandising, coupon display, fulfillment stage, launch architecture, launch backfill, out for delivery, account cart, merge idempotency, verified product ratings, and product notification lookup index. The two September files are additive to the pre-September history. The ratings migration deliberately replaces the unique order-item review index, retains legacy rows, and chooses one current rating using update time, creation time and ID.

## Continuing development

For behavior contracts use [project context](PROJECT_CONTEXT.md). For current validation, issues and deployment gates use [current baseline](CURRENT_BASELINE.md). Historical browser reports are evidence of those runs and should be rerun for release changes. The committed regressions are `tests/phase10b-state.test.ts` and `backend/tests/phase10b-regression.ts`.
