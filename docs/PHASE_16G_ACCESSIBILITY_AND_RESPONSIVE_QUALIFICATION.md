# Phase 16G: Accessibility and responsive qualification

**Verdict: scoped local qualification; full accessibility and owner acceptance remain open.** This is not WCAG conformance, physical-device evidence or release approval.

## Coverage and provenance

Retained application baseline: `fffb7116c43b987315311fbccf6a3dd68eefff30` plus the existing uncommitted candidate. Reused the pinned Linux ARM64/Node 24 runtime and disposable PostgreSQL fixture, identity markers, synthetic authenticated customer/staff, two-pack cart with INR 13,198 total, long product names, owned paid/delivered order, and populated reviews/coupons. Browser requests restricted to the loopback web and API origins. No uploads, provider transactions or remote data.

| Journey | Accepted previous evidence | 16G local evidence and limits |
| --- | --- | --- |
| Homepage, Shop, search, PDP | 16D filter, sort, availability, pagination including delayed/error/retry and stale results; four catalog/SEO checks | Populated Chromium reflow; header keyboard overlay; landmark and alt-attribute sampling; rendered link contrast. Gallery and image alternative quality are not exhaustively covered. |
| Cart/drawer/checkout | 16E last-confirmed quote, retry, coupons, guest and immutable account email; payment success/cancel/decline/recovery and financial assertions | Populated reflow; focus/keyboard sampling; delayed quote preserves prior value and checkout remains unavailable while updating. No payment initiated. |
| Auth/account/addresses | 16E password, signup/OTP, reset, isolation, and error focus with actual synthetic local handlers | Responsive forms and account/addresses; password and OTP autocomplete source-reviewed. No full accessible authentication or password-manager/device claim. |
| Orders/rating | 16E mock-delay and text moderation, persisted rating and Escape restoration; 16F fulfillment and rating eligibility | Paid order details and rating dialog reflow; Escape returned to the rating trigger. Delayed order lookup exposed loading status and then Delivered. |
| Administrator | 16F dashboard, categories, authorization and targeted product/stock, coupons, fulfillment and moderation | Populated dashboard, products/inventory, orders, reviews and coupons; coupon overflow retest and selected navigation contrast. Table regions may scroll internally; no new writes required. |

## Confirmed corrections

- Mobile menu and cart drawer previously left focus on the page, allowing Tab into obscured controls. Native modal dialogs now focus their close controls and make the background unavailable while open. The mobile menu's entrance animation respects reduced motion. Cart keeps its route and browser-Back handling, and restores the opener after same-page fragment history settles.
- A skip link makes the primary landmark directly reachable without tabbing through repeated navigation.
- At 320 px the populated coupon page previously expanded to 355 px. Mobile action rows and pagination now wrap; the repeated 320 px measurement stayed at 320 px.
- Unlayered link styles overrode foreground utilities on dark links. The inherited link defaults now live in the base layer so normal utility colors take effect, including on the Home CTA and current admin item.

## Responsive and accessibility limits

- Chromium sampled populated customer/admin routes at 320, 390, 768, 1024 and 1440 CSS px across the qualification builds. Reflow was measured as document width, not proof against every clipped control. The 390 result includes the earlier build; only affected interactions were rerun after the last changes. Baseline bulk sweeps encountered limiter exhaustion; reruns split the sample without changing configured limits.
- A 200% CSS text-size stress probe at 390 px found residual 14–15 px document overflow on Shop, checkout, owned Order Details and Admin Products (404–405 px). This probe is not browser zoom or WCAG proof. Keep the defects open; identify overflowing elements with actual browser text sizing before broad styling changes. Native zoom and 400% reflow were not independently verified.
- Sampled pages had one main landmark and no missing `alt` attributes for rendered images. This does not validate alternative wording or accessibility of embedded hero text. Auth hydration can render before its heading; verify final headings and route announcements with assistive technology.
- Sampled keyboard focus and computed outline, touch target dimensions, transparent/disabled states by source and historical token results. No exhaustive axe scan, contrast census, screen-reader or physical-device claim. [WCAG 2.2](https://www.w3.org/TR/WCAG22/) and the [WAI modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) guided the checks.
- One 950 ms synthetic delay per endpoint: cart held the INR 12,999 previous quote, disabled checkout and settled at INR 25,998; owned order showed its status region before Delivered. Short non-input layout-shift sums included 0.093 at 320 px addresses and 0.081 at 1024 px admin coupons. These are single observations, not field CLS or budget acceptance. Track slow and loading gaps in D12-05.

## Manual acceptance for 19F

| Device/browser | Route / interaction | Acceptance |
| --- | --- | --- |
| Physical iPhone Safari + VoiceOver and physical Android Chrome + TalkBack | Open mobile menu and cart; navigate by rotor/swipe, close and use Back; judge touch controls | Announced dialog and meaningful actions, no reading through background, focus returns correctly, no clipped action with browser chrome visible. |
| Desktop Safari + VoiceOver; Windows Firefox/Chrome + NVDA | Shop category/filter/search; PDP gallery; checkout validation; account and rating dialog; admin review/coupon tables | Logical landmarks and headings, meaningful images/control labels, visible unobscured focus, modal scope and restoration, errors and updates announced once, readable regions and table headers. |
| Desktop Firefox text-only enlargement to 200%; Chrome/Safari native zoom at 200% and 400% | Shop, checkout, order detail and admin inventory, then cart/menu/rating dialog | No clipped labels, lost actions or two-dimensional document scrolling at supported reflow widths; intentional table scroll stays inside labeled region. |
| Physical phones under normal and throttled network | Password/OTP autofill or paste, recover from invalid/expired entry; cart update/retry and order/rating submission | Recovery is understandable, no duplicate submission, last-confirmed amount labeled, focus remains usable, correct feedback is announced with genuine assistive tech. |

No source changes to pricing, payments, identity, inventory, reviews, migrations or dependencies. Open D10-02, D11-01, D12-05 and D14-02 remain unchanged; hosted/browser breadth and all Phase 15 requirements remain open.

## Validation and evidence files

- Final cache-free Linux ARM64 Turbopack build and frontend typecheck passed. Frontend source lint passed with two existing carousel warnings. On the intervening build, ten affected session/cart and rating-state regression checks passed; subsequent edits were limited to overlay history/focus and link CSS. Final browser tests covered skip focus, modal entry, background containment, Escape, cart Back and CTA navigation. Cart close control is 36 CSS px, mobile menu close is 40 CSS px; neither meets the 44 px design preference, and touch/readability remain 19F checks.
- Both rendered dark links measured 10.33:1 after correction (white foreground / forest background). The overlay focus check used Chromium keyboard interaction and computed 3 px outline; cart outline color was sampled during its transition, not a final-state contrast census.
- `git diff --check` and historical checksum comparison passed; all 18 migration files are unchanged. No commits, pushes or deployment.

Local captures: [storefront desktop](<../../../Documents/New project/Auraville Phase 16G/storefront-1440.png>) / [mobile](<../../../Documents/New project/Auraville Phase 16G/storefront-390.png>), [checkout desktop](<../../../Documents/New project/Auraville Phase 16G/checkout-1440.png>) / [mobile](<../../../Documents/New project/Auraville Phase 16G/checkout-390.png>), [addresses desktop](<../../../Documents/New project/Auraville Phase 16G/account-1440.png>) / [mobile](<../../../Documents/New project/Auraville Phase 16G/account-390.png>), [admin desktop](<../../../Documents/New project/Auraville Phase 16G/admin-1440.png>) / [mobile](<../../../Documents/New project/Auraville Phase 16G/admin-390.png>). Checkout/account captures precede the final link-style change; they are journey evidence rather than final visual sign-off.
