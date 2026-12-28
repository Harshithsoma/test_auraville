# Phase 12B Batch 2 evidence

**Scope:** 12B.3 loading stability, followed by 12B.4 search. Local acceptance verified for the measured core scenarios. Field performance, comprehensive accessibility testing, and the full payment-method browser matrix remain unverified. Batch 3 has not started.

## 12B.3 Loading stability

The current pre-change baseline used the saved Batch 1 build rather than assuming the Phase 12A numbers were still current. Observer attribution reproduced footer jumps as short auth, checkout and list placeholders gave way to full content. Admin Products also moved the editor form when the list replaced a short loading message; Admin Categories had the same secondary form movement. Home, category Shop, PDP and query results were already stable in the narrow baseline. There was no evidence to change image sizes, font loading, or homepage caching.

- The main document landmark now naturally reserves the first small viewport minus the existing header height. It can grow normally with content and does not clip. Reusable, static loading panels use representative content rows without animation or timers. Checkout uses the same fallback before component load and during auth hydration; account, addresses and order routes use local panels.
- Admin Products, Orders, Reviews and Categories keep authorized rows mounted during an in-place refresh, announce the refresh without resizing the list, and ignore late superseded page/filter responses. Initial loads use row placeholders. Admin protected children, customer orders/detail and saved addresses are keyed by active identity (and detail order ID), so retained state cannot cross a user change. No authorization rules changed.
- Existing checkout submission, current cart/coupon pricing match, stock, signed-in email and payment flow remain intact. No new requests were added for loading. Cart drawer logic and timeline transitions are unchanged. Auth SDK/checkout provider wait and deferred authentication/payment corrections were outside this change.

| Route | Phase 12A CLS | Current pre-change CLS | Post-loading CLS | LCP pre/post, ms |
|---|---:|---:|---:|---:|
| Guest checkout, 390 | 0.373 | 0.373 / 0.373 | 0 / 0 | 148, 36 / 120, 32 |
| Guest checkout, 1280 | 0.298 | 0.298 / 0.298 | 0 / 0 | 52, 48 / 56, 40 |
| My Orders, 390 | 0.475 | 0.475 / 0.475 | 0 / 0 | 76, 52 / 340, 36 |
| Order Details, 390 | 0.589 | 0.589 / 0.589 | 0 / 0 | 156, 276 / 152, 148 |
| Admin Products, 1280 | 0.742 | 0.742 / 0.731 | 0.00058 / 0.00041 | 168, 136 / 124, 112 |
| Account, 390 | - | 0.570 | 0 | 44 / 360 |
| Saved addresses, 390 | - | 0.570 | 0 | 72 / 120 |
| Auth, 390 | - | 0.133 | 0 | 120 / 116 |
| Cart, 390 | - | 0.085 | 0 | 324 / 320 |
| Dashboard, 1280 | - | 0.146 | 0.00021 | 172 / 124 |
| Admin Orders, 1280 | - | 0.257 | 0 | 52 / 132 |
| Admin Reviews, 1280 | - | 0.335 | 0 | 36 / 120 |
| Admin Categories, 1280 | - | 0.428 | 0.042 | 44 / 116 |
| Home / Shop category / PDP / search, 390 | - | 0 / 0.0008 / 0 / 0 | 0 / 0.0008 / 0 / 0 | 268/428/412/112 before; 200/404/392/96 after |

Method: local Chromium, cold browser cache per page, 390/1280x844, normal CPU/network, same observation window (2.65 s), maximum CLS session window excluding recent input. n=2 for each core comparison; n=1 for extended rows. These LCP candidates can be different elements (shell vs content); isolated regressions/outliers above are reported rather than discarded. No reliable field or meaningful-content LCP improvement is inferred. A final matched 23-navigation pass kept the core CLS results (Admin Products ~=0.0005; checkout/orders/detail zero). Median observed CDP script CPU for the mixed 23-page sample was 45.6 ms before, 42.2 ms after loading alone and 44.2 ms on the final build. Final Order Details LCP candidates were 368–384 ms versus 156–276 ms before, despite zero CLS; identify the final content candidate on a larger matched dataset before judging a loading regression. A final shorter smoke also covered ten protected or checkout routes at each of 375, 430, 768, 1280 and 1440 px. All 50 loads had zero document overflow and CLS <=0.1, with default service rate limits retained. Full repeated slow/error-path and assistive-technology profiling, tablet content clipping beyond document overflow checks and field CWV verification remain open.

## 12B.4 Search

- Removed the global 1.8 s preload and indefinite first-100 browser index. Opening search is explicit intent. Both responsive panels use 100 ms debounce, an abort signal on query/close/navigation/unmount, and query-associated state. Keyboard arrows focus suggestion links, native Enter works on a focused link or submits the search form, Escape returns focus to the trigger, and error states have retry. Suggestion links do not prefetch product detail.
- `GET /catalog/search` is public and credential-free. It validates an 80-character input, normalizes whitespace, accepts only suggestions/results modes, limits them to 7 compact records or 24 existing product cards, and applies both the unchanged global limiter and a route limit of 60 requests/minute. Parameter-bound SQL and literal wildcard escaping preserve matching without treating user text as a pattern. No data from inactive products or private customer context is returned. There is no new dependency, schema, index, catalog-search cache or service.
- Both views rank the same catalog before applying the cap: exact/prefix/substring name, then variant label, category, description, then tagline/slug; existing availability and merchandising tie criteria plus stable ID. Backend text collation can differ from the former browser locale order when otherwise tied. Full results reuse the normal card mapper, preserving canonical variant, current price, rating and inventory displays. Keeping 24 full-result slots matches the previous route's bound; no unbounded browser catalog download. Submitted results use server-provided initial data without an immediate duplicate browser results fetch.
- Freshness: no shared HTTP or client result cache. Every new search request reads current database data, subject to ordinary request/concurrency timing. An already-open snapshot is updated by typing a new query or reopening, not by background polling; no claim of push freshness. Checkout still verifies live stock/pricing. Existing non-search list cache and its known post-payment stock lag remain unchanged.
- Guarded isolated tests verified an active product beyond the old first 100, category/variant matching, caps/invalid/long inputs, empty and literal wildcard queries, and observing a product rename, category rename and product deactivation on the next request. Browser across all five widths verified focus, arrows, Escape, clearing, empty state, an older delayed response failing to overwrite a newer query, retry after a synthetic network error, link navigation and Enter results. The tested search excludes external dependencies or private catalog data.

| Operation | Before | After |
|---|---:|---:|
| Idle search request per unrelated checkout visit | 1, 81,887 decoded bytes, n=2 | 0 / 0 B, n=5, one per width |
| Exact suggestion beyond the old cap | Missing | Found; 174 B for the single returned item |
| Explicit open, default suggestions | Old cached or full-index request | 7 records; 1,891 B on the fixture |
| Warm visible exact suggestion, n=15 | Not comparable for the missing product | 124 / 137 / 200 ms min/median/max |
| Debounce / request+response / response-to-visible, same n | - | 101/102/104 ms; 21/30/72 ms; 2/4/27 ms min/median/max |
| Matched search API, exact / category / variant, n=5 each | Old idle list path not equivalent | 11.31 / 11.90 / 15.55 ms median including HTTP/JSON; 3 Prisma query events per match |
| No match search API | - | 1 Prisma query event; 11 B |
| First default API call | - | 332.15 ms first call; 5.91–8.74 ms next four |

Idle transfer dropped by 81,887 B (100%) in this fixture. Network timing includes server work; loopback API elapsed is separately reported, not a production execution-time estimate. SQL ranking can scan eligible rows for broad or no-match text; response caps and rate limits bound output/request volume, not worst-case DB cost. Larger catalog and representative production/cross-region comparisons are deferred. Neither these timings nor the CLS samples explain the full persistent slowness reported on Indian Wi-Fi.

## Regressions, change inventory and rollback

- Environment: Node 20.11.1, Next production build, loopback Express and PostgreSQL 16.15 on a clone of Batch 1's 1,206-product fixture. SQL/API mutation tests verified a dedicated local target. Synthetic provider stub only, no remote provider calls.
- Final frontend lint/typecheck/build, backend typecheck/build, Prisma schema validation and diff checks passed. Existing Next parent-lockfile warning remains. Ten state tests passed, including payment labels, rating serialization, cart freshness and auth retry. Existing Phase 10B guarded integration passed on the clean disposable legacy fixture using its temporary target-specific copy. No migration was run. Batch 1 pagination, dashboard aggregate and category query tests passed again. Added `backend/tests/phase12b2-search.ts`, guarded by RUN_PHASE12B2_DB_TESTS and the exact loopback DB name.
- Chromium verified admin page navigation/categories and customer order history/detail and rating, guest add-to-cart, authenticated cart/coupon pricing parity, fixed checkout email, customer UPI detail, and an admin order payment-method line checked against the detail response. Guest/account checkout using a local payment stub passed order creation/verification and authenticated server-selected email. Account switch guards were reviewed and covered by applicable state/API/ownership checks, not a complete multi-tab browser matrix. Guest merge revalidation was covered by the existing state suite; no separate full merge-through-checkout browser run. Earlier aggregate harness runs hit the normal loopback rate limit; separate fresh local processes allowed completion without weakening it.
- Changed shell/account/admin/checkout/customer order components and added `components/ui/loading-panel.tsx`; search changed Header Search, results route/client, API client, product route/controller/service/validation, and added a search rate limit. Removed obsolete `lib/search-index-cache.ts` and its admin invalidations. Batch 1 and earlier payment/rating work were preserved.
- Rollback: loading changes can be rolled back independently of search. To roll back search, restore the previous frontend client/route and cache utility before removing the additive endpoint; do not remove Batch 1 fixes. No schema/data migration or deployment is required by the change itself. Any future deployment needs approval and should make the additive API available before the frontend switch.
- Production data, dependencies, schema, migrations, hosting configuration and deployments were unchanged. No commit, push or live payment. P-01 through P-03 and all previous readiness gates remain open. Hosted attribution and full field verification are pending. Next recommended batch is Batch 3 (12B.6/12B.7), awaiting explicit approval.
