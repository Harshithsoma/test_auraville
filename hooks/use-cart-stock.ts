"use client";

import { useCallback } from "react";
import { useCartStore } from "@/stores/cart-store";

export function useCartStock() {
  // Read React's store snapshot so SSR hydration and later pricing updates agree.
  const pricing = useCartStore((state) => state.pricing);

  return useCallback((productId: string, variantId: string): number | null => {
    const item = pricing?.items.find(
      (candidate) => candidate.productId === productId && candidate.variantId === variantId
    );
    return typeof item?.stock === "number" ? item.stock : null;
  }, [pricing]);
}
