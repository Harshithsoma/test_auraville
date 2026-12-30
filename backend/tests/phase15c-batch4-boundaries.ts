import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { Writable } from "node:stream";
import test from "node:test";
import sharp from "sharp";
import { z } from "zod";
import { BoundedRateStore } from "../src/middleware/rate-limit.middleware";
import { boundedArray } from "../src/utils/input-schema";
import contentUrls from "../src/utils/content-urls.cjs";
const { isContentImageUrl, isContentLinkUrl } = contentUrls;
import { escapeHtml } from "../src/utils/html";
import { confirmTestDatabase } from "./local-test-database";
import { fixtureAccessToken } from "./fixture-access-token";

test("collection precheck prevents element parsing above the limit", () => {
  let checked = 0;
  const schema = boundedArray(z.string().refine(() => { checked++; return true; }), 2);
  assert.equal(schema.safeParse(["a", "b", "c"]).success, false);
  assert.equal(checked, 0);
  assert.deepEqual(schema.parse(["a", "b"]), ["a", "b"]);
  assert.equal(checked, 2);
});

test("content policy preserves approved images and editorial links", () => {
  for (const url of ["/hero/shop.webp", "https://images.unsplash.com/photo-a?w=1",
    "https://res.cloudinary.com/example/image/upload/v1/p.webp"]) assert.equal(isContentImageUrl(url), true);
  assert.equal(isContentLinkUrl("https://www.instagram.com/p/fixture"), true);
  assert.equal(isContentLinkUrl("/shop?featured=true"), true);
  assert.equal(isContentImageUrl("https://example.invalid/photo.webp"), false);
  assert.equal(isContentImageUrl("https://res.cloudinary.com/example/video/upload/demo.mp4"), false);
  assert.equal(isContentLinkUrl("http://example.invalid/page"), false);
  assert.equal(isContentLinkUrl("https://example.invalid:8443/page"), false);
  assert.equal(isContentLinkUrl("//example.invalid/page"), false);
  assert.equal(escapeHtml('Tea & "Honey" <fruit>'), "Tea &amp; &quot;Honey&quot; &lt;fruit&gt;");
});

test("limiter preserves existing keys and shares a bounded overflow bucket", async () => {
  const store = new BoundedRateStore(2);
  store.windowMs = 60_000;
  await store.increment("a");
  await store.increment("b");
  assert.equal((await store.increment("c")).totalHits, 1);
  assert.equal((await store.increment("d")).totalHits, 2);
  assert.equal((await store.increment("a")).totalHits, 2);
  assert.equal(store.current.size, 3);
});

test("Batch 4 API boundaries on synthetic users and stub media", { timeout: 20_000 }, async t => {
  assert.equal(process.env.RUN_BATCH4_DB_TESTS, "1");
  await confirmTestDatabase(["auraville_phase13c_lab"]);
  const { prisma } = await import("../src/prisma/prisma.service");
  const { createApp } = await import("../src/app");
  const { cloudinary } = await import("../src/config/cloudinary");
  const prefix = "batch4-" + Date.now();
  const people = await Promise.all(["USER", "USER", "ADMIN"].map((role, index) => prisma.user.create({
    data: { email: prefix + "-" + index + "@example.invalid", role: role === "ADMIN" ? "ADMIN" : "USER" }
  })));
  const [owner, other, admin] = people;
  assert.ok(owner && other && admin);
  const [ownerToken, otherToken, adminToken] = await Promise.all(people.map(person => fixtureAccessToken(prisma, person)));
  const variant = await prisma.productVariant.findFirstOrThrow({ where: { isActive: true, stock: { gte: 2 }, product: { isActive: true } } });
  const item = { productId: variant.productId, variantId: variant.frontendVariantId, quantity: 1 };
  const originalUpload = cloudinary.uploader.upload_stream;
  const originalDestroy = cloudinary.uploader.destroy;
  let image: Buffer | undefined;
  let destroyed = "";
  let tagged = false;
  const originalResource = cloudinary.api.resource;
  cloudinary.api.resource = (async (id: string) => ({ public_id: id, tags: tagged ? ["auraville_managed_v1"] : [] })) as typeof originalResource;
  cloudinary.uploader.upload_stream = ((options: { public_id: string }, callback: (error: null, result: object) => void) =>
    new Writable({
      write(chunk: Buffer, _encoding, next) { image = chunk; next(); },
      final(next) { callback(null, { url: "https://example.invalid/a.png", secure_url: "https://example.invalid/a.png",
        public_id: options.public_id }); next(); }
    })) as unknown as typeof originalUpload;
  cloudinary.uploader.destroy = (async (id: string) => {
    destroyed = id;
    return { result: "ok" };
  }) as typeof originalDestroy;
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const api = "http://127.0.0.1:" + address.port;
  async function call(path: string, body?: unknown, token?: string, method = "POST") {
    const response = await fetch(api + path, { method, headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: "Bearer " + token } : {})
    }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() };
  }
  try {
    await t.test("collection, quantity, parser and catalog limits return safe errors", async () => {
      const r = await call("/cart/price", { items: Array.from({ length: 51 }, () => ({})) });
      assert.equal(r.status, 400);
      for (const quantity of [0, -1, 1.5, true, [1], 1000]) {
        assert.equal((await call("/cart/price", { items: [{ ...item, quantity }] })).status, 400);
      }
      assert.equal((await call("/cart/price", { items: [item, item] })).body.error.code, "DUPLICATE_CART_ITEM");
      const price = await call("/cart/price", { items: [{ ...item, quantity: "1", unitPrice: 0 }], shipping: 0, total: 0 });
      assert.equal(price.status, 200);
      assert.equal(price.body.data.items[0].unitPrice, variant.price);
      assert.equal((await call("/coupons/validate", { code: "T".repeat(65), items: [item] })).status, 400);
      assert.equal((await call("/checkout/orders", { items: [item, item], customer: {
        name: "Fixture Shopper", email: "fixture@example.invalid", phone: "9000000000"
      }, shippingAddress: { addressLine1: "Fixture lane", city: "Chennai", state: "Tamil Nadu", pincode: "600001" } })).status, 400);
      assert.equal((await call("/products?page=10001", undefined, undefined, "GET")).status, 400);
      assert.equal((await call("/catalog/search?search=" + "a".repeat(81), undefined, undefined, "GET")).status, 400);
      const malformed = await fetch(api + "/cart/price", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"items":' });
      assert.equal(malformed.status, 400);
      assert.equal((await malformed.json()).error.code, "INVALID_BODY");
      const oversized = await fetch(api + "/cart/price", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: [], data: "a".repeat(1024 * 1024) }) });
      assert.equal(oversized.status, 413);
    });
    await t.test("independent accounts, protected properties and admin scope", async () => {
      const addressData = { fullName: "Fixture Recipient", phone: "9000000000", addressLine1: "Fixture Lane",
        city: "Chennai", state: "Tamil Nadu", pincode: "600001", userId: other.id };
      const added = await call("/account/addresses", addressData, ownerToken);
      assert.equal(added.status, 201);
      const row = await prisma.userAddress.findFirstOrThrow({ where: { userId: owner.id } });
      assert.equal((await call("/account/addresses/" + row.id, { city: "Mumbai" }, otherToken, "PATCH")).status, 404);
      assert.equal((await prisma.userAddress.findUniqueOrThrow({ where: { id: row.id } })).city, "Chennai");
      assert.equal((await call("/cart/items", { ...item, userId: other.id }, ownerToken)).status, 200);
      assert.equal(await prisma.userCartItem.count({ where: { userId: other.id } }), 0);
      assert.equal((await call("/admin/products/" + variant.productId + "/variants/" + variant.frontendVariantId,
        { stock: 0 }, ownerToken, "PATCH")).status, 403);
      assert.equal((await call("/admin/products/" + variant.productId + "/variants/" + variant.frontendVariantId,
        { stock: 2147483648 }, adminToken, "PATCH")).status, 400);
      assert.equal((await prisma.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).stock, variant.stock);
      assert.equal((await call("/reviews", { rating: true, subject: "Fixture", body: "Fixture" }, ownerToken)).status, 400);
      assert.equal((await call("/orders/unknown-fixture", undefined, ownerToken, "GET")).status, 404);
      assert.equal((await call("/admin/homepage/hero", { metadata: { slides: [{ imageUrl: "https://example.invalid/a.png" }] } },
        adminToken, "PATCH")).status, 400);
    });
    await t.test("raster decode, dimensions, stripping metadata and managed deletion", async () => {
      const valid = await sharp({ create: { width: 5, height: 4, channels: 3, background: "#123456" } })
        .withExif({ IFD0: { Artist: "Synthetic fixture" } }).png().toBuffer();
      const tooWide = await sharp({ create: { width: 6001, height: 1, channels: 3, background: "#123456" } }).png().toBuffer();
      async function upload(buf: Buffer, token = adminToken) {
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(buf)], { type: "image/png" }), "fixture.png");
        const result = await fetch(api + "/admin/uploads/image", {
          method: "POST", body: form, headers: { Authorization: "Bearer " + token }
        });
        return { status: result.status, body: await result.json() };
      }
      assert.equal((await upload(valid, ownerToken)).status, 403);
      assert.equal((await upload(Buffer.from("not an image"))).body.error.code, "INVALID_FILE_TYPE");
      assert.equal((await upload(valid.subarray(0, 24))).body.error.code, "INVALID_IMAGE");
      assert.equal((await upload(tooWide)).body.error.code, "INVALID_IMAGE");
      assert.equal(image, undefined);
      const good = await upload(valid);
      assert.equal(good.status, 201);
      assert.ok(image);
      const decoded = await sharp(image).metadata();
      assert.equal(decoded.width, 5);
      assert.equal(decoded.exif, undefined);
      assert.equal((await call("/admin/uploads/image", { publicId: "legacy/example" }, adminToken, "DELETE")).status, 400);
      assert.equal(destroyed, "");
      assert.equal((await call("/admin/uploads/image", { publicId: good.body.data.publicId }, adminToken, "DELETE")).status, 400);
      assert.equal(destroyed, "");
      tagged = true;
      assert.equal((await call("/admin/uploads/image", { publicId: good.body.data.publicId }, adminToken, "DELETE")).status, 200);
      assert.equal(destroyed, good.body.data.publicId);
    });
    await t.test("one email-link confirmation commits even when two requests overlap", async () => {
      const orderId = prefix + "-delivered";
      const providerId = "order_" + orderId;
      const product = await prisma.product.findUniqueOrThrow({ where: { id: item.productId } });
      await prisma.order.create({ data: {
        id: orderId, userId: owner.id, email: owner.email!, name: "Synthetic buyer", phone: "9000000000",
        addressLine1: "Fixture address", city: "Chennai", pincode: "600001",
        originalSubtotal: 300, subtotal: 300, baseSavings: 0, couponDiscount: 0, gst: 0, shipping: 0, total: 300,
        razorpayOrderId: providerId, status: "delivered", fulfillmentStage: "delivered",
        payment: { create: { status: "paid", amount: 30000, currency: "INR", razorpayOrderId: providerId,
          razorpayPaymentId: "pay_" + orderId, razorpaySignature: "synthetic" } },
        items: { create: { productId: item.productId, variantDbId: variant.id, variantId: item.variantId,
          slug: product.slug, name: product.name, image: product.image, variantLabel: variant.label,
          unitPrice: 300, quantity: 1, lineTotal: 300 } }
      } });
      const orderItem = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
      const token = "fixture-" + orderId;
      const link = await prisma.reviewRequestToken.create({ data: {
        orderId, tokenHash: createHash("sha256").update(token).digest("hex"), userId: owner.id,
        productId: item.productId, orderItemId: orderItem.id, email: owner.email!, expiresAt: new Date(Date.now() + 60_000)
      } });
      const [first, second] = await Promise.all([4, 5].map(rating => call("/reviews/verified/from-link", { token, rating })));
      assert.deepEqual([first?.status, second?.status], [200, 200]);
      assert.equal(first?.body.data.reviewId, second?.body.data.reviewId);
      assert.equal([first, second].filter(result => result?.body.data.message.startsWith("Rating saved.")).length, 1);
      const saved = await prisma.review.findUniqueOrThrow({ where: { id: first?.body.data.reviewId } });
      assert.equal(await prisma.review.count({ where: { productId: item.productId, userId: owner.id } }), 1);
      assert.equal((await prisma.reviewRequestToken.findUniqueOrThrow({ where: { id: link.id } })).suggestedRating, saved.rating);
      assert.equal((await call("/reviews/verified/text", { reviewId: saved.id, subject: "Fixture" }, otherToken, "PATCH")).status, 404);
      await prisma.review.delete({ where: { id: saved.id } });
      // Restore the pre-test aggregate after removing this synthetic review.
      await prisma.product.update({ where: { id: product.id }, data: { rating: product.rating, reviewCount: product.reviewCount } });
    });
    await t.test("local rate limits do not key on forwarded headers", async () => {
      const responses = await Promise.all(Array.from({ length: 21 }, (_, i) => fetch(api + "/reviews/verified/from-link", {
        method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": "192.0.2." + (i + 1) },
        body: "{}"
      })));
      assert.ok(responses.some(response => response.status === 429 && response.headers.has("retry-after")));
      await Promise.all(responses.map(response => response.arrayBuffer()));
    });
  } finally {
    cloudinary.uploader.upload_stream = originalUpload;
    cloudinary.uploader.destroy = originalDestroy;
    cloudinary.api.resource = originalResource;
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await prisma.order.deleteMany({ where: { id: prefix + "-delivered" } });
    await prisma.user.deleteMany({ where: { id: { in: people.map(person => person.id) } } });
    await prisma.$disconnect();
  }
});
