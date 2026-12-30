# Phase 16E: Greenhouse customer experience

Local cart and checkout presentation implemented; qualification gaps below remain open. Phase 16D visual acceptance is separate. No release or Phase 16F approval is implied.

## Implementation

- Cart uses shrinkable grid tracks, compact pack thumbnails, wrapping product names and a numeric totals column. Empty carts offer a neutral return to Shop. Cart and checkout use subdued Greenhouse surfaces and concise customer-facing payment copy.
- Cart, drawer and checkout distinguish no quote from a scoped previous quote. No invented zero totals appear before pricing returns. Pending/failed checkout stays blocked by the existing authoritative guard; cart and checkout expose retry. Previous discounts carry the previous quote's coupon, not the next requested code. Coupon controls say applied only with a matching quote.
- The presentation reads the existing account-scoped pricing snapshot. It does not change API requests, store mutation/merge, ownership, quote matching, provider verification, reconciliation, inventory, coupon calculations, session policy or rating eligibility. Retained line amounts are part of the previous quote; an unpriced new line has no fabricated amount.
- Auth, account and order-detail headings inherit the Greenhouse editorial treatment. Existing saved-address, order, optional review, and payment-method flows remain in place. This is not a full redesign of these flows.

## Evidence

Marker-verified disposable PostgreSQL with synthetic customers, address, delivered order, coupon and two cart lines, including a long name and INR 12,999 pack. Direct loopback with no live provider traffic; browser build contained the expected public API origin. Chromium verified no document overflow on the populated cart and guest checkout at 320, 390, 768 and 1440 CSS px. Initial delayed quote showed no summary values; at 320 px a later delayed quote retained its previous total, blocked checkout and recovered after an injected HTTP 503 and explicit retry. At 390 px coupon application and removal updated the totals. Guest email remained editable; authenticated checkout kept the account email read-only and showed the saved-address choice. Account, saved address and owned order views loaded; a changed star rating persisted across reload and Escape returned focus to its trigger. Synthetic payment was not initiated.

Frontend lint (two existing carousel warnings), clean Linux Turbopack build and typecheck passed. Twelve focused session/cart, rating-state and payment-method tests passed with an explicit loopback API origin at process start. These tests cover stale cart/session protection and rating retry, but are not proof of a new browser payment run. No backend financial invariants were edited or requalified here.

[Before: 320 px cart](<../../../Documents/New project/Auraville Phase 16E/before-cart-320.png>) · [After: 320 px refresh with previous quote](<../../../Documents/New project/Auraville Phase 16E/cart-refresh-320.png>) · [Desktop guest checkout](<../../../Documents/New project/Auraville Phase 16E/guest-checkout-1440.png>). Before and after use different synthetic fixtures and are not a performance comparison.

## Open qualification

Retain D10-02 for the candidate browser, device and accessibility matrix; D11-01 for rating and optional text under real device/latency conditions; D12-05 for broader slow cart/order and layout-stability coverage; and D14-02 for the approved cross-device guest recovery decision. All other deferred work and canonical security findings remain open. No newly approved returns, refunds or cancellation policy.

At the initial implementation checkpoint (superseded for tested routes below), still due: browser payment-stub success/cancellation/pending/recovery matrix, address-write and form-error checks, signup/OTP/password recovery, optional text submission, full keyboard/screen-reader, physical-device, layout-stability and hosted validation. Phase 16F not started.

## Targeted local customer journey qualification

Reused pinned Linux/Node dependencies, the original browser payment utility pattern, and fresh synthetic fixtures. Checked the exact public loopback API origin in the client bundle and verified the disposable database name, role and marker before fixture and state inspection. The payment run used the accepted 16E checkout build; the subsequent build changed only the saved-address presentation. Browser/provider traffic stayed local: Razorpay calls used an in-process stub; the provider script was fulfilled locally; in-memory interception captured OTPs only for reserved example addresses. No actual payment, email or hosted operation.

| Journey | Verified browser and persisted evidence |
| --- | --- |
| Payment cancellation and decline | Checkout gave its cancellation/decline message, retained the cart and left the payment in created state. Stock, coupon count/usage and webhook ledger counts were unchanged. |
| Successful checkout and duplicate action | Verified confirmation routed to the order-success page and displayed completed verification. Two provider success callbacks caused one browser verification POST and one stub order. Signed webhook replay retained the same winning payment, stock decremented once by one, one coupon was consumed, one usage row existed and one ledger row was processed. |
| Interrupted and pending verification | Dropped the first verification request and returned authorized/not-captured evidence on the next. Checkout did not navigate or claim success; stock and coupon effects were zero while pending. After synthetic capture, Check payment status recovered verified confirmation. Three browser verification attempts total, one winning payment, one stock decrement, one coupon-use row and one processed ledger row after duplicate signed delivery. |
| Address form and account | Keyboard submission with missing name raised an alert and focused name after correction; an invalid phone focused phone. Create/edit/drop persisted through reload. The guarded DB probe confirmed deletion and retention of the original address. Password login and session continuity were exercised. |
| Signup, recovery and isolation | Real signup and reset handlers used intercepted synthetic OTPs; new account login, isolation from the original account's address/order, and login with the changed password succeeded. No change to auth or OTP policy. |
| Optional review and owned order | A delayed synthetic 503 showed submitting and failure feedback, kept the draft, and allowed retry. Pending text survived reload; a synthetic admin approved it through the existing workflow and the customer then saw the approved text after reload. The owned order stayed Delivered/Paid and provided rating access for the eligible line. |

**Correction:** The saved-address form used placeholder-only names on inputs and left keyboard focus on Save after invalid submission. The sole source change in this qualification adds accessible names, error alert semantics and focus on the first invalid field. Validation conditions, payload and API calls are unchanged. The edit assertion initially missed address text nested with city/state; HTTP 200 and a guarded query proved the edit had persisted, then the corrected browser locator verified edit, reload and deletion.

**Checks:** Scoped lint passed with the same two existing carousel warnings; the final origin-verified Linux build and frontend typecheck passed. Targeted browser checks above are the fresh affected regressions; prior cart responsiveness, pricing and rating-state suites were not repeated. Hosted Test Mode and cross-version cutover return to **19E/20A**; physical-device, screen-reader, full keyboard/zoom and comprehensive accessibility return to **16G/19F**. The synthetic checkout tests do not validate the actual provider UI, outages or hosted origin/cookie settings. D10-02, D11-01, D12-05 and D14-02, all other deferred work and all 18 canonical security findings remain open. Phase 16F not started.
