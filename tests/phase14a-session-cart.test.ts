import assert from "node:assert/strict";
import { test } from "node:test";
import { beginAuthContext, getAccessToken, request, setAccessToken } from "../services/api";
import { useAuthStore, type AuthUser } from "../stores/auth-store";
import { useCartStore, type CartPricingData } from "../stores/cart-store";
import type { CartItem } from "../types/product";

const realFetch = globalThis.fetch;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const user = (id: string): AuthUser => ({ id, email: id + "@example.invalid", name: null, phone: null, role: "USER" });
const item: CartItem = { productId: "p", variantId: "v", quantity: 1, slug: "p", name: "Product", image: "/test.png", variantLabel: "Pack", unitPrice: 10 };
const otherItem = { ...item, productId: "q" };
const price: CartPricingData = {
  items: [{ ...item, lineTotal: 10, available: true, stock: 20 }],
  summary: { originalSubtotal: 10, subtotal: 10, baseSavings: 0, promoCode: null, promoDiscount: 0,
    discountedSubtotal: 10, gst: 0, shipping: 99, total: 109, totalSavings: 0, freeShippingThreshold: 499, remainingForFreeShipping: 489 }
};
const result = (items: CartItem[]) => json({ data: { items } });
const cart = () => useCartStore.getState();
const auth = () => useAuthStore.getState();
const pathOf = (input: string | URL | Request) => new URL(String(input)).pathname;
const tick = () => new Promise<void>(resolve => setImmediate(resolve));

function gate() {
  let release!: (response: Response) => void;
  let arrived!: () => void;
  const started = new Promise<void>(resolve => { arrived = resolve; });
  const pending = new Promise<Response>(resolve => { release = resolve; });
  return { started, release, respond: () => { arrived(); return pending; } };
}

function reset() {
  beginAuthContext(null, null);
  cart().switchToGuestCart();
  useAuthStore.setState({ user: null, hasHydrated: false, isHydrating: false, sessionError: null });
  useCartStore.setState({ items: [], promoCode: null, pricing: null, pricingScope: null, pendingAccountMergeId: null });
}

test.afterEach(() => {
  reset();
  globalThis.fetch = realFetch;
});

test("bootstrap 503 and network failures stay unresolved; explicit retry publishes identity before cart", async () => {
  reset();
  const load = gate();
  let refreshes = 0;
  globalThis.fetch = async (url) => {
    if (pathOf(url) === "/cart/items") return load.respond();
    refreshes++;
    if (refreshes === 1) throw new TypeError("offline");
    if (refreshes === 2) return json({}, 503);
    return json({ data: { user: user("a"), accessToken: "a" } });
  };
  await auth().hydrateSession();
  assert.equal(auth().hasHydrated, false);
  assert.ok(auth().sessionError);
  await auth().hydrateSession();
  assert.equal(auth().hasHydrated, false);
  const verify = auth().hydrateSession();
  await load.started;
  await verify;
  assert.equal(auth().user?.id, "a");
  assert.equal(cart().accountCartReady, false);
  assert.equal(cart().isAccountCartSyncing, true);
  load.release(result([item]));
  await tick();
  assert.equal(cart().accountCartReady, true);
  assert.equal(refreshes, 3);
});

test("definitive failure clears the account without losing the guest cart", async () => {
  reset();
  useCartStore.setState({ items: [item] });
  globalThis.fetch = async () => json({ error: {} }, 401);
  await auth().hydrateSession();
  assert.equal(getAccessToken(), null);
  assert.equal(auth().hasHydrated, true);
  assert.equal(auth().sessionError, null);
  assert.deepEqual(cart().items, [item]);
});

test("logout during refresh discards the old token and does not activate the old cart", async () => {
  reset();
  const refresh = gate();
  const calls: string[] = [];
  globalThis.fetch = async url => {
    const path = pathOf(url);
    calls.push(path);
    if (path === "/auth/refresh") return refresh.respond();
    return json({ data: { ok: true } });
  };
  const hydrate = auth().hydrateSession();
  await refresh.started;
  const logout = auth().logout();
  assert.equal(auth().hasHydrated, true);
  assert.equal(auth().user, null);
  refresh.release(json({ data: { user: user("a"), accessToken: "a" } }));
  await Promise.all([hydrate, logout]);
  assert.equal(getAccessToken(), null);
  assert.deepEqual(calls, ["/auth/refresh", "/auth/logout"]);
});

test("a delayed unauthorized mutation is never retried as another account", async () => {
  reset();
  beginAuthContext("a", "a-old");
  const delayed = gate();
  let writes = 0;
  globalThis.fetch = async () => {
    writes++;
    return delayed.respond();
  };
  const old = request("/cart/items", { method: "PATCH" });
  await delayed.started;
  beginAuthContext("b", "b-new");
  delayed.release(json({}, 401));
  await assert.rejects(old, { code: "SESSION_CHANGED" });
  assert.equal(writes, 1);
  assert.equal(getAccessToken(), "b-new");
});

test("a different ID from refresh never retries an old request or publishes the replacement", async () => {
  reset();
  beginAuthContext("a", "a-old");
  let writes = 0;
  globalThis.fetch = async url => {
    if (pathOf(url) === "/auth/refresh") return json({ data: { user: user("b"), accessToken: "b" } });
    writes++;
    return json({}, 401);
  };
  await assert.rejects(request("/orders"), { code: "SESSION_IDENTITY_UNVERIFIED" });
  assert.equal(writes, 1);
  assert.equal(getAccessToken(), null);
  assert.ok(auth().sessionError);
});

test("late activation and deferred quantity mutations cannot cross owners", async () => {
  reset();
  const oldActivation = gate();
  const quantity = gate();
  const calls: string[] = [];
  globalThis.fetch = async (url, init) => {
    const who = new Headers(init?.headers).get("authorization");
    const path = pathOf(url);
    calls.push(path + ":" + init?.method + ":" + who);
    if (who === "Bearer a" && init?.method === "PATCH") return quantity.respond();
    if (who === "Bearer slow") return oldActivation.respond();
    return result([who === "Bearer a" ? item : otherItem]);
  };
  auth().completeAuth({ user: user("slow"), accessToken: "slow" });
  await oldActivation.started;
  auth().completeAuth({ user: user("a"), accessToken: "a" });
  await cart().activateAccountCart("a");
  oldActivation.release(result([{ ...item, quantity: 99 }]));
  await tick();
  assert.equal(cart().accountCartUserId, "a");
  assert.equal(cart().items[0]?.quantity, 1);
  cart().updateQuantity("p", "v", 2);
  await quantity.started;
  cart().updateQuantity("p", "v", 3);
  auth().completeAuth({ user: user("b"), accessToken: "b" });
  await cart().activateAccountCart("b");
  quantity.release(result([{ ...item, quantity: 2 }]));
  await tick();
  assert.deepEqual(cart().items.map(x => x.productId), ["q"]);
  assert.equal(calls.filter(call => call.includes(":PATCH:")).length, 1);
});

test("failed activation keeps the guest merge receipt for same-account idempotent retry", async () => {
  reset();
  useCartStore.setState({ items: [item] });
  const ids: string[] = [];
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    ids.push(body.mergeId);
    if (ids.length === 1) return json({}, 503);
    return result([item]);
  };
  auth().completeAuth({ user: user("a"), accessToken: "a" });
  await cart().activateAccountCart("a");
  assert.equal(cart().accountCartReady, false);
  assert.ok(cart().pendingAccountMergeId);
  await cart().retryAccountCart();
  assert.equal(cart().accountCartReady, true);
  assert.equal(ids.length, 2);
  assert.equal(ids[0], ids[1]);
  cart().switchToGuestCart();
  assert.deepEqual(cart().items, []);
});

test("coupon responses cannot survive removal, item changes, rapid replacement or account switching", async () => {
  reset();
  useCartStore.setState({ items: [item] });
  const held: ReturnType<typeof gate>[] = [];
  globalThis.fetch = async (url, init) => {
    const path = pathOf(url);
    if (path === "/cart/price") {
      const body = JSON.parse(String(init?.body));
      return json({ data: { ...price, summary: { ...price.summary, promoCode: body.promoCode ?? null } } });
    }
    if (path === "/cart/items" || path === "/cart/items/merge") return result([otherItem]);
    const entry = held.shift();
    assert.ok(entry);
    return entry.respond();
  };
  const coupon = (code: string) => json({ data: { code, discountType: "FLAT", discountValue: 1, message: "Applied" } });
  const hold = () => { const entry = gate(); held.push(entry); return entry; };
  const a = hold(), first = cart().applyPromoCode("A");
  await a.started;
  await cart().clearPromoCode();
  a.release(coupon("A"));
  assert.equal((await first).ok, false);
  assert.equal(cart().promoCode, null);
  const b = hold(), second = cart().applyPromoCode("B");
  await b.started;
  cart().updateQuantity("p", "v", 2);
  b.release(coupon("B"));
  assert.equal((await second).ok, false);
  useCartStore.setState({ items: [item] });
  const c = hold(), old = cart().applyPromoCode("C");
  await c.started;
  const d = hold(), latest = cart().applyPromoCode("D");
  await d.started;
  d.release(coupon("D"));
  assert.equal((await latest).ok, true);
  c.release(coupon("C"));
  assert.equal((await old).ok, false);
  assert.equal(cart().promoCode, "D");
  const e = hold(), stale = cart().applyPromoCode("E");
  await e.started;
  auth().completeAuth({ user: user("b"), accessToken: "b" });
  await cart().activateAccountCart("b");
  e.release(coupon("E"));
  assert.equal((await stale).ok, false);
  assert.notEqual(cart().promoCode, "E");
});

test("rapid quantity intents coalesce and a failed row restores without replacing another row", async () => {
  reset();
  const first = gate();
  let saved = [item, otherItem];
  const writes: number[] = [];
  let fail = false;
  globalThis.fetch = async (_url, init) => {
    if (init?.method !== "PATCH") return result(saved);
    const body = JSON.parse(String(init.body));
    const row = saved.find(x => x.productId === body.productId)!;
    writes.push(body.quantity);
    if (fail && body.productId === "p") return json({}, 409);
    saved = saved.map(x => x === row ? { ...row, quantity: body.quantity } : x);
    if (writes.length === 1) return first.respond();
    return result(saved);
  };
  setAccessToken("a");
  await cart().activateAccountCart("a");
  cart().updateQuantity("p", "v", 2);
  await first.started;
  cart().updateQuantity("p", "v", 3);
  cart().updateQuantity("p", "v", 4);
  cart().updateQuantity("p", "v", 5);
  assert.equal(cart().items.find(x => x.productId === "p")?.quantity, 5);
  first.release(result(saved));
  await tick();
  assert.deepEqual(writes, [2, 5]);
  assert.equal(cart().isAccountCartSyncing, false);
  fail = true;
  cart().updateQuantity("p", "v", 6);
  cart().updateQuantity("q", "v", 7);
  await tick();
  assert.deepEqual(cart().items.map(x => x.quantity), [5, 7]);
  assert.ok(cart().cartSyncError);
});
