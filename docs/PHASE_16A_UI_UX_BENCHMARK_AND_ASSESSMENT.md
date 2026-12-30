# Phase 16A: UI/UX benchmark and assessment

**December 30, 2026 UTC. Discovery only, partial browser coverage. Production remains blocked.**
Local main HEAD: fffb7116c43b987315311fbccf6a3dd68eefff30, with existing uncommitted work. Browser evidence uses the saved Phase 15E Next 16.5.2 build, not proof of freshly compiled worktree parity or deployed behavior.

## Industry comparison

Public-page evidence sampled on the assessment date. This is not an audit of competitor checkout, touch performance, accessibility compliance or failure-state behavior.

| Benchmark | Observed | Transfer to Auraville |
| --- | --- | --- |
| [The Whole Truth Foods](https://thewholetruthfoods.com/products/double-cocoa) | Pack selector shows total and per-bar pricing, with delivery and policies near buying controls; ingredient proportions and nutrition/product details have distinct sections. | Make pack differences explicit; source every ingredient, quantity and product declaration before publishing. |
| [Yoga Bar](https://www.yogabars.in/collections/bars), [example PDP](https://www.yogabars.in/products/20g-choco-peanut-butter-protein-bar-pack-of-5) | Dedicated bar collection; product name communicates flavor and protein positioning, with pack count and weight near the buying decision. | Put product type, flavor, count and verified weight in predictable places, rather than relying on pack imagery. |
| [Slurrp Farm](https://slurrpfarm.com/products/trial-pack-protein-rich-millet-dosa-mix-spinach) | Trial format, millet, flavor and weight are legible in the product presentation. | Pair unfamiliar ingredients with a concrete food format and occasion; distinguish trial packs from regular sizes only when catalog data supports it. |
| [Apple India](https://www.apple.com/in/shop/buy-iphone) | Model imagery and starting price orient browsing; a separate comparison path supports choices without overloading the main listing. | Separate browsing from dense PDP details. Give one action priority; compare only consequential pack differences. |
| [Amazon India](https://www.aboutamazon.in/what-we-do/amazon-india) | Company material describes selection and delivery convenience. Storefront unavailable to the research tool; cards, options and checkout not verified. | Treat delivery clarity as a benchmark question, not verified competitor UI evidence. Do not adopt marketplace density. |

[Baymard product lists and filtering](https://baymard.com/research/ecommerce-product-lists) informs visible filter state, scannable cards and consistent results. [Baymard guest checkout](https://baymard.com/research-articles/make-guest-checkout-prominent) informs guest choice and avoiding registration friction, without altering account or order ownership. For accessibility, use [WCAG 2.2](https://www.w3.org/TR/WCAG22/) AA, including reflow, focus visibility/not obscured, minimum targets, contrast, input errors, status messages and accessible authentication. No competitor layouts or assets copied.

## Auraville journey evidence

Chromium at 390, 768 and 1440 CSS px: 27 route loads across home, Shop, Search, Cart, Checkout, Auth, Saved Addresses, My Orders and Admin. No document-level overflow in sampled states. The API target was closed loopback, and browser requests outside the frontend origin were blocked. HTTP 200 is page-shell evidence only. A captured loading state is not proof of a persistent hang.

| Journey | Browser-observed or source-reviewed |
| --- | --- |
| Home/navigation | **Browser:** headline establishes Palmyra sprouts; reviews and brand education follow. **Source:** mobile and desktop navigation differ; test discovery and menu focus return separately. |
| Shop/search | **Browser:** Shop presents an explicit unavailable state, Search shell renders. **Source:** category/sort and price inputs occupy the left column on desktop, become an above-results block at narrower widths; result updates use a busy/live region. Shorten the route to actual products on small screens and make applied criteria/retry legible. No stock/filter-result behavior verified here. |
| Cards/PDP/availability | **Source only:** shared cards and variant-aware PDP; distinguish stocked, sold out and coming soon with text, not just color. Assess real image crop, variant name wrapping, accessible selection, pricing and primary CTA against mixed stock fixtures. |
| Cart/coupons/checkout | **Browser:** cart showed initial loading and checkout heading rendered. **Source:** preserve last valid quote and cart rows while refreshing; clearly separate pending, coupon rejection and authoritative totals. Check that guest choice and account email constraints are understandable. No real order, coupon or payment attempted. |
| Login/signup/account/addresses | **Browser:** routes reached; authenticated controls were not verified. **Source:** verify sign-in versus enrollment modes, OTP recovery, focus on error, editable versus fixed fields and address add/edit/cancel. |
| My Orders/details/reviews | **Browser:** list shell sampled. **Source:** retain compact list and dedicated order detail, fulfillment/payment distinctions, receipt and optional written-review UX. Verify collapsed sections, focus/announcements, rating without text, and slow-save feedback using owned synthetic orders. |
| Admin | **Browser:** route shell only. **Source:** order and product tables have desktop treatments, and review/coupon layouts use wider breakpoints. Verify keyboard and tablet task parity, long fields, form errors near controls, save confirmation and authorization denial. No privileged mutation attempted. |

### Annotated visual evidence

These captions identify the regions to review; screenshots are unaltered local captures, retained outside Git. They do not show real account data.

- [Mobile home](/private/tmp/auraville-16a.LEBY2I/home-390.png): first viewport, headline/hero hierarchy; check whether the first shopping action competes with supporting content.
- [Tablet Shop](/private/tmp/auraville-16a.LEBY2I/products-768.png) and [desktop Shop](/private/tmp/auraville-16a.LEBY2I/products-1440.png): compare the filter placement and visibility of the unavailable result message; the empty listing is intentionally offline, not an inventory finding.
- [Mobile cart](/private/tmp/auraville-16a.LEBY2I/cart-390.png): captured startup state; a later slow-network run must measure when feedback changes and confirm preserved rows for a populated cart.
- [Desktop auth](/private/tmp/auraville-16a.LEBY2I/auth-1440.png): shell capture only, not evidence of login success or a flash regression. [Raw widths and observations](/private/tmp/auraville-16a.LEBY2I/results.jsonl).

### Responsive and accessibility acceptance

Repeat at 320 CSS px and 200% text sizing; verify on physical mobile, keyboard-only and screen-reader journeys. Test focus past the sticky header, menu/drawer focus return, contrast and touch targets, named variant controls, live quote/filter changes, form error summaries and table/card parity. Avoid relying on horizontal scrolling except where a genuine two-dimensional table needs it; keep row identity and actions reachable. This pass measured reflow at three widths only; no WCAG conformance verdict.

## Positioning and Phase 17 content inputs

Keep Palmyra sprouts as the primary distinction and explain the ingredient and eating occasion in plain language. Clarify which products contain millet rather than implying a range-wide recipe. Prefer editorial clarity and accurate pack imagery over badge density. Build a per-SKU evidence checklist for approved ingredient order, allergens, nutrition panel, net weight/count, storage/shelf life, manufacturer declarations, and shipping/returns terms. Missing verification is a Phase 17 approval task, not permission to invent claims, certifications, reviews or health benefits. Leave pricing, shipping, tax and discounts unchanged.

## Ranked backlog

| Priority / owner | User, business and accessibility impact | Direction and proof |
| --- | --- | --- |
| High hypothesis / 16C, 16G | Above-results filters may slow small-screen discovery; failed browsing can end a purchase. | Compare compact filter entry plus visible active criteria and useful retry with baseline. Test category, price bounds, stable pagination, URL restoration and keyboard focus under slow/error states. |
| High hypothesis / 16D, Phase 17 | Ambiguous pack/stock/content erodes trust and may cause purchase errors. | Show package unit and canonical price clearly, and make unavailable states explicit. Verify card/PDP/related parity, selection and structured data with approved SKU evidence. |
| High continuity / 16E, 16G | Payment/cart confusion and focus loss can block checkout. | Prototype stable perceived feedback and clear guest path. Test persisted quote, coupon rejection, owned result and session changes with synthetic fixtures; no finance-rule changes. |
| Medium / 16F, 16G | Dense admin forms and differing responsive patterns may hide tasks or errors. | Validate review/order/product tasks across breakpoints with long content, keyboard and read-only synthetic records; ensure destructive actions remain guarded. |
| Medium / 16D, 16G | Ratings, shipping state and accordion feedback may be hard to interpret or navigate. | Measure order-detail and rating completion with slow/retry conditions, without changing eligibility or payment state. |
| Preference / 16B | Typography, palette and image rhythm can improve perceived quality; not a defect by themselves. | Prototype a food-first, restrained presentation and compare task comprehension with existing brand direction. Preserve contrast, performance and mobile density. |

## Preservation and owner decisions

Keep server pricing/stock, payment and fulfillment, identity isolation, guest cart merge, canonical ratings, stable pagination, Phase 12 performance, responsive behavior and SEO/JSON-LD semantics as acceptance constraints. D10-02 (candidate accessibility/physical-device matrix), D11-01 (ratings on devices and slow networks), D12-05 (slow cart and order feedback) and D14-02 (cross-device guest recovery policy) remain open, as do all 44 deferred rows and 18 canonical findings.

Before 16B: approve a focused set of prototype journeys, brand/imagery direction, per-SKU content owner, and a marker-verified synthetic fixture scope for populated PDP/cart, guest/authenticated checkout, owned orders/ratings and admin tasks. Broader live benchmarking, authenticated browser coverage and dated visual evidence of populated states remain outstanding. No new dependencies, app edits, remote DB, live provider, deployment or security suite rerun. Do not start 16B without separate approval.

## Targeted completion: populated local journeys

This section adds populated evidence to the earlier fallback review. Relevant storefront and backend source, public assets, lockfiles and the Prisma tree matched the qualified Phase 15E snapshot. Reused the compiled API; rebuilt the frontend because its API origin is embedded at build time. The pinned Linux runtime used a fresh PostgreSQL database with marker-verified role/name and synthetic seeded records. Browser traffic was restricted to the two loopback origins; the internal lab had no provider routing, and no payment submission, email or upload was attempted. The first login automation pass was ambiguous; evidence below is from the corrected form-scoped login runs.

| Journey | Populated browser findings |
| --- | --- |
| Shop, filters and search | Three products at 320, 768 and 1440 CSS px. Snack Bars, maximum 220 and price sort reduced the desktop list to one matching fixture; Palmyra search found it. The mobile menu is the first Tab target and has a descriptive accessible name. Applied-filter restoration and full keyboard traversal were not exercised. |
| Product choice | Stocked, active-zero-stock and inactive sample states rendered. Pack of 3 to Pack of 6 updated the PDP price from INR 199 to 349 without page reflow beyond the viewport. Preserve the named pack selector, explicit availability and common card/PDP semantics; use a content audit for real images and pack facts. |
| Cart and checkout | Add-to-cart carried the selected pack. Mobile coupon repricing produced INR 349 minus 10 plus 99 delivery = INR 438; no totals were computed by the audit. An 800 ms quote delay captured an interim zero display and later data; a desktop snapshot briefly showed the applied label before the discounted total converged. Immediate guest checkout showed a pricing-unavailable message, then the quote rendered later. These observations identify feedback to refine, not a persistent API failure or timing benchmark. Guest email was editable; synthetic signed-in checkout displayed a fixed account email and saved-address choice. No order submission. |
| Account, orders and ratings | Password login succeeded; account links and the synthetic saved address rendered. At 320 CSS px, My Orders showed the owned delivered order, and its detail showed tracking, item and rating entry without document overflow. Enter opened the rating dialog, focus moved to Close, and all five stars had accessible names. Rating persistence, focus return and optional written-review completion were not tested. Signup, address saves, password changes and recovery were not exercised. |
| Administrator | Signed-in dashboard and product/inventory table rendered at 1440; inventory exposed stock and storefront columns. The 320 px Orders list displayed the synthetic order as delivered and paid, consistent with the customer view, without page overflow. No administrative write, upload or complete form/error traversal. |

### Confirmed defects and refinement decisions

1. **High, 16E/16G: cart reflow.** The populated cart measured 337 CSS px of scroll width on a 320 px viewport, before and after applying the coupon. Shop, PDP, customer order detail and admin order list fit at that width in the sampled states. Refine cart layout locally; verify with long pack names, coupons, 320 CSS px and zoom. Do not infer the offending element without inspection.
2. **Medium, 16C and 16E: misleading static copy.** Shop claims the rest of the shelf is coming soon while an active zero-stock fixture is out of stock. Cart exposes internal payment implementation wording. Replace static launch/implementation copy with verified current-state messaging; retain authoritative commercial and payment behavior.
3. **High prototype candidate, 16E: quote continuity.** Compare an explicit updating state with the temporary zero/error/old-total combination in the walkthrough. Require updated coupon status and authoritative total to be understandable together. The relayed fixture environment is not a latency baseline; repeat bounded customer order loading and quote behavior under representative network conditions.

**Retain:** Palmyra-first language, existing green-led identity, shared cards, named variant controls, compact order list and separate details, account entry points, saved-address flow, and denser desktop admin tables. **Refine:** small-screen Shop filter prominence, availability copy, cart reflow/feedback and consistent admin reading order. **Prototype selectively:** Shop-to-PDP mobile discovery first, cart-to-checkout continuity second, and order/rating plus admin table-to-card continuity third. No evidence justifies replacing the frontend.

Representative captures: [320 px populated Shop](/tmp/auraville-16a-populated.yLwI0i/shop-320.png), [desktop PDP](/tmp/auraville-16a-populated.yLwI0i/pdp-1440.png), [320 px cart](/tmp/auraville-16a-populated.yLwI0i/cart-320.png), [owned order detail](/tmp/auraville-16a-populated.yLwI0i/owned-detail.png), [desktop admin inventory](/tmp/auraville-16a-populated.yLwI0i/admin-products.png).

**Still required:** physical devices, 200% text and zoom, screen reader and focus-trap/return validation, contrast and target sizing, full authentication and form-error coverage, persistent rating/optional-review feedback, representative order delay/error behavior, and complete positive and negative quote lifecycles. Owner should confirm the prototype priorities, approved SKU content and device/accessibility acceptance matrix before implementation. D10-02, D11-01, D12-05 and D14-02 remain open; all 44 deferred rows and 18 canonical findings are preserved. No application source, business rules or dependency changes; Phase 16B not started.
