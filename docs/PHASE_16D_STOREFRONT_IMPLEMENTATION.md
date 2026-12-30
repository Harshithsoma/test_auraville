# Phase 16D: Greenhouse storefront implementation

**Implemented and locally qualified; owner visual review remains open.** Builds on the [16A assessment](PHASE_16A_UI_UX_BENCHMARK_AND_ASSESSMENT.md) and [16C design system](PHASE_16C_DESIGN_SYSTEM_IMPLEMENTATION.md). Not a release decision.

## Changes and scope

- Home gains a visible editorial Palmyra introduction and direct Shop link. Featured products, brand story, education, reviews and trust use the Greenhouse editorial hierarchy. Existing merchandising, CMS presentation, review behavior and content remain. Header and footer use the warm surface without replacing navigation or adding administrator links; desktop Shop restores focus on Escape.
- Shop replaces launch-specific wording with neutral copy. A native keyboard-operable filter disclosure sits above mobile results, with URL-derived applied criteria and a conditional Clear filters action in the results area. Search distinguishes unavailable results from zero matches. Server query, cache and pagination logic are unchanged.
- The shared ProductCard remains the only card changed. Stable 5:4 media boxes, wrapping titles/pack names, price emphasis, and bottom-aligned purchase controls replace tighter labels and excess motion. Disabled purchase actions distinguish Sold out from Coming soon; merchandising badges are retained for purchasable selections. Existing rating, stock, price and cart logic are preserved.
- PDP retains the gallery, selected variant, verified-source sections, reviews and related products. Editorial title, quieter purchase surfaces and stacking at 320 px improve hierarchy and quantity/CTA fit. Existing asset associations are unchanged; illustrations in the inherited artwork and synthetic fixture screenshots are not approved product photography. Final per-pack photographs, crop approval, ingredients/allergen/nutrition declarations and any shelf-life claims require owner/Phase 17 evidence.
- No backend, pricing, coupon, auth, rating, payment, migration or cache changes. Metadata and JSON-LD builders were not changed. Checkout, the populated cart reflow issue, and admin redesign are outside this phase.

## Evidence

Tested a Linux build against an internal, marker-verified disposable PostgreSQL fixture with 18 products, two categories and mixed availability. Browser traffic was restricted to loopback. No live provider calls. Offline lint passed with the two existing carousel warnings; standard Turbopack build and typecheck passed. Four targeted Phase 14B tests passed for URL bounds, availability/schema, JSON-LD escaping and FAQ parity. `git diff --check` passed.

- Shop and configured PDP fit at 320, 390, 768 and 1440 CSS px. Restoring the existing mobile wordmark size resolved the 9 px header overflow found during candidate testing. The 320 px disclosure opened on Enter and advanced to the Category control on Tab. Mobile search returned the fixture and Escape restored focus. The extended pack selected the INR 349 price; the 390 px add-to-cart path retained the selected pack.
- Combined category, maximum price and sorting returned one correct fixture; clearing and browser Back restored the applied criteria. Empty, invalid-price, sold-out and coming-soon states rendered. The homepage CTA reached populated Shop. Sampled product and stock semantics and metadata are supported by the targeted regression suite, not a full production catalog projection comparison.
- **Initial browser observation (superseded by the qualification below):** Load more showed its recoverable error in the synthetic browser lab. The same API returned six rows for page two of 18. The client-side cause was not established and pre-change comparison was not completed; the browser append/deduplication flow is not signed off. Repeat with a direct clean fixture transport before accepting this gate. Pending/loading feedback was source-reviewed, not separately validated under controlled delay.
- One short mobile homepage observation recorded a layout-shift sum of 0. This is not field CLS, a latency comparison or a performance budget pass. No added fonts, packages or assets. Physical devices, screen reader, zoom, gallery/carousel traversal, panel announcements, keyboard coverage beyond the sampled tasks, and broader loading/error/performance evidence return in 16G/19C.

## Durable visuals

[320 px Shop before](<../../../Documents/New project/Auraville Phase 16D/before-shop-320.png>) and [after](<../../../Documents/New project/Auraville Phase 16D/shop-320.png>); [desktop home](<../../../Documents/New project/Auraville Phase 16D/home-1440.png>); [390 px extended-pack PDP](<../../../Documents/New project/Auraville Phase 16D/pdp-390.png>). The before capture is Phase 16A with fewer fixtures, not a controlled performance comparison.

D10-02 and D14-03 remain open; no deferred items or canonical findings closed. Production remains blocked. Stop for owner review before 16E.

## Targeted pagination qualification

**Cause: the previous local browser artifact lacked its build-time public API origin.** The old browser bundle read `process.env.NEXT_PUBLIC_API_BASE_URL` at runtime and had no embedded fixture origin; its client request path throws before sending a request if that value is absent. The earlier browser recorded the generic Load more error with no page-two API request, while server rendering and a direct API call worked using the runtime environment. A clean build with the fixture origin embedded, followed by direct loopback connections (no Docker exec HTTP relay), restored the browser request and append on the unchanged source. The pre-16D append handler and current handler match. The exact reason the previous artifact omitted the origin was not established. No application defect was demonstrated and no production code correction was made.

- **390 CSS px:** Browser sent page 2 with limit 12 and newest sort. HTTP 200 returned six rows and page-two metadata; all 18 records were unique after append, the first 12 retained their order, and the button disappeared.
- **1440 CSS px:** Combined category, INR 400–500 price bounds, search and ascending price sort survived the browser request. The 15 visible rows matched the ordered API pages exactly. A synthetic 503 preserved the initial 12 rows and showed retry feedback; retry returned HTTP 200 and three rows. While the retry was held, existing rows remained visible and the Loading button was disabled.
- **Stale response:** With filtered page two held, clearing filters loaded the unfiltered first page. Releasing the old response did not append or alter the current 12 rows.
- Clean fixture build, frontend typecheck, four affected catalog/JSON-LD checks and staged/unstaged diff checks passed. The synthetic 503 and response hold were test-only; they did not alter the API. No hosted parity or application-wide performance claim.

Local pagination acceptance is verified. Owner visual review, physical-device/accessibility checks, concurrently changing production data, hosted validation and all existing deferred items and security findings remain outside this qualification. Phase 16E was not started.
