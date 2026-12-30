"use client";

import { useEffect, useMemo } from "react";
import { getCartPricingScope, pricingMatchesCart, useCartStore } from "@/stores/cart-store";
import { FREE_SHIPPING_THRESHOLD } from "@/lib/cart-pricing-config";

const PRICING_SYNC_DEBOUNCE_MS = 40;

type CartSummary = {
  originalSubtotal: number;
  subtotal: number;
  baseSavings: number;
  promoCode: string | null;
  promoDiscount: number;
  discountedSubtotal: number;
  gst: number;
  shipping: number;
  total: number;
  totalSavings: number;
  freeShippingThreshold: number;
  remainingForFreeShipping: number;
};

const EMPTY_SUMMARY: CartSummary = {
  originalSubtotal: 0,
  subtotal: 0,
  baseSavings: 0,
  promoCode: null,
  promoDiscount: 0,
  discountedSubtotal: 0,
  gst: 0,
  shipping: 0,
  total: 0,
  totalSavings: 0,
  freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
  remainingForFreeShipping: FREE_SHIPPING_THRESHOLD
};

export function useCartPricing() {
  const items = useCartStore((state) => state.items);
  const promoCode = useCartStore((state) => state.promoCode);
  const mode = useCartStore((state) => state.mode);
  const accountCartUserId = useCartStore((state) => state.accountCartUserId);
  const pricingScope = useCartStore((state) => state.pricingScope);
  const pricing = useCartStore((state) => state.pricing);
  const pricingError = useCartStore((state) => state.pricingError);
  const isPricingLoading = useCartStore((state) => state.isPricingLoading);
  const accountCartReady = useCartStore((state) => state.accountCartReady);
  const isAccountCartSyncing = useCartStore((state) => state.isAccountCartSyncing);
  const cartSyncError = useCartStore((state) => state.cartSyncError);
  const syncPricing = useCartStore((state) => state.syncPricing);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void syncPricing();
    }, PRICING_SYNC_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [items, promoCode, mode, accountCartUserId, accountCartReady, syncPricing]);

  const scopedPricing = pricingScope === getCartPricingScope(mode, accountCartUserId) ? pricing : null;
  const hasFreshBackendPricing = pricingMatchesCart(scopedPricing, items, promoCode);
  const summary = scopedPricing?.summary ?? { ...EMPTY_SUMMARY, promoCode };
  const isPricingPending = items.length > 0 && !hasFreshBackendPricing && !pricingError;
  const canCheckout = accountCartReady && !isAccountCartSyncing && !pricingError && hasFreshBackendPricing;
  const enrichedItems = useMemo(() => {
    const pricingByItem = new Map(
      scopedPricing?.items.map((item) => [`${item.productId}:${item.variantId}`, item]) ?? []
    );

    return items.map((item) => {
      const pricedItem = pricingByItem.get(`${item.productId}:${item.variantId}`);
      const effectiveUnitPrice = pricedItem?.unitPrice ?? 0;
      const compareAtUnitPrice = pricedItem?.compareAtUnitPrice ?? effectiveUnitPrice;
      const pricedQuantity = pricedItem?.quantity ?? item.quantity;
      const lineTotal = pricedItem?.lineTotal ?? 0;

      return {
        ...item,
        slug: pricedItem?.slug ?? item.slug,
        name: pricedItem?.name ?? item.name,
        image: pricedItem?.image ?? item.image,
        variantLabel: pricedItem?.variantLabel ?? item.variantLabel,
        unitPrice: effectiveUnitPrice,
        compareAtUnitPrice,
        lineTotal,
        compareAtTotal: compareAtUnitPrice * pricedQuantity,
        lineSavings: Math.max(0, compareAtUnitPrice * pricedQuantity - lineTotal),
        available: pricedItem?.available ?? true,
        stock: pricedItem?.stock ?? Number.POSITIVE_INFINITY,
        hasPricingSnapshot: Boolean(pricedItem)
      };
    });
  }, [items, scopedPricing]);

  return {
    summary,
    hasQuote: Boolean(scopedPricing),
    enrichedItems,
    pricing,
    pricingError,
    accountCartReady,
    isAccountCartSyncing,
    cartSyncError,
    canCheckout,
    syncPricing,
    isPricingLoading,
    isBackendPricing: hasFreshBackendPricing,
    isPricingPending,
    shippingProgress: summary.freeShippingThreshold
      ? Math.min(100, Math.round((summary.discountedSubtotal / summary.freeShippingThreshold) * 100))
      : 0
  };
}
