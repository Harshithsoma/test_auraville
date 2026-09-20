"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { ApiError, commerceApi } from "@/services/api";
import type { CartItem } from "@/types/product";

export type CartPricingItem = {
  productId: string;
  slug: string;
  name: string;
  image: string;
  variantId: string;
  variantLabel: string;
  unitPrice: number;
  compareAtUnitPrice?: number;
  quantity: number;
  lineTotal: number;
  available: boolean;
  stock: number;
};

export type CartPricingSummary = {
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

export type CartPricingData = {
  items: CartPricingItem[];
  summary: CartPricingSummary;
};

type CartPriceRequest = {
  items: Array<{
    productId: string;
    variantId: string;
    quantity: number;
  }>;
  promoCode?: string;
};

type CartPriceResponse = {
  data: CartPricingData;
};

type AccountCartItem = {
  productId: string;
  variantId: string;
  quantity: number;
  createdAt: string;
  updatedAt: string;
};

type AccountCartResponse = {
  data: {
    items: AccountCartItem[];
  };
};

type CouponValidateResponse = {
  data: {
    ok: true;
    code: string;
    discountType: "PERCENT" | "FLAT";
    discountValue: number;
    discountAmount: number;
    message: string;
  };
};

type CartMode = "guest" | "account";

type CartState = {
  items: CartItem[];
  mode: CartMode;
  accountCartUserId: string | null;
  pendingAccountMergeId: string | null;
  isAccountCartSyncing: boolean;
  isDrawerOpen: boolean;
  cartNotice: string | null;
  cartNoticeKey: number;
  cartNoticePending: boolean;
  promoCode: string | null;
  promoDiscountPercent: number;
  pricing: CartPricingData | null;
  pricingScope: string | null;
  pricingError: string | null;
  isPricingLoading: boolean;
  getAvailableStock: (productId: string, variantId: string) => number | null;
  addItem: (item: CartItem) => void;
  removeItem: (productId: string, variantId: string) => void;
  updateQuantity: (productId: string, variantId: string, quantity: number) => void;
  applyPromoCode: (code: string) => Promise<{ ok: boolean; message: string }>;
  clearPromoCode: () => Promise<void>;
  syncPricing: () => Promise<void>;
  activateAccountCart: (userId: string) => Promise<void>;
  switchToGuestCart: () => void;
  pushCartNotice: (message: string) => void;
  consumeCartNotice: () => void;
  clearCart: () => Promise<void>;
  openDrawer: () => void;
  closeDrawer: () => void;
};

type PersistedCartItem = Pick<CartItem, "productId" | "variantId" | "quantity" | "lastAddedAt">;

type PersistedCartState = {
  items: PersistedCartItem[];
  promoCode: string | null;
  promoDiscountPercent: number;
  pendingAccountMergeId?: string | null;
};

type CartIdentityItem = {
  productId: string;
  variantId: string;
  quantity: number;
};

function normalizePersistedCartItem(item: Partial<CartItem>): CartItem | null {
  if (typeof item.productId !== "string" || typeof item.variantId !== "string") {
    return null;
  }

  const quantity = Number(item.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return null;
  }

  return {
    productId: item.productId,
    variantId: item.variantId,
    quantity: Math.max(1, Math.floor(quantity)),
    lastAddedAt: typeof item.lastAddedAt === "number" ? item.lastAddedAt : undefined,
    slug: "",
    name: "Cart item",
    image: "",
    variantLabel: "",
    unitPrice: 0
  };
}

function itemKey(item: Pick<CartItem, "productId" | "variantId">) {
  return `${item.productId}:${item.variantId}`;
}

export function getCartPricingScope(mode: CartMode, userId: string | null): string {
  return `${mode}:${userId ?? ""}`;
}

function getPricingKey(items: CartItem[], promoCode: string | null): string {
  const requestItems = items
    .map((item) => ({
      productId: item.productId,
      variantId: item.variantId,
      quantity: item.quantity
    }))
    .sort((a, b) => {
      const productDelta = a.productId.localeCompare(b.productId);
      return productDelta !== 0 ? productDelta : a.variantId.localeCompare(b.variantId);
    });

  return JSON.stringify({
    items: requestItems,
    promoCode: promoCode ?? null
  });
}

function pricingMatchesCart(pricing: CartPricingData | null, items: CartItem[], promoCode: string | null): boolean {
  if (!pricing) return false;
  if (pricing.items.length !== items.length) return false;
  if ((pricing.summary.promoCode ?? null) !== (promoCode ?? null)) return false;

  return items.every((item) => {
    const pricedItem = pricing.items.find(
      (candidate) => candidate.productId === item.productId && candidate.variantId === item.variantId
    );
    return Boolean(pricedItem && pricedItem.quantity === item.quantity);
  });
}

function toCartIdentityItem(item: Pick<CartItem, "productId" | "variantId" | "quantity">): CartIdentityItem {
  return {
    productId: item.productId,
    variantId: item.variantId,
    quantity: item.quantity
  };
}

function createMergeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `merge-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function accountItemsToCartItems(accountItems: AccountCartItem[], currentItems: CartItem[]): CartItem[] {
  const currentByKey = new Map(currentItems.map((item) => [itemKey(item), item]));

  return accountItems.map((item) => {
    const existing = currentByKey.get(`${item.productId}:${item.variantId}`);
    const parsedUpdatedAt = Date.parse(item.updatedAt);

    return {
      productId: item.productId,
      variantId: item.variantId,
      quantity: item.quantity,
      lastAddedAt: existing?.lastAddedAt ?? (Number.isFinite(parsedUpdatedAt) ? parsedUpdatedAt : undefined),
      slug: existing?.slug ?? "",
      name: existing?.name ?? "Cart item",
      image: existing?.image ?? "",
      variantLabel: existing?.variantLabel ?? "",
      unitPrice: existing?.unitPrice ?? 0
    };
  });
}

function applyAccountCartResponse(response: AccountCartResponse) {
  useCartStore.setState((state) => ({
    items: accountItemsToCartItems(response.data.items, state.items),
    pricing: response.data.items.length === 0 ? null : state.pricing,
    pricingError: null,
    isPricingLoading: false,
    isAccountCartSyncing: false,
    promoCode: response.data.items.length === 0 ? null : state.promoCode,
    promoDiscountPercent: response.data.items.length === 0 ? 0 : state.promoDiscountPercent
  }));
}

const accountMutationQueues = new Map<string, Promise<void>>();

async function waitForAccountCartMutations() {
  const pending = [...accountMutationQueues.values()];
  if (pending.length > 0) {
    await Promise.allSettled(pending);
  }
}

async function reloadAccountCartAfterMutation() {
  const { mode } = useCartStore.getState();
  if (mode !== "account") return;

  try {
    const response = await commerceApi.cart.items<AccountCartResponse>();
    applyAccountCartResponse(response);
  } catch {
    useCartStore.setState({ isAccountCartSyncing: false });
  }
}

function enqueueAccountCartMutation(
  queueKey: string,
  request: () => Promise<AccountCartResponse>,
  fallbackMessage: string
): Promise<void> {
  const { mode } = useCartStore.getState();
  if (mode !== "account") return Promise.resolve();

  useCartStore.setState({ isAccountCartSyncing: true });

  const previous = accountMutationQueues.get(queueKey) ?? Promise.resolve();
  const operation = previous
    .catch(() => undefined)
    .then(async () => {
      if (useCartStore.getState().mode !== "account") return;

      try {
        await request();
        useCartStore.setState({ isAccountCartSyncing: false });
      } catch (error) {
        const message = error instanceof ApiError ? error.message : fallbackMessage;
        useCartStore.setState({ pricingError: message, isAccountCartSyncing: false });
        await reloadAccountCartAfterMutation();
      }
    });

  accountMutationQueues.set(queueKey, operation);
  void operation.finally(() => {
    if (accountMutationQueues.get(queueKey) === operation) {
      accountMutationQueues.delete(queueKey);
    }
  });

  return operation;
}

let syncPricingRequestId = 0;
let inFlightPricingKey: string | null = null;
let inFlightPricingPromise: Promise<void> | null = null;

export const useCartStore = create<CartState>()(
  persist<CartState, [], [], PersistedCartState>(
    (set, get) => ({
      items: [],
      mode: "guest",
      accountCartUserId: null,
      pendingAccountMergeId: null,
      isAccountCartSyncing: false,
      isDrawerOpen: false,
      cartNotice: null,
      cartNoticeKey: 0,
      cartNoticePending: false,
      promoCode: null,
      promoDiscountPercent: 0,
      pricingScope: null,
      pricing: null,
      pricingError: null,
      isPricingLoading: false,
      getAvailableStock: (productId, variantId) => {
        const pricingItem = get().pricing?.items.find(
          (item) => item.productId === productId && item.variantId === variantId
        );
        return typeof pricingItem?.stock === "number" ? pricingItem.stock : null;
      },
      addItem: (item) => {
        set((state) => {
          const existing = state.items.find((cartItem) => itemKey(cartItem) === itemKey(item));
          const currentQuantity = existing?.quantity ?? 0;
          const nextQuantity = currentQuantity + item.quantity;
          const stockFromPricing = state.pricing?.items.find(
            (priced) => priced.productId === item.productId && priced.variantId === item.variantId
          )?.stock;
          const hasKnownStock = typeof stockFromPricing === "number";

          if (hasKnownStock && stockFromPricing <= 0) {
            return {
              cartNotice: "No more quantity available.",
              cartNoticeKey: state.cartNoticeKey + 1,
              cartNoticePending: true
            };
          }

          if (hasKnownStock && nextQuantity > stockFromPricing) {
            return {
              cartNotice:
                stockFromPricing === 1
                  ? "Only 1 left in stock."
                  : `Only ${stockFromPricing} left in stock.`,
              cartNoticeKey: state.cartNoticeKey + 1,
              cartNoticePending: true
            };
          }

          const message = existing ? `${item.name} quantity updated` : `${item.name} added to cart`;
          const timestampedItem = { ...item, lastAddedAt: Date.now() };

          if (!existing) {
            return {
              items: [...state.items, timestampedItem],
              cartNotice: message,
              cartNoticeKey: state.cartNoticeKey + 1,
              cartNoticePending: true
            };
          }

          return {
            items: state.items.map((cartItem) =>
              itemKey(cartItem) === itemKey(item)
                ? {
                    ...cartItem,
                    ...timestampedItem,
                    quantity: cartItem.quantity + item.quantity
                  }
                : cartItem
            ),
            cartNotice: message,
            cartNoticeKey: state.cartNoticeKey + 1,
            cartNoticePending: true
          };
        });

        void enqueueAccountCartMutation(
          itemKey(item),
          () => commerceApi.cart.addItem<AccountCartResponse, CartIdentityItem>(toCartIdentityItem(item)),
          "Unable to update account cart right now."
        );
      },
      removeItem: (productId, variantId) => {
        set((state) => {
          const nextItems = state.items.filter(
            (cartItem) => itemKey(cartItem) !== `${productId}:${variantId}`
          );
          const isEmpty = nextItems.length === 0;

          return {
            items: nextItems,
            cartNotice: null,
            cartNoticePending: false,
            pricingError: null,
            promoCode: isEmpty ? null : state.promoCode,
            promoDiscountPercent: isEmpty ? 0 : state.promoDiscountPercent,
            pricing: isEmpty ? null : state.pricing
          };
        });

        void enqueueAccountCartMutation(
          `${productId}:${variantId}`,
          () => commerceApi.cart.removeItem<AccountCartResponse, { productId: string; variantId: string }>({ productId, variantId }),
          "Unable to remove item from account cart right now."
        );
      },
      updateQuantity: (productId, variantId, quantity) => {
        let nextQuantityForServer = Math.max(1, quantity);

        set((state) => {
          const itemToUpdate = state.items.find(
            (cartItem) => itemKey(cartItem) === `${productId}:${variantId}`
          );
          const requestedQuantity = Math.max(1, quantity);
          const stockFromPricing = state.pricing?.items.find(
            (priced) => priced.productId === productId && priced.variantId === variantId
          )?.stock;
          const nextQuantity =
            typeof stockFromPricing === "number"
              ? Math.max(1, Math.min(requestedQuantity, stockFromPricing))
              : requestedQuantity;
          const isIncrease = Boolean(itemToUpdate && nextQuantity > itemToUpdate.quantity);
          const hitStockLimit =
            typeof stockFromPricing === "number" && requestedQuantity > stockFromPricing;

          nextQuantityForServer = nextQuantity;

          return {
            items: state.items.map((cartItem) =>
              itemKey(cartItem) === `${productId}:${variantId}`
                ? { ...cartItem, quantity: nextQuantity }
                : cartItem
            ),
            cartNotice: hitStockLimit
              ? stockFromPricing === 1
                ? "Only 1 left in stock."
                : `Only ${stockFromPricing} left in stock.`
              : isIncrease && itemToUpdate
                ? `${itemToUpdate.name} quantity updated`
                : null,
            cartNoticeKey: hitStockLimit || isIncrease ? state.cartNoticeKey + 1 : state.cartNoticeKey,
            cartNoticePending: hitStockLimit || isIncrease,
            pricingError: null
          };
        });

        void enqueueAccountCartMutation(
          `${productId}:${variantId}`,
          () => commerceApi.cart.updateItem<AccountCartResponse, CartIdentityItem>({
            productId,
            variantId,
            quantity: nextQuantityForServer
          }),
          "Unable to update account cart quantity right now."
        );
      },
      applyPromoCode: async (code) => {
        const { items } = get();
        const normalizedCode = code.trim().toUpperCase();

        if (!normalizedCode) {
          return { ok: false, message: "Invalid promo code" };
        }

        if (items.length === 0) {
          return { ok: false, message: "Add items before applying promo code" };
        }

        try {
          const response = await commerceApi.coupons.validate<
            CouponValidateResponse,
            {
              code: string;
              items: Array<{ productId: string; variantId: string; quantity: number }>;
            }
          >({
            code: normalizedCode,
            items: items.map((item) => ({
              productId: item.productId,
              variantId: item.variantId,
              quantity: item.quantity
            }))
          });

          set({
            promoCode: normalizedCode,
            promoDiscountPercent:
              response.data.discountType === "PERCENT" ? response.data.discountValue : 0,
            pricingError: null
          });
          await get().syncPricing();
          return { ok: true, message: response.data.message };
        } catch (error) {
          if (error instanceof ApiError) {
            return { ok: false, message: error.message };
          }
          return { ok: false, message: "Unable to validate promo code right now." };
        }
      },
      clearPromoCode: async () => {
        set({
          promoCode: null,
          promoDiscountPercent: 0,
          pricingError: null
        });
        await get().syncPricing();
      },
      syncPricing: async () => {
        const state = get();
        const payloadItems = state.items.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity
        }));

        if (payloadItems.length === 0) {
          syncPricingRequestId += 1;
          inFlightPricingKey = null;
          inFlightPricingPromise = null;
          set({
            pricing: null,
            pricingError: null,
            isPricingLoading: false,
            promoCode: null,
            promoDiscountPercent: 0
          });
          return;
        }

        const pricingScope = getCartPricingScope(state.mode, state.accountCartUserId);
        const pricingKey = `${pricingScope}:${getPricingKey(state.items, state.promoCode)}`;
        if (state.pricingScope === pricingScope && pricingMatchesCart(state.pricing, state.items, state.promoCode)) {
          if (state.isPricingLoading) {
            set({ isPricingLoading: false });
          }
          return;
        }

        if (inFlightPricingPromise && inFlightPricingKey === pricingKey) {
          return inFlightPricingPromise;
        }

        const requestId = ++syncPricingRequestId;
        set({ isPricingLoading: true, pricingError: null });

        const pricingPromise = (async () => {
          try {
            const response = await commerceApi.cart.price<CartPriceResponse, CartPriceRequest>({
              items: payloadItems,
              promoCode: state.promoCode ?? undefined
            });

            if (
              requestId !== syncPricingRequestId ||
              pricingKey !== `${getCartPricingScope(get().mode, get().accountCartUserId)}:${getPricingKey(get().items, get().promoCode)}` ||
              state.mode !== get().mode ||
              state.accountCartUserId !== get().accountCartUserId
            ) {
              return;
            }

            set({
              pricing: response.data,
              pricingScope,
              promoCode: response.data.summary.promoCode,
              pricingError: null,
              isPricingLoading: false
            });
          } catch (error) {
            if (
              requestId !== syncPricingRequestId ||
              pricingKey !== `${getCartPricingScope(get().mode, get().accountCartUserId)}:${getPricingKey(get().items, get().promoCode)}` ||
              state.mode !== get().mode ||
              state.accountCartUserId !== get().accountCartUserId
            ) {
              return;
            }

            if (error instanceof ApiError) {
              if (error.code === "INVALID_COUPON") {
                set({
                  promoCode: null,
                  promoDiscountPercent: 0
                });
              }
              set({
                pricing: null,
                pricingError: error.message,
                isPricingLoading: false
              });
              return;
            }

            set({
              pricing: null,
              pricingError: "Unable to refresh cart pricing right now.",
              isPricingLoading: false
            });
          } finally {
            if (requestId === syncPricingRequestId && inFlightPricingKey === pricingKey) {
              inFlightPricingKey = null;
              inFlightPricingPromise = null;
            }
          }
        })();

        inFlightPricingKey = pricingKey;
        inFlightPricingPromise = pricingPromise;
        return pricingPromise;
      },
      activateAccountCart: async (userId) => {
        const state = get();
        if (state.mode === "account" && state.accountCartUserId === userId) {
          return;
        }

        const guestItems = state.mode === "guest" ? state.items.map(toCartIdentityItem) : [];
        const mergeId = guestItems.length > 0 ? state.pendingAccountMergeId ?? createMergeId() : null;
        set({ pendingAccountMergeId: mergeId, isAccountCartSyncing: true, pricingError: null });

        try {
          const response = guestItems.length > 0 && mergeId
            ? await commerceApi.cart.mergeItems<AccountCartResponse, { mergeId: string; items: CartIdentityItem[] }>({
                mergeId,
                items: guestItems
              })
            : await commerceApi.cart.items<AccountCartResponse>();

          set((current) => ({
            mode: "account",
            accountCartUserId: userId,
            pendingAccountMergeId: null,
            items: accountItemsToCartItems(response.data.items, current.items),
            pricing: response.data.items.length === 0 ? null : current.pricing,
            pricingError: null,
            isPricingLoading: false,
            isAccountCartSyncing: false,
            promoCode: response.data.items.length === 0 ? null : current.promoCode,
            promoDiscountPercent: response.data.items.length === 0 ? 0 : current.promoDiscountPercent
          }));
        } catch (error) {
          set({
            isAccountCartSyncing: false,
            pricingError: error instanceof ApiError ? error.message : "Unable to load account cart right now."
          });
        }
      },
      switchToGuestCart: () =>
        set((state) => {
          const preserveGuestCart = state.mode === "guest";

          return {
            mode: "guest",
            accountCartUserId: null,
            pendingAccountMergeId: null,
            isAccountCartSyncing: false,
            items: preserveGuestCart ? state.items : [],
            promoCode: preserveGuestCart ? state.promoCode : null,
            promoDiscountPercent: preserveGuestCart ? state.promoDiscountPercent : 0,
            pricing: preserveGuestCart ? state.pricing : null,
            pricingError: null,
            isPricingLoading: false,
            cartNotice: null,
            cartNoticePending: false
          };
        }),
      pushCartNotice: (message) =>
        set((state) => ({
          cartNotice: message,
          cartNoticeKey: state.cartNoticeKey + 1,
          cartNoticePending: true
        })),
      consumeCartNotice: () =>
        set({
          cartNotice: null,
          cartNoticePending: false
        }),
      clearCart: async () => {
        const shouldClearAccountCart = get().mode === "account";

        if (shouldClearAccountCart) {
          await waitForAccountCartMutations();
          const response = await commerceApi.cart.clearItems<AccountCartResponse>();
          applyAccountCartResponse(response);
          return;
        }

        set({
          items: [],
          promoCode: null,
          promoDiscountPercent: 0,
          pricing: null,
          pricingError: null,
          isPricingLoading: false,
          cartNotice: null,
          cartNoticePending: false
        });
      },
      openDrawer: () => set({ isDrawerOpen: true }),
      closeDrawer: () => set({ isDrawerOpen: false, cartNotice: null, cartNoticePending: false })
    }),
    {
      name: "auraville-cart",
      partialize: (state): PersistedCartState => ({
        items: state.mode === "guest"
          ? state.items.map((item) => ({
              productId: item.productId,
              variantId: item.variantId,
              quantity: item.quantity,
              lastAddedAt: item.lastAddedAt
            }))
          : [],
        promoCode: state.promoCode,
        promoDiscountPercent: state.promoDiscountPercent,
        pendingAccountMergeId: state.mode === "guest" ? state.pendingAccountMergeId : null
      }),
      merge: (persisted, current): CartState => {
        const persistedState = persisted as Partial<PersistedCartState> | undefined;
        const normalizedItems = Array.isArray(persistedState?.items)
          ? persistedState.items
              .map((item) => normalizePersistedCartItem(item as Partial<CartItem>))
              .filter((item): item is CartItem => Boolean(item))
          : current.items;

        return {
          ...current,
          mode: "guest",
          accountCartUserId: null,
          pendingAccountMergeId: persistedState?.pendingAccountMergeId ?? null,
          isAccountCartSyncing: false,
          items: normalizedItems,
          promoCode: persistedState?.promoCode ?? current.promoCode,
          promoDiscountPercent: persistedState?.promoDiscountPercent ?? current.promoDiscountPercent
        };
      }
    }
  )
);

export function getCartSubtotal(items: CartItem[]) {
  return items.reduce((total, item) => total + item.unitPrice * item.quantity, 0);
}

export function getCartCount(items: CartItem[]) {
  return items.reduce((total, item) => total + item.quantity, 0);
}
