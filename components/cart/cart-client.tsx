"use client";

import Image from "next/image";
import Link from "next/link";
import { SessionRetry } from "@/components/auth/session-retry";
import { useAuthStore } from "@/stores/auth-store";
import { useCartPricing } from "@/hooks/use-cart-pricing";
import { useCartStore } from "@/stores/cart-store";
import { useHasMounted } from "@/hooks/use-has-mounted";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/components/ui/price";
import { QuantityStepper } from "@/components/ui/quantity-stepper";
import { CouponPicker } from "@/components/cart/coupon-picker";

function getDiscountPercent(compareAtUnitPrice: number, unitPrice: number): number {
  if (compareAtUnitPrice <= unitPrice || compareAtUnitPrice <= 0) {
    return 0;
  }
  const percent = Math.round(((compareAtUnitPrice - unitPrice) / compareAtUnitPrice) * 100);
  return percent > 0 ? percent : 0;
}

export default function CartClient() {
  const hasMounted = useHasMounted();
  const items = useCartStore((state) => state.items);
  const removeItem = useCartStore((state) => state.removeItem);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const promoCode = useCartStore((state) => state.promoCode);
  const applyPromoCode = useCartStore((state) => state.applyPromoCode);
  const clearPromoCode = useCartStore((state) => state.clearPromoCode);
  const { summary, enrichedItems, pricingError, isBackendPricing, isPricingLoading, isPricingPending, accountCartReady, cartSyncError, canCheckout, isAccountCartSyncing, syncPricing } = useCartPricing();

  const authReady = useAuthStore(state => state.hasHydrated);
  const retryCart = useCartStore(state => state.retryAccountCart);

  if (!hasMounted || !authReady || !accountCartReady) {
    return (
      <div className="rounded-lg border border-[var(--line)] bg-white p-8">
        <SessionRetry>{cartSyncError ? <div role="status"><p>{cartSyncError}</p><Button type="button" onClick={() => void retryCart()}>Retry cart</Button></div> : "Loading cart..."}</SessionRetry>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-[var(--line)] bg-white p-8 text-center">
        <h2 className="text-2xl font-semibold">
          Your cart is ready for the energy bar.
        </h2>
        <p className="mt-3 text-[var(--muted)]">
          Start with the palmyra sprout energy bar. More products are coming
          soon.
        </p>
        <Button className="mt-6" href="/products">
          Shop products
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <section className="space-y-4" aria-label="Cart items">
        {enrichedItems.map((item) => {
          const isItemRefreshing = isPricingPending && !item.hasPricingSnapshot;
          const discountPercent = isItemRefreshing ? 0 : getDiscountPercent(item.compareAtUnitPrice, item.unitPrice);
          return (
          <article
            className="grid gap-4 rounded-lg border border-[var(--line)] bg-white p-4 sm:grid-cols-[120px_1fr_auto]"
            key={`${item.productId}-${item.variantId}`}
          >
            <div className="relative aspect-square overflow-hidden rounded-lg bg-[var(--mint)]">
              {!item.image ? (
                <span className="absolute inset-0 animate-pulse bg-[var(--line)]/60" aria-hidden="true" />
              ) : (
                <Image
                  alt={item.name}
                  className="object-cover"
                  fill
                  sizes="120px"
                  src={item.image}
                />
              )}
            </div>
            <div>
              <Link
                className="focus-ring rounded-lg text-lg font-semibold"
                href={`/product/${item.slug}`}
              >
                {item.name}
              </Link>
              <p className="mt-1 text-sm text-[var(--muted)]">
                {item.variantLabel}
              </p>
              {discountPercent > 0 ? (
                <p className="mt-1 text-xs font-semibold text-[var(--leaf)]">
                  Saved {discountPercent}%
                </p>
              ) : null}
              {!isItemRefreshing && !item.available ? (
                <p className="mt-1 text-xs font-semibold text-[var(--coral)]">Currently unavailable</p>
              ) : null}
              {!isItemRefreshing && item.available && item.stock > 0 && item.quantity >= item.stock ? (
                <p className="mt-1 text-xs font-semibold text-[var(--coral)]">
                  {item.stock === 1
                    ? "Only 1 available for this pack."
                    : `Only ${item.stock} available for this pack.`}
                </p>
              ) : null}
              {!isItemRefreshing && item.available && item.stock > 0 && item.stock <= 5 ? (
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {item.stock === 1 ? "Only 1 left in stock." : `Only ${item.stock} left in stock.`}
                </p>
              ) : null}
              <div className="mt-3 text-sm">
                {isItemRefreshing ? (
                  <span className="inline-block h-4 w-20 animate-pulse rounded bg-[var(--line)]/70" aria-label="Refreshing price" />
                ) : (
                  <p className="font-semibold">{formatPrice(item.lineTotal)}</p>
                )}
                {!isItemRefreshing && item.quantity > 1 ? (
                  <p className="text-xs text-[var(--muted)]">{formatPrice(item.unitPrice)} each</p>
                ) : null}
                {!isItemRefreshing && item.compareAtTotal > item.lineTotal ? (
                  <p className="text-xs text-[var(--muted)] line-through">{formatPrice(item.compareAtTotal)}</p>
                ) : null}
              </div>
              <button
                className="focus-ring mt-4 rounded-lg text-sm font-semibold text-[var(--coral)]"
                type="button"
                onClick={() => removeItem(item.productId, item.variantId)}
              >
                Remove
              </button>
            </div>
            <div className="flex items-start sm:justify-end">
              <QuantityStepper
                value={item.quantity}
                max={item.available ? (item.stock > 0 ? item.stock : undefined) : item.quantity}
                onChange={(quantity) =>
                  updateQuantity(item.productId, item.variantId, quantity)
                }
              />
            </div>
          </article>
          );
        })}
      </section>

      <aside className="h-fit rounded-lg border border-[var(--line)] bg-white p-6 lg:sticky lg:top-28">
        <h2 className="text-xl font-semibold">Price breakdown</h2>
        {cartSyncError ? <p role="status" className="mt-3 text-xs text-[var(--coral)]">{cartSyncError}</p> : null}
        {pricingError ? (
          <p className="mt-3 rounded-lg border border-[#e7c9c6] bg-[#fff7f7] px-3 py-2 text-xs font-semibold text-[var(--coral)]">
            {pricingError} <button type="button" className="underline" onClick={() => void syncPricing()}>Retry prices</button>
          </p>
        ) : null}
        {!canCheckout ? (
          <p className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--mint)] px-3 py-2 text-xs text-[var(--muted)]">
            {isPricingPending || isAccountCartSyncing ? "Updating cart. The last confirmed prices are shown when available." : "Current totals are not confirmed."}
          </p>
        ) : null}
        <div className="mt-4">
          <CouponPicker
            items={items.map((item) => ({
              productId: item.productId,
              variantId: item.variantId,
              quantity: item.quantity
            }))}
            promoCode={promoCode}
            isPricingLoading={isPricingLoading}
            pricingError={pricingError}
            onApplyPromoCode={applyPromoCode}
            onClearPromoCode={clearPromoCode}
          />
        </div>
        <dl className="mt-6 space-y-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-[var(--muted)]">Original subtotal</dt>
            <dd className={summary.originalSubtotal > summary.subtotal ? "font-semibold line-through text-[var(--muted)]" : "font-semibold"}>
              {formatPrice(summary.originalSubtotal)}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[var(--muted)]">Discounted subtotal</dt>
            <dd className="font-semibold">{formatPrice(summary.subtotal)}</dd>
          </div>
          {summary.promoDiscount > 0 ? (
            <div className="flex justify-between">
              <dt className="text-[var(--muted)]">Promo ({promoCode})</dt>
              <dd className="font-semibold text-[var(--leaf-deep)]">- {formatPrice(summary.promoDiscount)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between">
            <dt className="text-[var(--muted)]">Shipping</dt>
            <dd className="font-semibold">
              {summary.shipping ? formatPrice(summary.shipping) : "Free"}
            </dd>
          </div>
          <div className="flex justify-between border-t border-[var(--line)] pt-4 text-base">
            <dt className="font-semibold">Total</dt>
            <dd className="font-semibold">{formatPrice(summary.total)}</dd>
          </div>
        </dl>
        {summary.totalSavings > 0 ? (
          <p className="mt-4 text-xs font-semibold text-[var(--leaf)]">You saved {formatPrice(summary.totalSavings)}</p>
        ) : null}
        {canCheckout && isBackendPricing ? <Button className="mt-6 w-full" href="/checkout">Checkout</Button>
          : <Button className="mt-6 w-full" disabled type="button">Checkout</Button>}
        <p className="mt-4 text-xs leading-5 text-[var(--muted)]">
          Free shipping above {formatPrice(summary.freeShippingThreshold)}. Razorpay payment
          handoff is ready for backend wiring.
        </p>
      </aside>
    </div>
  );
}
