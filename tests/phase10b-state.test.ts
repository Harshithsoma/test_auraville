import assert from "node:assert/strict";
import { test } from "node:test";
import { request, setAccessToken } from "../services/api";
import { useCartStore, type CartPricingData } from "../stores/cart-store";
import { deriveOrderDisplayState } from "../lib/order-display-status";
import type { CartItem } from "../types/product";

const originalFetch = globalThis.fetch;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json" }
});
const item: CartItem = {
  productId: "audit-product", variantId: "audit-variant", quantity: 1,
  slug: "audit-product", name: "Audit product", image: "/audit.png",
  variantLabel: "Pack of 1", unitPrice: 100
};
const snapshot: CartPricingData = {
  items: [{ ...item, compareAtUnitPrice: 100, lineTotal: 100, available: true, stock: 10 }],
  summary: { originalSubtotal: 100, subtotal: 100, baseSavings: 0, promoCode: null,
    promoDiscount: 0, discountedSubtotal: 100, gst: 0, shipping: 99, total: 199,
    totalSavings: 0, freeShippingThreshold: 499, remainingForFreeShipping: 399 }
};

function delayedPrice() {
  let resolve!: (response: Response) => void;
  globalThis.fetch = () => new Promise<Response>((done) => { resolve = done; });
  return () => resolve(json({ data: snapshot }));
}

function resetCart() {
  useCartStore.setState({ items: [item], mode: "guest", accountCartUserId: null,
    pricing: null, promoCode: null, pricingError: null, isPricingLoading: false });
}

test("late pricing cannot restore an emptied cart or coupon", async () => {
  resetCart();
  const finish = delayedPrice();
  try {
    const pending = useCartStore.getState().syncPricing();
    await useCartStore.getState().clearCart();
    await useCartStore.getState().syncPricing();
    finish();
    await pending;
    assert.equal(useCartStore.getState().pricing, null);
    assert.equal(useCartStore.getState().promoCode, null);
  } finally { globalThis.fetch = originalFetch; }
});

test("pricing from the previous account cannot cross a session switch", async () => {
  resetCart();
  useCartStore.setState({ mode: "account", accountCartUserId: "customer-a" });
  const finish = delayedPrice();
  try {
    const pending = useCartStore.getState().syncPricing();
    useCartStore.setState({ accountCartUserId: "customer-b" });
    finish();
    await pending;
    assert.equal(useCartStore.getState().pricing, null);
  } finally { globalThis.fetch = originalFetch; }
});

test("existing authoritative pricing remains while a quantity update resolves", async () => {
  resetCart();
  useCartStore.setState({ pricing: snapshot, items: [{ ...item, quantity: 2 }] });
  const finish = delayedPrice();
  try {
    const pending = useCartStore.getState().syncPricing();
    assert.equal(useCartStore.getState().pricing, snapshot);
    finish();
    await pending;
  } finally { globalThis.fetch = originalFetch; }
});

test("a delayed 401 reuses an access token refreshed by another request", async () => {
  let refreshes = 0;
  let finishSlow!: () => void;
  setAccessToken("expired");
  globalThis.fetch = async (url, options) => {
    if (String(url).endsWith("/auth/refresh")) {
      refreshes += 1;
      return json({ data: { accessToken: `fresh-${refreshes}`, user: {} } });
    }
    if (new Headers(options?.headers).get("Authorization") === "Bearer expired") {
      if (String(url).endsWith("/slow")) {
        return new Promise<Response>((resolve) => { finishSlow = () => resolve(json({}, 401)); });
      }
      return json({}, 401);
    }
    return json({ ok: true });
  };
  try {
    const slow = request("/slow");
    await request("/fast");
    finishSlow();
    await slow;
    assert.equal(refreshes, 1);
  } finally { globalThis.fetch = originalFetch; setAccessToken(null); }
});

test("payment and fulfillment status precedence is consistent", () => {
  const cases = [
    ["pending", "created", "Payment Pending"], ["payment_failed", "failed", "Payment Failed"],
    ["confirmed", "paid", "Order Placed"], ["packed", "paid", "Processing"],
    ["shipped", "paid", "Shipped"], ["out_for_delivery", "paid", "Out for Delivery"],
    ["delivered", "paid", "Delivered"], ["cancelled", "paid", "Cancelled"],
    ["cancelled", "refunded", "Refunded"], ["delivered", null, "Payment not recorded"],
    ["delivered", "created", "Payment Pending"], ["delivered", "failed", "Payment Failed"]
  ] as const;
  for (const [orderStatus, paymentStatus, label] of cases) {
    assert.equal(deriveOrderDisplayState({ orderStatus, paymentStatus }).label, label);
  }
});

test("guest pricing is revalidated after an unchanged account-cart merge", async () => {
  resetCart();
  let pricingRequests = 0;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/cart/price")) {
      pricingRequests += 1;
      return json({ data: snapshot });
    }
    return json({ data: { items: [{ ...item, createdAt: "2026-01-01", updatedAt: "2026-01-01" }] } });
  };
  try {
    await useCartStore.getState().syncPricing();
    assert.ok(useCartStore.getState().pricing);
    await useCartStore.getState().activateAccountCart("customer-a");
    assert.equal(useCartStore.getState().pricing, null);
    await useCartStore.getState().syncPricing();
    assert.equal(pricingRequests, 2);
    assert.equal(useCartStore.getState().pricingScope, "account:customer-a");
  } finally { globalThis.fetch = originalFetch; }
});

test("an account switch does not deduplicate against a guest pricing request", async () => {
  resetCart();
  const responses: Array<(response: Response) => void> = [];
  globalThis.fetch = () => new Promise<Response>((resolve) => responses.push(resolve));
  try {
    const guest = useCartStore.getState().syncPricing();
    useCartStore.setState({ mode: "account", accountCartUserId: "customer-a" });
    const account = useCartStore.getState().syncPricing();
    assert.equal(responses.length, 2);
    responses[1](json({ data: snapshot }));
    await account;
    responses[0](json({ data: { ...snapshot, summary: { ...snapshot.summary, total: 999 } } }));
    await guest;
    assert.equal(useCartStore.getState().pricingScope, "account:customer-a");
    assert.equal(useCartStore.getState().pricing?.summary.total, snapshot.summary.total);
  } finally { globalThis.fetch = originalFetch; }
});
