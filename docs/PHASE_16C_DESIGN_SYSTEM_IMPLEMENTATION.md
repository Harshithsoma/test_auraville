# Auraville Greenhouse design system

Phase 16C implements the shared foundation only. Greenhouse was approved directionally; the Phase 16B prototype is not an implementation target. See the [assessment](PHASE_16A_UI_UX_BENCHMARK_AND_ASSESSMENT.md), [proposal](PHASE_16B_BRAND_AND_DESIGN_SYSTEM_PROPOSAL.md), and [roadmap](DEVELOPMENT_ROADMAP.md).

## Permanent visual quality standard

Art-direct Auraville as a premium Indian food brand: prioritize Palmyra sprouts, authentic approved photographs, correct pack associations, concise customer language and intentional typography, alignment and spacing. Never pass synthetic images off as product photography or invent claims. Avoid cloned competitor treatments, generic marketing copy, repetitive sections, oversized headlines, excess pills, decoration, gradients, and shadows. Visually distinguish editorial storefront, task-first transactional pages, and compact professional admin; share the language, not the density. Treat these as visual acceptance requirements in 16D–16G, not as justification for another prototype or a global rewrite.

## Foundation

| Purpose | Value and usage |
| --- | --- |
| Forest / hover | #174931 / #256044. White label; use a clear primary action for the decision, not for every navigation item. |
| Canvas / surface / sage | #F7F5EB / #FFFDF7 / #E8EFE2. Borders before shadows; reserve strong elevation for overlays. |
| Harvest / text / muted | #E8BD6D / #193325 / #495B50. Harvest is an accent; use dark text, not white. |
| Borders and focus | Decorative #CBD2C5; interactive outline #66786A; focus #185C85 with 3 px outline and light separation. |
| States | Success #174931 on sage; warning #48330A on #F4E5BB; error #8D3028 on #F7E8E4; disabled #495B50 on sage. Pair with text or a meaningful icon; never color alone. |
| Type | System UI sans for dense data, forms, and the default headings; Georgia for the wordmark and opt-in editorial heading. Georgia contributes a food-editorial tone without a webfont request; system UI is preferable to Verdana for density, familiar controls and local glyph fallback. Prices and quantities opt into tabular figures; admin numeric cells can use the same utility. Brand weight and regional-script legibility remain visual checks, not assumed from the font stack. |
| Layout | Keep existing Tailwind breakpoints and 1180 px page cap with 16 px side gutters; use the existing 4/8 px spacing rhythm. Controls 8 px radius; shared panels 12 px. Keep important controls at least 44 px where the shared primitive provides sizing. |
| Motion | No press scaling on shared buttons. Color transitions only where motion is allowed; reduced motion disables smooth scrolling and the existing marquee. |

## Inventory and compatibility

- `app/globals.css`: Greenhouse tokens retain existing variable names for consumers; separate decorative and control borders, shared surface, numeric and focus styles. No font packages or requests.
- `components/ui/button.tsx`: primary, secondary, ghost, destructive and utility visuals; keep variants, Link/button selection, and native semantics. Disabled styling is explicit rather than opacity-based.
- `components/ui/input.tsx`: supports existing Input, Select and Textarea contracts, native labeling, visible focus, native disabled states and styling for caller-supplied `aria-invalid`. Error text and association remain caller responsibilities.
- `components/ui/loading-panel.tsx`: reuses the shared surface; retains status text and aria-hidden static skeletons. Keep existing contextual empty/error messages; no duplicate alert component. Use live status for updates and alert only for actionable urgent errors. Do not replace valid data with a skeleton during refresh.
- `components/ui/price.tsx`, `quantity-stepper.tsx` and `section-header.tsx`: numeric alignment, baseline hierarchy and contrast; no price math, rounding, quantity rules or existing text changes. Keep rating-star semantics unchanged. Apply numeric alignment to appropriate admin data columns in 16F, not all tables globally.
- `components/orders/product-rating-dialog.tsx`: adjusts surface and sticky-header scroll inset; retains the native dialog, escape handling and focus restoration. No new wrapper; focus trap/return and 200% zoom still require a populated dialog retest.
- `components/layout/cart-status.tsx`: responsive badge inset only, to prevent system-font-induced overflow at 320 CSS px. No navigation or privilege change.

## Validation and limits

Offline Linux ARM64 using existing Node 24.24.0 dependencies: frontend lint (two pre-existing carousel warnings, no errors), standard Turbopack build and frontend typecheck. No database/provider or unrelated security/financial suite. Chromium sampled local saved baseline and candidate shells with external requests blocked; see results below. No font downloads introduced by this change. No hosted performance, assistive-technology, real-device or WCAG conformance claim.

Calculated contrast from the rendered pair values: ink/parchment **12.46:1**; white/primary **10.33:1**; white/hover **7.41:1**; muted/surface **7.13:1**; disabled text/sage **6.17:1**; destructive **6.81:1**; success **8.79:1**; warning **9.57:1**; focus/surface **7.10:1**; control border/surface **4.63:1** and control border/canvas **4.31:1**. Not a census of all legacy hard-coded colors, images or states.

## Rollout from this foundation

- **16D:** refine storefront navigation without outlining every link; verify authentic product/pack assets, scannable price hierarchy and card alignment. Keep sold out and coming soon distinct; test content parity, search and structured data.
- **16E:** fix populated cart reflow with long names at 320 px; retain last confirmed quote only when safely scoped, label updating and retry, and keep payment copy customer-facing. Preserve pricing, inventory, cart sync, coupon, auth, reconciliation and rating semantics.
- **16F:** compact professional admin rhythm, aligned numeric cells, filters and action feedback; keep permissions, audit behavior and pagination. Never add public admin navigation or prototype controls.
- **16G:** physical devices, 200% text and 320 px reflow, keyboard and screen-reader journeys, visible/unobscured focus, destructive/disabled/loading/error states and contrast over real media. Measure layout shift and slow-network feedback before rollout acceptance.

D10-02, D11-01, D12-05 and D14-02 remain open, as do all 44 deferred items and 18 canonical findings. No release gate changed; owner review is required before 16D.

### Representative visual evidence

[Before: Shop at 320 px](<../../../Documents/New project/Auraville Phase 16C/before-products-320.png>) · [After: Shop at 320 px](<../../../Documents/New project/Auraville Phase 16C/after-products-320.png>) · [After: Shop at 1440 px](<../../../Documents/New project/Auraville Phase 16C/after-products-1440.png>) · [After: Auth shell at 768 px](<../../../Documents/New project/Auraville Phase 16C/after-auth-768.png>).

Final candidate: no document overflow on Shop at 320 and 1440, Auth and Admin at 768, or Checkout at 1440. These were fallback/unauthenticated shells with a closed loopback API, not populated purchase or privileged sessions. Shop Category and Sort retained labels and consecutive keyboard navigation; the focused Sort used the blue outline, and the Category control and Apply button met the 44 px height check. Reduced-motion browsing used auto scrolling. Initial candidate overflow (326 px at 320) was corrected through the CartStatus inset; this does not fix the later-phase populated Cart layout. Disabled/destructive contrast was checked from tokens; those states and live dialog focus behavior were not exercised on populated routes.
