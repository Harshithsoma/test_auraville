# Phase 16F: Greenhouse administrator workspace

Scoped implementation with local evidence. No production acceptance and no Phase 16G work.

## Changes

- Staff navigation now wraps into a labeled grid on phones and tablets, with a 44 px minimum, current-page indication, and a compact desktop sidebar. The verified-session shell, guest redirect, customer denial, and identity-keyed content remain unchanged. No public admin link or new privilege.
- The dashboard uses a compact metrics grid with clearer labels for today's paid revenue and order activity. Failed metrics are shown as unavailable, not zero. The same consolidated endpoint, filters, date range, aggregation, and refresh behavior are retained.
- Product, category, order, review, and coupon views use compact headings, denser table cells and labeled keyboard-focusable table regions. Pricing values use tabular figures and right alignment where applicable. Order, tracking and payment columns are explicitly differentiated. Mobile inventory cards use shrinkable tracks and wrapping actions; existing stock and storefront eligibility labels are preserved.
- Existing form validation and save errors receive alert semantics where shared messages are rendered. Existing product variant, media and destructive-action dialogs, review moderation, inventory and coupon logic, and order/fulfillment guards are unchanged. No backend, dependency, schema, migration, pricing or security-policy changes.

## Verified locally

Used the pinned Linux/Node 24 runtime, existing compiled API, and marker-verified disposable PostgreSQL with synthetic administrator/customer, inventory, coupon and paid/delivered order. Browser requests were restricted to loopback; no uploads or live provider calls. The client bundle contained the matching public API origin.

- Chromium dashboard, inventory and order list/detail fit at 320, 390, 768 and 1440 CSS px. Initial inventory overflow (365 px at 320) was corrected by constraining the mobile card grid and wrapping its actions. Checked a populated paid order and preserved its payment and fulfillment states.
- Exactly one consolidated metrics request per dashboard load at each width. This is request-count evidence, not a hosted latency benchmark.
- Category validation blocked an empty form. An injected delayed HTTP 503 displayed saving/error feedback and preserved the name; retry succeeded and the saved category survived reload. Guest redirected to sign-in and received HTTP 401 for the write; customer saw the denial and received HTTP 403. Guarded PostgreSQL verification confirmed exactly one authorized category, no denied category, and unchanged Delivered/Paid order state.
- Coupon and review routes rendered; this run did not mutate coupons or review moderation. The 16E synthetic review approval remains historical evidence. Lint passed with two known carousel warnings, clean Turbopack build and typecheck passed, and both targeted payment-method label tests passed.

[Before: desktop inventory](<../../../Documents/New project/Auraville Phase 16F/before-inventory.png>) · [After: desktop inventory](<../../../Documents/New project/Auraville Phase 16F/inventory-1440.png>) · [After: 320 px orders](<../../../Documents/New project/Auraville Phase 16F/orders-320.png>). The baseline and final captures have differing fixture mixes and do not compare performance.

## Targeted administrator operational qualification

Reused the Phase 16F Chromium build and pinned Linux API/Node 24 artifacts. Compared the frontend app, components and libraries and the backend source and Prisma files against the saved artifacts' source copies. Used a fresh marker-verified disposable PostgreSQL database with synthetic identities and catalog, order, coupon and review fixtures. The frontend bundle used the matching loopback API; browser traffic was allowlisted to local web and API origins. Delivery mail used development mode and no upload or live provider operation was invoked.

| Area | Browser / HTTP evidence | Persisted-state evidence |
| --- | --- | --- |
| Product and inventory | Keyboard submission rejected an invalid slug. A browser-injected 503 delayed the create request, displayed a disabled Saving state and an alert, and preserved the draft. Retrying succeeded. Product edits, deactivate/reactivate, pack creation/editing and variant deactivation survived reload. | One synthetic product retained its slug, identity and category. Both variants remained associated to it: active Pack of 3 at INR 180 (MRP 240), stock 4; inactive Pack of 6 at INR 400, stock 6. |
| Coupons | Required-field feedback; creation, edit, deactivation and reactivation survived reload. Local validation accepted an eligible cart and denied below-minimum and inactive coupons. Separate already-used fixtures were denied at the global and per-customer usage limits. | The admin-created flat coupon persisted INR 15 off, INR 250 minimum, global cap 3, per-customer cap 1, and active status. Validation did not consume it or create a usage row. |
| Fulfillment | Browser moved a financially eligible synthetic order from Confirmed through Packed, Shipped and Out for Delivery to Delivered. Reload showed Delivered/Paid and terminal controls; the customer's order exposed rating eligibility. Unpaid and refunded fixtures offered cancellation only; direct requests for forward fulfillment returned HTTP 409. No cancellation or refund was executed. | Order stage advanced only for the eligible order. Payment states, amounts, recorded payment identities, order totals and line values stayed unchanged. Referenced stock stayed at 18 and 0; the scoped coupon remained unused and the webhook ledger stayed empty. No new payment or webhook execution was exercised. |
| Review moderation | Populated desktop table at 1440 CSS px and mobile cards at 390 CSS px fit without page-level horizontal overflow. The verified text was absent from the public reviews API while pending, visible after approval, and absent after rejection. Rejected state survived reload. | Rejection cleared the written subject/body but preserved the four-star rating, verified-purchase flag and product/order/item associations. General testimonial was displayed, not mutated. |

No application defect was confirmed and no application source was changed. Early harness runs hit the existing rate limit after repeated attempts and needed locator adjustments to wait for detail loads; the disposable API was restarted without changing the limiter. A post-delivery reload and guarded persisted-state assertions confirmed the final state. This was not broader rate-limit qualification.

Targeted browser and persisted database assertions passed. The previous clean build, lint (two known carousel warnings), typecheck and two payment-label tests remain applicable; no application code changed, so these were not rerun. `git diff --check` passed.

## Remaining acceptance

This completes the scoped local operational follow-up, not production acceptance. Comprehensive keyboard/focus, screen-reader and accessibility checks and physical-device qualification remain in 16G/19F. Preserve all hosted and operational requirements, the separate Phase 15D positive administrator upload retest, administrator MFA, recovery and durable actor audit, all 44 deferred items and all 18 canonical findings. No Phase 16G work was started. Stop for owner review.
