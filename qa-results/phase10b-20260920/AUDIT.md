# Phase 10B regression audit - 2026-09-20

## Scope and environment

Audited the existing dirty Phase 9/10A implementation; those changes were preserved.
Runtime tests used isolated PostgreSQL 16 databases on localhost:55432, a local API
on port 8080 and Next on port 3090. No production data, live payments, or production
migrations were touched. Razorpay order creation used a local provider stub;
verification/webhooks used locally generated HMAC signatures, not a hosted checkout.

## Reproduced defects corrected

1. Concurrent ratings could leave Product aggregate caches inconsistent with Review.
   Product-row locking now serializes rating writes and aggregate updates in one transaction.
   Twelve concurrent rounds passed after correction (previous reproduction failed 11/12).
2. Captured-payment replay could rewind paid fulfillment to confirmed, and recapture a
   refunded order. Paid/refunded replays now preserve fulfillment and payment state.
3. Late pricing responses could restore cleared cart pricing/coupons. Responses are
   checked against the current request, cart identity and account context.
4. Delayed 401 responses could trigger another refresh after a successful concurrent
   refresh. They now retry the already refreshed access token.
5. Routine session requests consumed the credential-attempt rate limit. Session paths
   use their existing dedicated/global limits; credential throttling remains unchanged.
6. Render-time mutable cart reads caused product-card hydration mismatches. Components
   now subscribe to the pricing snapshot through useCartStock.
7. An unchanged guest-to-account cart merge reused guest pricing. Pricing freshness
   and in-flight deduplication now include account scope, without clearing the visible
   snapshot. Reproduction changed from one pricing request to two (guest then account).

## Verified runtime results

- Local API checkout/order/payment/delivery/rating/moderation flow passed.
- Manipulated authenticated checkout email was ignored in favor of account identity.
- Another user's order was inaccessible. Delivery/product/order guards, bounds,
  user-product uniqueness, variant deduplication and legitimate rating updates passed.
- Rating-only, pending/approved/rejected text, general-testimonial separation, second
  customer averages, zero ratings and aggregate concurrency passed.
- The same health-mix aggregate (2.5 / 2) appeared on Shop, Featured, Best Selling, PDP
  and query-filtered search. Changing a variant did not change the product aggregate.
- All nine local status examples matched customer/admin list/detail: Payment Pending,
  Payment Failed, Order Placed, Processing, Shipped, Out for Delivery, Delivered,
  Cancelled and Refunded.
- Authenticated /auth redirected without observed login-form flash; unauthenticated
  /auth rendered the form. Checkout reload retained the session and readonly email.
- Eight concurrent invalid-access-token requests used one real refresh, rotated the
  refresh cookie and completed. Logout, rejected post-logout refresh and login passed.
  This exercises the 401 path, not waiting for a real token's clock expiry.
- Guest/account cart add/remove/coupon apply/remove passed; five pricing calls for
  five changes. Existing row/image DOM nodes stayed mounted. Guest quantity changes
  retained the same image/progress nodes and never reset the bar to zero. Guest cart
  persistence passed. Account-scope/in-flight races have deterministic regression tests.
- Browser viewports 375, 430, 768, 1280, 1440: products, PDP, orders, order detail with
  rating editor, cart, checkout, admin orders and admin reviews had no document overflow.
  Final browser run recorded no page errors. This is Chromium emulation, not device QA.
- Related-card aggregate propagation was source-reviewed; no separate rated related
  fixture assertion was made. Hosted payment modal success/cancel/failure was not tested.

## Validation

Passed: frontend lint, frontend typecheck, frontend build, backend typecheck,
backend build, Prisma validate, all 17 migrations on clean isolated databases,
seven frontend state tests, backend integration suite, git diff --check.
Next build emits a pre-existing multiple-lockfile/workspace-root warning.
Node state tests emit storage-unavailable warnings because there is no browser storage;
browser persistence was tested separately.

Re-run frontend state tests from repository root:

    NEXT_PUBLIC_API_BASE_URL=http://localhost:8080 backend/node_modules/.bin/tsx --tsconfig tsconfig.json --test tests/phase10b-state.test.ts

Backend suite requires a seeded disposable database named auraville_phase10b_test
on localhost and RUN_PHASE10B_DB_TESTS=1. Supply DATABASE_URL and local-only payment
signing secrets, then run from backend:

    ./node_modules/.bin/tsx tests/phase10b-regression.ts

The suite refuses any other database name or non-local hostname. It mutates local
fixtures and seeded product aggregates, so do not point it at a shared development DB.

## Remaining deployment gates

- Real Razorpay test-mode hosted checkout and webhook delivery, including cancellation.
- Rehearse the Phase 10A migration on an anonymized representative pre-migration dataset;
  clean-database migration success is not proof of production-data upgrade compatibility.
- Real-device visual review, production cookie/domain configuration and multi-tab timing
  under realistic network conditions remain manual checks.

Production ratings come from persisted verified product ratings. Development fallback
catalog behavior remains source-reviewed and is disabled in production. No new schema
or migration was added by Phase 10B.
