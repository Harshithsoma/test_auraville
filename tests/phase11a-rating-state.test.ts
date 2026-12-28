import assert from "node:assert/strict";
import { test } from "node:test";
import { useAuthStore } from "../stores/auth-store";
import { productRatingKey, selectProductRating, useProductRatingStore } from "../stores/product-rating-store";

const userId = "phase11-test-user";
const target = { orderId: "delivered-one", orderItemId: "item-one", productId: "product" };
const key = productRatingKey(userId, target.productId);

function response(reviewId: string) {
  return Response.json({ data: { reviewId, message: "Rating saved" } });
}

test("rapid selections coalesce to the latest rating across orders for the same product", async () => {
  const originalFetch = globalThis.fetch;
  const originalUser = useAuthStore.getState().user;
  useAuthStore.setState({ user: { id: userId, email: "fixture@example.invalid", name: null, phone: null, role: "USER" } });
  const requests: { rating: number; orderId: string; respond: (res: Response) => void }[] = [];
  globalThis.fetch = async (_url, options) => new Promise((respond) => {
    const { rating, orderId } = JSON.parse(String(options?.body));
    requests.push({ rating, orderId, respond });
  });
  const entry = () => useProductRatingStore.getState().entries[key];
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

  try {
    const first = selectProductRating(userId, target, 3, null);
    const repeatPurchase = { ...target, orderId: "delivered-two", orderItemId: "item-two" };
    await selectProductRating(userId, target, 4, null);
    await selectProductRating(userId, repeatPurchase, 5, null);
    assert.equal(entry()?.desired, 5);
    assert.equal(entry()?.confirmed, null);
    assert.deepEqual(requests.map((request) => request.rating), [3]);
    requests[0].respond(response("canonical"));
    await flush();
    assert.equal(entry()?.confirmed?.rating, 3);
    assert.equal(entry()?.desired, 5);
    assert.equal(entry()?.saved, false);
    assert.equal(requests[1]?.orderId, "delivered-two");
    requests[1].respond(response("canonical"));
    await first;
    assert.equal(entry()?.confirmed?.rating, 5);
    assert.equal(entry()?.saved, true);

    const failing = selectProductRating(userId, target, 2, null);
    assert.equal(entry()?.desired, 2);
    requests[2].respond(Response.json({ error: { message: "Try again" } }, { status: 503 }));
    await failing;
    assert.equal(entry()?.desired, null);
    assert.equal(entry()?.confirmed?.rating, 5);
    assert.equal(entry()?.retryRating, 2);
    assert.equal(entry()?.saved, false);

    const retry = selectProductRating(userId, target, 2, null);
    requests[3].respond(response("canonical"));
    await retry;
    assert.equal(entry()?.confirmed?.rating, 2);
    assert.deepEqual(requests.map((request) => request.rating), [3, 5, 2, 2]);
  } finally {
    globalThis.fetch = originalFetch;
    useAuthStore.setState({ user: originalUser });
    useProductRatingStore.setState({ entries: {} });
  }
});
