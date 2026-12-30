"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { getCartCount, useCartStore } from "@/stores/cart-store";
import { SessionRetry } from "@/components/auth/session-retry";
import { useCartPricing } from "@/hooks/use-cart-pricing";
import { useHasMounted } from "@/hooks/use-has-mounted";
import { formatPrice } from "@/components/ui/price";
import { CouponPicker } from "@/components/cart/coupon-picker";

const CART_DRAWER_HISTORY_FLAG = "__auravilleCartDrawer";

function getDiscountPercent(compareAtUnitPrice: number, unitPrice: number): number {
  if (compareAtUnitPrice <= unitPrice || compareAtUnitPrice <= 0) {
    return 0;
  }
  const percent = Math.round(((compareAtUnitPrice - unitPrice) / compareAtUnitPrice) * 100);
  return percent > 0 ? percent : 0;
}

export function CartDrawer() {
  const hasMounted = useHasMounted();
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  const authReady = useAuthStore(state => state.hasHydrated);
  const retryCart = useCartStore(state => state.retryAccountCart);

  const items = useCartStore((state) => state.items);
  const isDrawerOpen = useCartStore((state) => state.isDrawerOpen);
  const cartNotice = useCartStore((state) => state.cartNotice);
  const cartNoticeKey = useCartStore((state) => state.cartNoticeKey);
  const cartNoticePending = useCartStore((state) => state.cartNoticePending);
  const promoCode = useCartStore((state) => state.promoCode);
  const closeDrawer = useCartStore((state) => state.closeDrawer);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const applyPromoCode = useCartStore((state) => state.applyPromoCode);
  const clearPromoCode = useCartStore((state) => state.clearPromoCode);
  const consumeCartNotice = useCartStore((state) => state.consumeCartNotice);
  const pushCartNotice = useCartStore((state) => state.pushCartNotice);
  const { summary, hasQuote, enrichedItems, pricingError, isPricingLoading, isPricingPending, isBackendPricing, shippingProgress, canCheckout, accountCartReady, cartSyncError, isAccountCartSyncing, syncPricing } = useCartPricing();

  const [isSummaryOpen, setIsSummaryOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const drawerHistoryActiveRef = useRef(false);
  const isHistoryCleanupRef = useRef(false);
  const skipHistoryBackOnCloseRef = useRef(false);
  const isDrawerOpenRef = useRef(isDrawerOpen);
  const wasDrawerOpenRef = useRef(isDrawerOpen);
  const previousRouteRef = useRef<string | null>(null);

  const count = getCartCount(items);
  const drawerItems = useMemo(
    () =>
      [...enrichedItems].sort(
        (first, second) => (second.lastAddedAt ?? 0) - (first.lastAddedAt ?? 0)
      ),
    [enrichedItems]
  );
  const hasUnavailableItems =
    isBackendPricing &&
    enrichedItems.some((item) => !item.available || item.stock <= 0 || item.quantity > item.stock);

  const closeDrawerWithHistory = useCallback(() => {
    if (!isDrawerOpenRef.current) return;
    skipHistoryBackOnCloseRef.current = false;
    closeDrawer();

    if (typeof window !== "undefined" && drawerHistoryActiveRef.current) {
      drawerHistoryActiveRef.current = false;
      isHistoryCleanupRef.current = true;
      window.history.back();
    }
  }, [closeDrawer]);

  const closeDrawerForNavigation = useCallback(() => {
    if (!isDrawerOpenRef.current) return;
    skipHistoryBackOnCloseRef.current = true;
    closeDrawer();
  }, [closeDrawer]);

  useEffect(() => {
    isDrawerOpenRef.current = isDrawerOpen;
  }, [isDrawerOpen]);

  useEffect(() => {
    if (!hasMounted) return;

    if (wasDrawerOpenRef.current && !isDrawerOpen && drawerHistoryActiveRef.current && typeof window !== "undefined") {
      if (skipHistoryBackOnCloseRef.current) {
        skipHistoryBackOnCloseRef.current = false;
        drawerHistoryActiveRef.current = false;
      } else {
        drawerHistoryActiveRef.current = false;
        isHistoryCleanupRef.current = true;
        window.history.back();
      }
    } else if (wasDrawerOpenRef.current && !isDrawerOpen) {
      skipHistoryBackOnCloseRef.current = false;
    }

    wasDrawerOpenRef.current = isDrawerOpen;
  }, [hasMounted, isDrawerOpen]);

  useEffect(() => {
    if (!hasMounted) return;

    const routeKey = pathname;
    if (previousRouteRef.current === null) {
      previousRouteRef.current = routeKey;
      return;
    }

    if (previousRouteRef.current === routeKey) {
      return;
    }

    previousRouteRef.current = routeKey;
    drawerHistoryActiveRef.current = false;
    isHistoryCleanupRef.current = false;
    skipHistoryBackOnCloseRef.current = false;

    if (isDrawerOpenRef.current) {
      closeDrawer();
    }
  }, [closeDrawer, hasMounted, pathname]);

  useEffect(() => {
    if (!hasMounted || !isDrawerOpen) return;
    if (typeof window === "undefined") return;
    if (drawerHistoryActiveRef.current) return;

    const currentState =
      window.history.state && typeof window.history.state === "object"
        ? window.history.state
        : {};
    window.history.pushState(
      {
        ...currentState,
        [CART_DRAWER_HISTORY_FLAG]: true
      },
      "",
      window.location.href
    );
    drawerHistoryActiveRef.current = true;
  }, [closeDrawerWithHistory, hasMounted, isDrawerOpen]);

  useEffect(() => {
    if (!hasMounted) return;
    if (typeof window === "undefined") return;

    function restoreFocusAfterHistory() {
      const target = restoreFocusRef.current;
      // Let the browser finish restoring any same-page fragment first.
      requestAnimationFrame(() => {
        if (!isDrawerOpenRef.current && target?.isConnected) target.focus({ preventScroll: true });
      });
    }

    function onPopState() {
      if (isHistoryCleanupRef.current) {
        isHistoryCleanupRef.current = false;
        restoreFocusAfterHistory();
        return;
      }

      if (isDrawerOpenRef.current && drawerHistoryActiveRef.current) {
        drawerHistoryActiveRef.current = false;
        closeDrawer();
        restoreFocusAfterHistory();
      }
    }

    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
    };
  }, [closeDrawer, hasMounted]);

  useEffect(() => {
    if (!hasMounted || !isDrawerOpen) return;

    const dialog = dialogRef.current;
    if (!dialog) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    restoreFocusRef.current = trigger;
    dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      if (!skipHistoryBackOnCloseRef.current && trigger?.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [hasMounted, isDrawerOpen]);

  if (!hasMounted) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-label="Cart drawer"
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-transparent backdrop:bg-black/35"
      onCancel={(event) => {
        event.preventDefault();
        closeDrawerWithHistory();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeDrawerWithHistory();
      }}
    >
      <div className="ml-auto flex h-full w-full max-w-[430px] flex-col overflow-y-auto border-l border-[var(--line)] bg-white shadow-2xl">
        <div className="relative border-b border-[var(--line)]">
          <div className="flex items-center justify-between px-4 py-4 sm:px-5">
            <p className="text-sm font-bold uppercase tracking-wide">Your Cart ({count})</p>
            <button
              aria-label="Close cart"
              className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] text-lg transition active:scale-95"
              type="button"
              onClick={closeDrawerWithHistory}
            >
              ×
            </button>
          </div>
          <div className="bg-[var(--leaf)] px-4 py-2 text-center text-xs font-semibold text-white sm:px-5">
            Free shipping above {formatPrice(summary.freeShippingThreshold)}
          </div>
          {isDrawerOpen && cartNoticePending && cartNotice && cartNoticeKey > 0 ? (
            <div
              className="pointer-events-none absolute left-1/2 top-[3.25rem] z-10 -translate-x-1/2 rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-xs font-semibold shadow-md"
              key={cartNoticeKey}
              onAnimationEnd={consumeCartNotice}
              style={{ animation: "toastPulse 2.2s ease both" }}
            >
              {cartNotice}
            </div>
          ) : null}
        </div>

        <div className="border-b border-[var(--line)] px-4 py-2.5 sm:px-5">
          <div className="flex items-center justify-between gap-4 text-xs font-semibold">
            <p className="text-[var(--leaf-deep)]">
              {!hasQuote ? "Shipping is not confirmed yet" : summary.remainingForFreeShipping === 0
                ? "Free shipping unlocked"
                : `Add ${formatPrice(summary.remainingForFreeShipping)} more for free shipping`}
            </p>
            {hasQuote && summary.remainingForFreeShipping === 0 ? (
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--leaf)] text-white">✓</span>
            ) : null}
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]">
            <div className="h-full rounded-full bg-[var(--leaf)] motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${shippingProgress}%` }} />
          </div>
        </div>

        <div className="min-h-24 flex-1 overflow-y-auto px-4 py-3 sm:px-5">
          {!authReady || !accountCartReady ? (
            <SessionRetry><div role="status" className="p-4 text-sm">{cartSyncError ?? "Loading cart..."}{cartSyncError ? <button type="button" className="ml-2 underline" onClick={() => void retryCart()}>Retry cart</button> : null}</div></SessionRetry>
          ) : drawerItems.length === 0 ? (
            <div className="rounded-lg border border-[var(--line)] bg-[var(--mint)] px-4 py-7 text-center">
              <p className="text-base font-semibold">Your cart is empty</p>
              <p className="mt-2 text-sm text-[var(--muted)]">Add products from our best sellers to continue.</p>
              <Link
                className="focus-ring mt-4 inline-flex h-10 items-center justify-center rounded-lg border border-[var(--leaf)] bg-[var(--leaf)] px-4 text-sm font-semibold text-white transition active:scale-95"
                href="/#best-sellers-title"
                onClick={closeDrawerForNavigation}
              >
                Shop Now
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {drawerItems.map((item) => {
                const isItemRefreshing = !item.hasPricingSnapshot;
                const discountPercent = isItemRefreshing ? 0 : getDiscountPercent(item.compareAtUnitPrice, item.unitPrice);
                return (
                <article className="rounded-lg border border-[var(--line)] bg-white p-3" key={`${item.productId}-${item.variantId}`}>
                  <div className="grid grid-cols-[74px_minmax(0,1fr)] gap-3 sm:grid-cols-[78px_minmax(0,1fr)]">
                    <Link
                      className="focus-ring relative aspect-square overflow-hidden rounded-md bg-[var(--mint)]"
                      href={`/product/${item.slug}`}
                      onClick={closeDrawerForNavigation}
                    >
                      {!item.image || !item.slug ? (
                        <span className="absolute inset-0 animate-pulse bg-[var(--line)]/60" aria-hidden="true" />
                      ) : (
                        <Image alt={item.name} className="object-cover" fill sizes="(min-width: 640px) 78px, 74px" src={item.image} />
                      )}
                    </Link>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <Link
                          className="focus-ring min-w-0 break-words rounded text-sm font-semibold leading-5"
                          href={`/product/${item.slug}`}
                          onClick={closeDrawerForNavigation}
                        >
                          {item.name}
                        </Link>
                        <div className="shrink-0 text-right">
                          {isItemRefreshing ? (
                            <span className="inline-block h-4 w-16 animate-pulse rounded bg-[var(--line)]/70" aria-label="Refreshing price" />
                          ) : (
                            <p className="text-sm font-bold">{formatPrice(item.lineTotal)}</p>
                          )}
                          {!isItemRefreshing && item.quantity > 1 ? (
                            <p className="text-[11px] text-[var(--muted)]">{formatPrice(item.unitPrice)} each</p>
                          ) : null}
                          {!isItemRefreshing && item.compareAtTotal > item.lineTotal ? (
                            <p className="text-xs text-[var(--muted)] line-through">{formatPrice(item.compareAtTotal)}</p>
                          ) : null}
                        </div>
                      </div>

                      <p className="mt-0.5 text-xs text-[var(--muted)]">{item.variantLabel}</p>
                      {discountPercent > 0 ? (
                        <p className="mt-1 text-xs font-semibold text-[var(--leaf)]">Saved {discountPercent}%</p>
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

                      <div className="mt-2 flex items-center gap-2">
                        <div className="inline-flex h-9 items-center rounded-lg border border-[var(--line)]">
                          <button
                            aria-label={`Decrease ${item.name}`}
                            className="focus-ring h-full w-9 rounded-l-lg text-lg font-semibold text-[var(--leaf-deep)] transition active:scale-95"
                            type="button"
                            onClick={() => {
                              if (item.quantity === 1) {
                                removeItem(item.productId, item.variantId);
                                return;
                              }
                              updateQuantity(item.productId, item.variantId, item.quantity - 1);
                            }}
                          >
                            -
                          </button>
                          <span className="min-w-8 text-center text-xs font-semibold" aria-live="polite">
                            {item.quantity}
                          </span>
                          <button
                            aria-label={`Increase ${item.name}`}
                            className="focus-ring h-full w-9 rounded-r-lg text-lg font-semibold text-[var(--leaf-deep)] transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                            type="button"
                            disabled={!item.available || item.stock <= 0 || item.quantity >= item.stock}
                            onClick={() => {
                              if (!item.available || item.stock <= 0 || item.quantity >= item.stock) {
                                pushCartNotice(
                                  item.stock <= 0
                                    ? "No more quantity available."
                                    : item.stock === 1
                                      ? "Only 1 left in stock."
                                      : `Only ${item.stock} left in stock.`
                                );
                                return;
                              }
                              updateQuantity(item.productId, item.variantId, item.quantity + 1);
                            }}
                          >
                            +
                          </button>
                        </div>

                        <button
                          aria-label={`Remove ${item.name}`}
                          className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#e7c9c6] bg-[#fff7f7] text-[#b35e5a] transition hover:border-[#dbb3af] hover:bg-[#fdeeed] hover:text-[#a84843] active:scale-95"
                          type="button"
                          onClick={() => removeItem(item.productId, item.variantId)}
                        >
                          <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
                            <path
                              d="M4 7h16M9 7V5h6v2m-8 0 1 12h8l1-12M10 11v5m4-5v5"
                              stroke="currentColor"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="1.7"
                            />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
                );
              })}
            </div>
          )}
        </div>

        <div className="border-t border-[var(--line)] px-4 py-3 sm:px-5">
          <div className="mb-2">
            <CouponPicker
              items={items.map((item) => ({
                productId: item.productId,
                variantId: item.variantId,
                quantity: item.quantity
              }))}
              promoCode={promoCode}
              isQuoteConfirmed={isBackendPricing}
              isPricingLoading={isPricingLoading}
              pricingError={pricingError}
              onApplyPromoCode={applyPromoCode}
              onClearPromoCode={clearPromoCode}
              compact
              isContainerOpen={isDrawerOpen}
            />
          </div>

          <button
            aria-expanded={isSummaryOpen}
            className="focus-ring mb-1.5 flex w-full items-center justify-between rounded-lg py-1 text-sm font-semibold"
            type="button"
            onClick={() => setIsSummaryOpen((current) => !current)}
          >
            <span>{isBackendPricing ? "Total" : hasQuote ? "Previous total" : "Total pending"}</span>
            <span className="flex items-center gap-2">
              {hasQuote ? formatPrice(summary.total) : "—"}
              <span className={`text-base transition ${isSummaryOpen ? "rotate-180" : ""}`}>⌃</span>
            </span>
          </button>
          {isSummaryOpen && hasQuote ? (
            <div className="space-y-1.5 rounded-lg border border-[var(--line)] bg-[#f8fbf9] px-3 py-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Original total</span>
                <span className={summary.originalSubtotal > summary.subtotal ? "line-through text-[var(--muted)]" : ""}>
                  {formatPrice(summary.originalSubtotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Discounted subtotal</span>
                <span className="font-semibold">{formatPrice(summary.subtotal)}</span>
              </div>
              {summary.promoDiscount > 0 ? (
                <div className="flex justify-between">
                  <span className="text-[var(--muted)]">Promo discount</span>
                  <span className="font-semibold text-[var(--leaf-deep)]">- {formatPrice(summary.promoDiscount)}</span>
                </div>
              ) : null}
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Shipping</span>
                <span className="font-semibold">{summary.shipping === 0 ? "Free" : formatPrice(summary.shipping)}</span>
              </div>
              <div className="flex justify-between border-t border-[var(--line)] pt-2 text-sm font-semibold">
                <span>{isBackendPricing ? "Total" : "Previous total"}</span>
                <span>{formatPrice(summary.total)}</span>
              </div>
              {summary.totalSavings > 0 ? <p className="text-[var(--leaf)]">You saved {formatPrice(summary.totalSavings)}</p> : null}
              {!isBackendPricing ? (
                <div className="rounded border border-[var(--line)] bg-white px-2 py-1 text-[11px] text-[var(--muted)]">
                  {isPricingPending || isAccountCartSyncing ? "Updating cart. The last confirmed prices are shown when available." : "Current totals are not confirmed."}
                </div>
              ) : null}
            </div>
          ) : null}

          {cartSyncError && accountCartReady ? <p role="status" className="mt-2 text-xs text-[var(--coral)]">{cartSyncError}</p> : null}
          {pricingError && accountCartReady ? <button type="button" className="mt-2 text-xs underline" onClick={() => void syncPricing()}>Retry prices</button> : null}
          <Link
            className={`focus-ring mt-3 inline-flex h-12 w-full items-center justify-center rounded-lg text-sm font-semibold transition active:scale-[0.98] ${
              !authReady || !canCheckout || hasUnavailableItems || items.length === 0
                ? "pointer-events-none border border-[var(--line)] bg-[var(--mint)] text-[var(--muted)]"
                : "border border-[#d7a72f] bg-[#f7c948] text-[#173322] shadow-sm hover:bg-[#f3ba38] hover:text-[#102519]"
            }`}
            href={user ? "/checkout" : "/auth"}
            aria-disabled={!authReady || !canCheckout || hasUnavailableItems || items.length === 0}
            onClick={event => {
              if (!authReady || !canCheckout || hasUnavailableItems || !items.length) { event.preventDefault(); return; }
              closeDrawerForNavigation();
            }}
          >
            {items.length === 0
              ? "Add products to continue"
              : isPricingPending
                ? "Preparing cart..."
              : hasUnavailableItems
                ? "Update cart to continue"
                : user
                  ? "Checkout"
                  : "Login to Checkout"}
          </Link>
          {hasUnavailableItems ? (
            <p className="mt-2 text-xs font-semibold text-[var(--coral)]">
              One or more items are unavailable or exceed stock. Update your cart before checkout.
            </p>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
