# Auraville project context

Auraville sells Palmyra sprout products. The storefront and admin console share a Next.js App Router frontend. A separate Express API owns validation, authorization, pricing, inventory, order state, and persistence.

## Layout and services

| Location | Responsibility |
|---|---|
| `app/` | Storefront, product/search, account, cart, checkout, orders, reviews, admin, policy and SEO routes |
| `components/` | Shared responsive product cards, PDP, homepage sections, forms, order views and admin editors |
| `lib/`, `hooks/`, `stores/`, `types/` | Catalog and display rules, caching, client state and contracts |
| `services/api.ts` | REST client, error mapping, auth retry and CSRF |
| `backend/src/` | Express bootstrap, route validation, middleware, feature services, Prisma and provider clients |
| `backend/prisma/` | PostgreSQL models, seed and versioned migrations |
| `tests/`, `backend/tests/`, `qa-results/` | State regressions, guarded integration tests and historical QA evidence |

Current locked stack is Next 16.2.6, React 19.2.5, Tailwind 4.2.2, Zustand 5.0.12 and TypeScript 6.0.2. The API uses Express 4.22.1, Prisma 6.19.3, Zod 3.25.76 and TypeScript 5.9.3. Razorpay handles payments, Brevo supports email, Cloudinary stores media, and PostgreSQL stores application state.

## Feature and API map

| Feature | Flow and authority |
|---|---|
| Catalog | `GET /products` and detail by slug feed Shop, homepage shelves, Best Selling, Coming Soon, Search and related cards. Categories are separately fetched. Active stocked variants are purchasable, active zero-stock variants sold out, inactive variants coming soon. Products can be mixed. |
| Selection | `components/product/card-variant.ts` ranks availability first, prefers stocked flagged variants in Featured/Best Selling, then compares numeric label, configured order and price. Backend SQL also uses creation time for ties. Backend order provides the initial order for frontend ties. Legacy product price is a projection/fallback. |
| Cards and PDP | `ProductCard`, `ProductVariantChips`, `ProductPurchasePanel`, and `ProductMediaGallery` share pricing and stock conventions. Cards use square media, aligned title areas, hover imagery and variant-specific controls. Single variants omit chips. Counts above four wrap; there is no hard four-variant limit. PDP has responsive purchase ordering and gallery controls. |
| Homepage | `app/page.tsx` joins CMS settings, defaults and storefront shelves. Our Products uses featured variants. Hero disables motion for one slide and pauses when hidden. USP layout caps desktop columns at seven. CMS covers hero, announcements, highlights, information, FAQs and section display modes. |
| Search and filters | APIs handle search, category, availability, and pagination. Price ordering uses canonical variant selection in PostgreSQL before limit/offset, grouped by availability. Search uses the bounded backend catalog search endpoint; Shop price bounds apply to server-selected canonical variant pricing before pagination. |
| Cart | `stores/cart-store.ts` persists guest identity and quantity. Authenticated cart APIs persist those keys per user. Guest merge is validated and deduplicated by user and merge ID. Per-item mutation queues and server reconciliation preserve stock constraints. Logout keeps the server cart. |
| Pricing and coupons | `cart.shared.ts` validates product and variant, stock and coupon eligibility. Server prices at request time. Shipping is free at a discounted subtotal of INR 499 or above, and for zero subtotal. Otherwise it is INR 99. GST is currently zero. Coupon rules cover status, time, subtotal, caps and usage. |
| Checkout | Server revalidates cart and derives paise, contact and address snapshots before creating a pending order and payment. Authenticated email comes from database-backed identity. Guest email is editable. Saved addresses may be selected or created. The full cart links guests to checkout while the drawer prompts login. |
| Payments | Checkout loads Razorpay hosted UI. Server verifies the provider signature, associates provider IDs and confirms with serializable inventory and coupon writes. Raw-body webhook HMAC is separate. Unique event IDs deduplicate deliveries. See baseline for failure and callback-ordering gaps. |
| Orders | Owned paginated lists and dedicated detail/receipt endpoints use order snapshots. The customer list is compact. `lib/order-display-status.ts` wires common customer/admin semantics for pending, failure, fulfillment, cancellation and refund. |
| Reviews | Authenticated delivered-order matching or a valid scoped email token allows a rating. Product-level canonical key is unique per user/product. A product row lock serializes cache rebuilds. Written text is optional and moderated, while general testimonials are independent. |
| Admin | Products, variants, stock and merchandising; categories; coupons; order list/detail and fulfillment; reviews; homepage CMS; Cloudinary uploads. Backend requires current database-backed admin role. Hard deletion has historical-dependency checks. |

My Orders and Order Details share `components/orders/product-rating-dialog.tsx`. Order responses already include the product-level review and eligibility. The list reminder counts distinct unrated products on the visible page. `stores/product-rating-store.ts` keeps immediate selection and confirmed state separate, serializes writes per account/product in the current tab, and coalesces interim selections. A confirmed change is visible across both order screens without a post-save refetch.

Customer and admin Order Details read a normalized Razorpay method from the existing payment relation. The source is the matching signed capture payload, a method snapshot recorded from that payload, or the current failed attempt when identifiable. The detail endpoints expose the method code and keep raw gateway metadata server-side. Unknown methods use the Online payment fallback.

## Database inventory

| Models | Relationships and invariants |
|---|---|
| User, UserAddress | Account identity owns addresses, carts, sessions and linked orders. Orders retain shipping/contact snapshots. |
| RefreshToken, OtpCode, OtpChallenge, PendingSignup | Hashed refresh tokens and families, legacy email OTP, current purpose/channel challenge and pending registration. |
| Category, Product, ProductVariant, ProductImage | Category groups products. Variants have unique product/frontend variant IDs and carry price, flags and stock. Images have positions. Product rating/count is a projection. |
| ProductNotifyRequest | Legacy product/user notification records with email/active uniqueness and lookup index. |
| UserCartItem, UserCartMergeOperation | Account cart identity/quantity and user-scoped merge idempotency keys. |
| Coupon, CouponUsage | Coupon policies and linked order/user usage history. |
| Order, OrderItem, Payment, PaymentWebhookEvent | Sales and fulfillment snapshots, linked items with variant identity, unique provider payment/order IDs, unique webhook events. |
| Review, ReviewRequestToken | Nullable legacy links, unique canonical rating identity, text moderation, and hashed purchase-scoped email tokens. |
| HomepageSection | Unique section keys, ordering, activation and typed-at-boundary metadata. |

## Authentication and trust boundaries

Password login uses Argon2. Signup, login and reset expose OTP flows with configured delivery. The browser keeps the access JWT in memory. Refresh tokens are stored hashed and rotate as a family with reuse detection. Refresh cookies are HttpOnly, host-scoped, SameSite Lax and Secure in production. Double-submit CSRF protects cookie refresh/logout, and the frontend prefers current cookie/storage data. Web Locks coordinate refresh where supported. Single-flight, token comparison and hydration guards limit retry and login UI races. Current user/role checks apply in backend middleware.

Express uses Helmet, configured CORS, per-process throttles, Zod and structured error responses. Public review responses mask email. Admin responses and purchase snapshots are access-controlled. SQL templates bind inputs. The webhook body parser runs before JSON parsing.

## Caching and environment

Product calls deduplicate in flight. PDP metadata and page share a React cache. The API product list keeps a bounded 45-second in-process cache with catalog and rating invalidation on the local instance. Client search has explicit admin invalidation within the same browser context. Cart price refreshes use a short debounce and account-aware request keys. Stock uses a subscribed React snapshot. CMS fetches use a fresh API request with fallbacks. Categories and coupon metadata have frontend revalidation. Next Image, lazy loading and Suspense are used on storefront surfaces.

Frontend requires `NEXT_PUBLIC_API_BASE_URL`; the CSRF cookie name can be overridden with `NEXT_PUBLIC_CSRF_COOKIE_NAME`. Backend dotenv loads the working directory's .env, with inherited variables taking precedence. The schema requires a database URL, frontend URL, JWT/OTP secrets and Cloudinary/Razorpay credentials. Delivery, origins, trust proxy, cookie names, timeouts and TTLs have configuration/defaults in `backend/src/config/env.ts`. The webhook secret is distinct from the provider API secret.

Public frontend hosting is Vercel and API hosting is Render. Local dotenv database targets classify as remote Neon. Production database identity, migration state and deployed commit require separate authoritative evidence. See [current baseline](CURRENT_BASELINE.md) before starting services.
