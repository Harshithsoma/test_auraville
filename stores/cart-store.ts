"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { ApiError, commerceApi, getAuthContext } from "@/services/api";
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
  accountCartReady: boolean;
  cartSyncError: string | null;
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
  retryAccountCart: () => Promise<void>;
  switchToGuestCart: () => void;
  pushCartNotice: (message: string) => void;
  consumeCartNotice: () => void;
  clearCart: () => Promise<void>;
  reconcileCheckoutCart: (context: { userId: string | null; items: PersistedCartItem[]; promoCode: string | null }, isCurrent: () => boolean) => Promise<boolean>;
  openDrawer: () => void;
  closeDrawer: () => void;
};

type PersistedCartItem = Pick<CartItem, "productId" | "variantId" | "quantity" | "lastAddedAt">;

type PersistedCartState = {
  items: PersistedCartItem[];
  promoCode: string | null;
  promoDiscountPercent: number;
  pendingAccountMergeId?: string | null;
  pendingMergeOwner?: string | null;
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

export function pricingMatchesCart(pricing: CartPricingData | null, items: CartItem[], promoCode: string | null): boolean {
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
    promoCode: response.data.items.length === 0 ? null : state.promoCode,
    promoDiscountPercent: response.data.items.length === 0 ? 0 : state.promoDiscountPercent
  }));
}

type CartContext = { auth: number; generation: number; userId: string | null; mode: CartMode };
type GuestCart = { items: CartItem[]; promoCode: string | null; promoDiscountPercent: number; mergeId: string | null; mergeOwner: string | null };
let cartGeneration = 0;
let couponAttempt = 0;
let guestBackup: GuestCart | null = null;
let pendingMergeOwner: string | null = null;
let blockedCartWrites = false;
let activation: { context: CartContext; promise: Promise<void> } | null = null;

function getCartContext(state = useCartStore.getState()): CartContext {
  return { auth: getAuthContext(), generation: cartGeneration, userId: state.accountCartUserId, mode: state.mode };
}

function isCurrentCart(context: CartContext): boolean {
  const current = getCartContext();
  return context.auth === current.auth && context.generation === current.generation &&
    context.userId === current.userId && context.mode === current.mode;
}

function advanceCartContext() {
  cartGeneration++;
  couponAttempt++;
  syncPricingRequestId++;
  inFlightPricingKey = null;
  inFlightPricingPromise = null;
  activation = null;
  blockedCartWrites = false;
}

function canEditCart(state: CartState): boolean {
  return state.mode === "guest" || (state.accountCartReady && !blockedCartWrites);
}

type AccountWrite = {
  context: CartContext;
  kind: "quantity" | "other";
  started: boolean;
  request: () => Promise<AccountCartResponse>;
  optimistic: CartItem | undefined;
  promise: Promise<void>;
};
const accountMutationQueues = new Map<string, AccountWrite>();

function pendingAccountWrites(context: CartContext) {
  return [...accountMutationQueues.values()].filter(entry =>
    entry.context.generation === context.generation && entry.context.auth === context.auth && entry.context.userId === context.userId);
}

async function waitForAccountCartMutations(context: CartContext) {
  while (isCurrentCart(context)) {
    const pending = pendingAccountWrites(context);
    if (!pending.length) break;
    await Promise.all(pending.map(entry => entry.promise));
  }
}

function enqueueAccountCartMutation(
  productId: string,
  variantId: string,
  request: () => Promise<AccountCartResponse>,
  fallbackMessage: string,
  kind: AccountWrite["kind"] = "other"
): void {
  const state = useCartStore.getState();
  if (state.mode !== "account" || !state.accountCartReady) return;
  const context = getCartContext(state);
  const key = `${productId}:${variantId}`;
  const queueKey = context.generation + ":" + context.auth + ":" + key;
  const optimistic = state.items.find(item => itemKey(item) === key);
  const prior = accountMutationQueues.get(queueKey);
  if (prior && !prior.started && prior.kind === "quantity" && kind === "quantity") {
    prior.request = request;
    prior.optimistic = optimistic;
    return;
  }

  const entry: AccountWrite = { context, kind, started: false, request, optimistic, promise: Promise.resolve() };
  const isLatest = () => isCurrentCart(context) && accountMutationQueues.get(queueKey) === entry &&
    useCartStore.getState().items.find(item => itemKey(item) === key) === entry.optimistic;

  function reconcileRow(response: AccountCartResponse) {
    if (!isLatest()) return;
    const current = useCartStore.getState();
    const stored = response.data.items.find(item => itemKey(item) === key);
    if (stored?.quantity === entry.optimistic?.quantity) return;
    const next = stored ? accountItemsToCartItems([stored], current.items)[0] : undefined;
    const items = current.items.filter(item => itemKey(item) !== key);
    const index = current.items.findIndex(item => itemKey(item) === key);
    if (next) items.splice(index < 0 ? items.length : index, 0, next);
    useCartStore.setState({ items });
  }

  entry.promise = (prior?.promise ?? Promise.resolve()).then(async () => {
    entry.started = true;
    if (!isCurrentCart(context)) return;
    try {
      reconcileRow(await entry.request());
    } catch (error) {
      if (!isLatest()) return;
      const message = error instanceof ApiError ? error.message : fallbackMessage;
      try {
        reconcileRow(await commerceApi.cart.items<AccountCartResponse>());
        if (isCurrentCart(context) && accountMutationQueues.get(queueKey) === entry) useCartStore.setState({ cartSyncError: message });
      } catch {
        if (isLatest()) useCartStore.setState({ accountCartReady: false, cartSyncError: "Could not confirm your saved cart. Retry to reload it." });
      }
    }
  }).finally(() => {
    if (accountMutationQueues.get(queueKey) === entry) accountMutationQueues.delete(queueKey);
    if (isCurrentCart(context)) {
      useCartStore.setState({ isAccountCartSyncing: blockedCartWrites || pendingAccountWrites(context).length > 0 });
    }
  });
  accountMutationQueues.set(queueKey, entry);
  useCartStore.setState({ isAccountCartSyncing: true, cartSyncError: null });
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
      accountCartReady: true,
      cartSyncError: null,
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
        if (!canEditCart(get())) return;
        const before = get().items;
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

        if (get().items === before) return;
        enqueueAccountCartMutation(
          item.productId, item.variantId,
          () => commerceApi.cart.addItem<AccountCartResponse, CartIdentityItem>(toCartIdentityItem(item)),
          "Unable to update account cart right now."
        );
      },
      removeItem: (productId, variantId) => {
        if (!canEditCart(get()) || !get().items.some(item => item.productId === productId && item.variantId === variantId)) return;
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

        enqueueAccountCartMutation(
          productId, variantId,
          () => commerceApi.cart.removeItem<AccountCartResponse, { productId: string; variantId: string }>({ productId, variantId }),
          "Unable to remove item from account cart right now."
        );
      },
      updateQuantity: (productId, variantId, quantity) => {
        if (!canEditCart(get()) || !Number.isInteger(quantity)) return;
        let changed = false;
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
          if (!itemToUpdate || nextQuantity === itemToUpdate.quantity) return state;
          changed = true;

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

        if (!changed) return;
        enqueueAccountCartMutation(
          productId, variantId,
          () => commerceApi.cart.updateItem<AccountCartResponse, CartIdentityItem>({
            productId,
            variantId,
            quantity: nextQuantityForServer
          }),
          "Unable to update account cart quantity right now.",
          "quantity"
        );
      },
      applyPromoCode: async (code) => {
        const state = get();
        const { items } = state;
        const context = getCartContext(state);
        const attempt = ++couponAttempt;
        const isCurrent = () => isCurrentCart(context) && attempt === couponAttempt && get().items === items;
        const normalizedCode = code.trim().toUpperCase();

        if (!normalizedCode) {
          return { ok: false, message: "Invalid promo code" };
        }

        if (!canEditCart(state)) return { ok: false, message: "Wait for your saved cart before applying a coupon." };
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

          if (!isCurrent()) return { ok: false, message: "Your cart changed. Apply the coupon again if needed." };
          set({
            promoCode: response.data.code,
            promoDiscountPercent:
              response.data.discountType === "PERCENT" ? response.data.discountValue : 0,
            pricingError: null
          });
          await get().syncPricing();
          if (!isCurrent() || get().promoCode !== response.data.code || get().pricingError) {
            return { ok: false, message: "Your cart changed or the coupon price could not be confirmed. Check the current totals." };
          }
          return { ok: true, message: response.data.message };
        } catch (error) {
          if (!isCurrent()) return { ok: false, message: "Your cart changed. Apply the coupon again if needed." };
          if (error instanceof ApiError) {
            return { ok: false, message: error.message };
          }
          return { ok: false, message: "Unable to validate promo code right now." };
        }
      },
      clearPromoCode: async () => {
        couponAttempt++;
        set({
          promoCode: null,
          promoDiscountPercent: 0,
          pricingError: null
        });
        await get().syncPricing();
      },
      syncPricing: async () => {
        const state = get();
        if (!state.accountCartReady) return;
        const context = getCartContext(state);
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
        const pricingKey = context.generation + ":" + context.auth + ":" + pricingScope + ":" + getPricingKey(state.items, state.promoCode);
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
              !isCurrentCart(context) ||
              pricingKey !== context.generation + ":" + context.auth + ":" + pricingScope + ":" + getPricingKey(get().items, get().promoCode)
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
              !isCurrentCart(context) ||
              pricingKey !== context.generation + ":" + context.auth + ":" + pricingScope + ":" + getPricingKey(get().items, get().promoCode)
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
                pricingError: error.message,
                isPricingLoading: false
              });
              return;
            }

            set({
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
      activateAccountCart: (userId) => {
        const state = get();
        const sameAccount = state.mode === "account" && state.accountCartUserId === userId;
        if (sameAccount && activation && isCurrentCart(activation.context)) return activation.promise;
        if (sameAccount && state.accountCartReady) return Promise.resolve();

        if (!sameAccount) {
          if (state.mode === "guest" && state.items.length > 0) {
            guestBackup = {
              items: state.items, promoCode: state.promoCode, promoDiscountPercent: state.promoDiscountPercent,
              mergeId: state.pendingAccountMergeId, mergeOwner: pendingMergeOwner
            };
          }
          advanceCartContext();
          set({
            mode: "account", accountCartUserId: userId, items: [], accountCartReady: false, isAccountCartSyncing: true,
            pricing: null, pricingScope: null, isPricingLoading: false, promoCode: null, promoDiscountPercent: 0,
            pricingError: null, cartSyncError: null, cartNotice: null, cartNoticePending: false
          });
        }

        const context = getCartContext();
        const guest = guestBackup && (!guestBackup.mergeOwner || guestBackup.mergeOwner === userId) ? guestBackup : null;
        if (guest && guest.items.length) {
          guest.mergeOwner = userId;
          guest.mergeId ??= createMergeId();
        }
        set({ isAccountCartSyncing: true, cartSyncError: null, pendingAccountMergeId: guest?.mergeId ?? null });
        const promise = (async () => {
          try {
            const response = guest?.mergeId
              ? await commerceApi.cart.mergeItems<AccountCartResponse, { mergeId: string; items: CartIdentityItem[] }>({
                  mergeId: guest.mergeId, items: guest.items.map(toCartIdentityItem)
                })
              : await commerceApi.cart.items<AccountCartResponse>();
            if (!isCurrentCart(context)) return;
            if (guest === guestBackup) guestBackup = null;
            const items = accountItemsToCartItems(response.data.items, guest?.items ?? get().items);
            set({
              items, pendingAccountMergeId: null, accountCartReady: true, isAccountCartSyncing: false,
              promoCode: items.length > 0 ? guest?.promoCode ?? get().promoCode : null,
              promoDiscountPercent: items.length > 0 ? guest?.promoDiscountPercent ?? get().promoDiscountPercent : 0
            });
          } catch {
            if (isCurrentCart(context)) set({
              isAccountCartSyncing: false, accountCartReady: false,
              cartSyncError: "Unable to load your saved cart. Please retry."
            });
          }
        })().finally(() => {
          if (activation?.context === context) activation = null;
        });
        activation = { context, promise };
        return promise;
      },
      retryAccountCart: async () => {
        const state = get();
        if (!state.accountCartUserId) return;
        const context = getCartContext(state);
        await waitForAccountCartMutations(context);
        if (isCurrentCart(context)) await get().activateAccountCart(state.accountCartUserId);
      },
      switchToGuestCart: () => {
        const state = get();
        const guest = state.mode === "guest" ? {
          items: state.items, promoCode: state.promoCode, promoDiscountPercent: state.promoDiscountPercent,
          mergeId: state.pendingAccountMergeId, mergeOwner: pendingMergeOwner
        } : guestBackup;
        advanceCartContext();
        guestBackup = null;
        pendingMergeOwner = guest?.mergeOwner ?? null;
        set({
          mode: "guest", accountCartUserId: null, accountCartReady: true, isAccountCartSyncing: false,
          pendingAccountMergeId: guest?.mergeId ?? null, items: guest?.items ?? [],
          promoCode: guest?.promoCode ?? null, promoDiscountPercent: guest?.promoDiscountPercent ?? 0,
          pricing: state.mode === "guest" ? state.pricing : null, pricingScope: state.mode === "guest" ? state.pricingScope : null,
          pricingError: null, cartSyncError: null, isPricingLoading: false,
          cartNotice: null, cartNoticePending: false
        });
      },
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
      reconcileCheckoutCart: async (checkout, isCurrent) => {
        const context = getCartContext();
        const matches = () => {
          const state = get();
          return isCurrent() && isCurrentCart(context) && state.accountCartReady && !state.isAccountCartSyncing && (
            checkout.userId === null ? state.mode === "guest" : state.mode === "account" && state.accountCartUserId === checkout.userId
          );
        };
        if (!matches()) return false;
        if (checkout.userId !== null) {
          const previousItems = get().items;
          const response = await commerceApi.cart.items<AccountCartResponse>();
          if (!matches() || get().items !== previousItems) return false;
          applyAccountCartResponse(response);
          return true;
        }

        const purchased = new Map(checkout.items.map(item => [itemKey(item), item]));
        set(state => {
          const items = state.items.filter(item => {
            const original = purchased.get(itemKey(item));
            return !original || original.quantity !== item.quantity || original.lastAddedAt !== item.lastAddedAt;
          });
          if (items.length === state.items.length) return state;
          const clearPromo = items.length === 0 && state.promoCode === checkout.promoCode;
          return {
            items,
            pricing: null,
            pricingError: null,
            promoCode: clearPromo ? null : state.promoCode,
            promoDiscountPercent: clearPromo ? 0 : state.promoDiscountPercent
          };
        });
        return true;
      },
      clearCart: async () => {
        const context = getCartContext();
        if (!canEditCart(get())) return;
        couponAttempt++;
        if (context.mode === "account") {
          blockedCartWrites = true;
          set({ isAccountCartSyncing: true });
          try {
            await waitForAccountCartMutations(context);
            if (!isCurrentCart(context)) return;
            const response = await commerceApi.cart.clearItems<AccountCartResponse>();
            if (isCurrentCart(context)) applyAccountCartResponse(response);
          } finally {
            if (isCurrentCart(context)) {
              blockedCartWrites = false;
              set({ isAccountCartSyncing: false });
            }
          }
          return;
        }

        set({
          items: [], promoCode: null, promoDiscountPercent: 0, pricing: null, pricingError: null,
          isPricingLoading: false, cartNotice: null, cartNoticePending: false
        });
      },
      openDrawer: () => set({ isDrawerOpen: true }),
      closeDrawer: () => set({ isDrawerOpen: false, cartNotice: null, cartNoticePending: false })
    }),
    {
      name: "auraville-cart",
      partialize: (state): PersistedCartState => {
        const guest = state.mode === "guest" ? state : guestBackup;
        return {
          items: (guest?.items ?? []).map(({ productId, variantId, quantity, lastAddedAt }) => ({ productId, variantId, quantity, lastAddedAt })),
          promoCode: guest?.promoCode ?? null,
          promoDiscountPercent: guest?.promoDiscountPercent ?? 0,
          pendingAccountMergeId: state.mode === "guest" ? state.pendingAccountMergeId : guestBackup?.mergeId ?? null,
          pendingMergeOwner: state.mode === "guest" ? pendingMergeOwner : guestBackup?.mergeOwner ?? null
        };
      },
      merge: (persisted, current): CartState => {
        const persistedState = persisted as Partial<PersistedCartState> | undefined;
        const normalizedItems = Array.isArray(persistedState?.items)
          ? persistedState.items
              .map((item) => normalizePersistedCartItem(item as Partial<CartItem>))
              .filter((item): item is CartItem => Boolean(item))
          : current.items;

        pendingMergeOwner = persistedState?.pendingMergeOwner ?? null;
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
