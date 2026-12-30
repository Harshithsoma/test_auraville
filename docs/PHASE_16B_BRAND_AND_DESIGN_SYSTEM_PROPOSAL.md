# Phase 16B: Auraville brand and design system proposal

**Review draft. Nothing here is a production design change.** Based on the [Phase 16A benchmark and assessment](PHASE_16A_UI_UX_BENCHMARK_AND_ASSESSMENT.md), [engineering standards](ENGINEERING_STANDARDS.md) and [production readiness gates](PRODUCTION_READINESS.md).

## Owner review

[Open the standalone prototype](<../../../Documents/New project/Auraville Phase 16B/index.html>). Use the direction selector to compare the same sample journeys. The files are stored outside the repository in the durable local workspace. Open the HTML with its companion CSS, JavaScript and existing illustrative SVGs in the same directory. There is no API, data persistence, new dependency, or transaction. Prices, addresses, order IDs and states are illustrative. The marks and pack illustrations are review placeholders, not approved packaging.

| Direction | Visual character | Tradeoff |
| --- | --- | --- |
| **Greenhouse (recommended)** | Deep forest lead, pale sage supports, parchment backgrounds, muted harvest accent. Rounded but restrained cards and a large color-blocked Palmyra introduction. | Preserves recognition and transitions well from pantry browsing to dense operational views. Must keep green brand color distinct from semantic success. |
| **Pantry Press** | Oxide-red lead, parchment, olive secondary, grain-yellow accent. Squarer shapes, warmer print-like hierarchy, lighter editorial hero with rules and upright imagery. | More visibly differentiated from today's storefront; red brand and red error cues require stronger semantic separation and more deliberate rollout. Keep as a comparison, not a parallel theme to ship. |

Recommend Greenhouse because it evolves the green-led identity without burying the product. Its warmer neutrals and sharper type hierarchy can communicate care and quality without unsupported wellness claims. Keep the Palmyra sprout, product format, pack choice and written availability more prominent than badges or decorative accents.

### Selected visuals

- [Greenhouse desktop home](<../../../Documents/New project/Auraville Phase 16B/evidence/green-home-desktop.png>) and [Pantry Press desktop home](<../../../Documents/New project/Auraville Phase 16B/evidence/pantry-home-desktop.png>): comparable brand treatments.
- [Mobile Shop](<../../../Documents/New project/Auraville Phase 16B/evidence/green-shop-mobile.png>) and [desktop product details](<../../../Documents/New project/Auraville Phase 16B/evidence/green-pdp-desktop.png>): discovery and pack hierarchy.
- [320 px cart refresh](<../../../Documents/New project/Auraville Phase 16B/evidence/green-cart-refresh-320.png>) and [desktop checkout](<../../../Documents/New project/Auraville Phase 16B/evidence/green-checkout-desktop.png>): visible quote state and fixed identity preview.
- [Mobile rating dialog](<../../../Documents/New project/Auraville Phase 16B/evidence/green-rating-mobile.png>) and [desktop admin inventory](<../../../Documents/New project/Auraville Phase 16B/evidence/green-admin-desktop.png>): shared component language without imposing storefront imagery on admin.

## Proposed tokens and conventions

| Role | Greenhouse | Pantry Press |
| --- | --- | --- |
| Primary / on-primary | Forest `#174931` / `#fffdf7` | Oxide `#813627` / `#fffaf1` |
| Paper / surface | Parchment `#f7f5eb` / `#fffdf7` | Warm paper `#f8ede0` / `#fff9ee` |
| Secondary / accent | Sage `#e8efe2` / harvest `#e8bd6d` | Olive `#e9e8cf` / straw `#edd16b` |
| Body / secondary text | `#193325` / `#495b50` | `#38251e` / `#604b40` |
| Borders / radius | `#a5b6a6` / 14 px panel | `#b99d8d` / 3 px panel |
| Focus / error | `#185c85` / `#8d3028` | `#174d77` / `#8d3028` |

- **Semantic:** success dark forest on sage; warning dark ochre `#48330a` on `#f1dfaf`; failure uses a clear textual heading and action. Always pair color with a readable status. Disabled controls retain a recognizable label; show the reason nearby. Treat light borders as decoration, not the only indicator of an input boundary: verify or darken at implementation.
- **Type:** native Georgia or Palatino headings and Verdana body in the prototype; no font requests. Target body 15–16 px and 1.5 line height, metadata 12–14 px, 23–33 px headings, 32–72 px display. Use tabular figures for totals and stock. Final Gujarati/Tamil/other localized coverage, fallback metrics and any type licensing await approval.
- **Grid:** 4/8-based spacing, 12–30 px gutters, 1260 px content cap. One column for narrow phones; two-up product grid where legible; three-up desktop catalog; two-column desktop purchase layout. Keep pricing aligned and product text free to wrap. Stack administrative rows as labeled cards when the table cannot fit.
- **Controls:** one filled primary action per decision cluster, outlined secondary actions and labeled native inputs. Target 44 px hit area; use a 3 px visible focus outline with offset, never obscured by sticky UI. Use text labels alongside familiar line icons where helpful; do not introduce an icon library. Prefer borders and background separation to shadows; reserve elevation for overlays.
- **Imagery:** consistent aspect ratios, recognizably different pack photography, neutral backgrounds and deliberate crop. Decorative art gets empty alt text when the adjacent name supplies its meaning. Real photography, correct pack/variant association, approved ingredient disclosures and accurate nutrition are required before rollout.
- **States and motion:** use dimension-preserving placeholders on initial load and live text for refresh, a labeled remedy for empty or failed results, and Inline confirmation for completed actions. Favor no motion; if added, use brief opacity/color changes and remove them under reduced motion. No skeleton should announce fabricated data or cover actionable errors.

## Journey and Phase 16A traceability

| Evidence or journey | Prototype treatment | Implementation and acceptance |
| --- | --- | --- |
| Mobile filters compete with results | Compact search plus a Filters dialog, clear criteria, visible applied state, no-results recovery; no horizontal chip scroller required. | **16D:** preserve server filtering, pricing basis, pagination and URL restoration; test stock mixtures and keyboard focus. Add real min/max inputs and validation against existing contract at implementation; the demo filters by category/search only. |
| Misleading availability | Separate in stock, sold out and coming soon, with a purchase control only on a purchasable listing; named pack controls with selected state and price. | **16D:** verify active-zero-stock versus inactive, variant changes and parity across shelves, related cards, PDP and structured data. Retain shared ProductCard rather than fork it. |
| 337 px cart at a 320 px viewport | Wrapping product description, separate aligned amount column, explicit quantity buttons and stacked summary at mobile widths. | **16E/16G:** retest long names, fractional amounts, tax/delivery labels, zoom and 320 px browser reflow on current implementation. |
| Temporary zero/stale totals and payment jargon | Last confirmed quote remains labeled during update/error; prevent proceeding from unresolved quote; show coupon result with the confirmed summary. Use customer wording for secure payment. Guest and fixed-email account states coexist; confirmation explicitly represents a verified result. | **16E:** wire only to authoritative quote/payment state; never compute real prices in the UI or reuse a quote across accounts. Validate stale responses, coupon replacement/rejection, pending/failure and reconciliation. |
| Account, orders and rating | Sign-in form and example error, account address overview, compact order row, separate order tracking and rating dialog with named stars and optional text. | **16E/16G:** retain existing auth, ownership, eligibility, optional text and moderation; verify signup, reset, address CRUD, slow rating saves and focus return. Demo does not make these writes. |
| Admin operations | Shared typography and status language, overview, product and inventory table, mobile order/inventory presentation. Existing permissions are not modeled in the demo. | **16F:** retain current authorization, forms, pagination and audit/financial controls; prototype deeper edit validation before changing real admin flows. |
| Inconsistent focus and feedback | Native dialogs, keyboard open/escape/return, visible focus, status/error text. | **16C:** implement narrow shared primitives; **16G:** test assistive technology, contrast, keyboard order, tactile targets, 200% text and 320 px reflow. |

## Evidence and approvals

The standalone demo was exercised in Chromium at 320, 768 and 1440 CSS px in both directions, with external browser requests blocked and reduced motion enabled. Assertions covered sampled reflow, keyboard dialog open/escape and focus return, category results, pack price, coupon/refresh/failure/check-out interlock, fixed-email mode and named rating selection. This is prototype evidence, not WCAG conformance, a performance measurement or a production defect fix. Empty and invalid-code previews use synthetic local state. No actual loading network, auth flow, checkout, reviews, inventory or payment write was exercised.

Preserve existing server-authoritative pricing and stock, verification/reconciliation, account isolation and cart sync, coupon policy, rating eligibility and moderation, pagination, SEO/JSON-LD, caching and Phase 12 performance. The demo uses no remote assets or motion library; real rollout needs media budgets, image-size discipline and performance/CLS measurements on representative slow devices.

**Owner decisions before 16C:** approve Greenhouse or Pantry Press, the tone and typography direction, owned/verified product imagery and declarations, and sequence for the shared UI rollout. Confirm which checkout wording and pending/retry states product and finance approve; validate real account/admin edge cases rather than treating the prototypes as specifications for changed policies. D10-02, D11-01, D12-05, D14-02 and every other deferred item remain open; all 18 canonical security findings and production release blockers are unchanged. Phase 16C has not started.
