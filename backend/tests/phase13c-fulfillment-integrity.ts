import { fixtureAccessToken } from "./fixture-access-token";
import assert from "node:assert/strict";
import { confirmTestDatabase } from "./local-test-database";
import { createHash, createHmac } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import type { OrderStatus, OrderFulfillmentStage, PaymentStatus, Prisma } from "@prisma/client";

test("Phase 13C fulfillment, verified purchase and local stock cache", { timeout: 45_000 }, async t => {
  assert.equal(process.env.RUN_PHASE13C_DB_TESTS, "1");
  await confirmTestDatabase(["auraville_phase13c_lab"]);
  assert.equal(process.env.NODE_ENV, "test");
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(url.pathname, "/auraville_phase13c_lab");
  assert.equal(process.env.RAZORPAY_API_BASE_URL, "http://127.0.0.1:8091");
  const { PrismaClient } = require("@prisma/client") as typeof import("@prisma/client");
  const db = new PrismaClient();
  assert.equal((await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`)[0]?.name, "auraville_phase13c_lab");
  const key = process.env.RAZORPAY_KEY_SECRET!, webhookKey = process.env.RAZORPAY_WEBHOOK_SECRET!;
  assert.ok(key && webhookKey);
  const prefix = "p13c-" + Date.now();
  const realFetch = globalThis.fetch;
  const captures = new Map<string, object>();
  const emails: string[] = [];
  let providerReads = 0;
  Object.assign(process.env, {
    OTP_DELIVERY_MODE: "provider", OTP_EMAIL_PROVIDER: "brevo",
    BREVO_API_KEY: "test-do-not-send", BREVO_SENDER_EMAIL: "sender@example.invalid"
  });
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.href === "https://api.brevo.com/v3/smtp/email") {
      assert.equal(init?.method, "POST");
      const token = (JSON.parse(String(init?.body)).textContent as string).match(/token=([A-Za-z0-9_-]+)/)?.[1];
      assert.ok(token); emails.push(token);
      return new Response("{}", { status: 201 });
    }
    if (url.origin === "http://127.0.0.1:8091") {
      assert.match(url.pathname, /^\/v1\/payments\//);
      assert.equal(init?.method ?? "GET", "GET");
      providerReads++;
      const body = captures.get(url.pathname.split("/").at(-1)!);
      return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 });
    }
    assert.equal(url.hostname, "127.0.0.1");
    return realFetch(input, init);
  };

  let cacheReads = 0, conflicts = 0;
  let orderGate: { id: string; reached(): void; release: Promise<void> } | null = null;
  let listGate: { reached(): void; release: Promise<void> } | null = null;
  const appDb = db.$extends({
    query: {
      product: {
        async findMany({ args, query }) {
          const result = await query(args);
          if ((args.include as { variants?: unknown } | undefined)?.variants) {
            cacheReads++;
            const hold = listGate;
            if (hold) {
              listGate = null;
              hold.reached();
              await hold.release;
            }
          }
          return result;
        }
      }
    }
  });
  Object.assign(globalThis, { prisma: new Proxy(appDb, {
    get(client, property) {
      if (property !== "$transaction") return Reflect.get(client, property, client);
      return async (body: (tx: Prisma.TransactionClient) => Promise<unknown>, options: { isolationLevel: Prisma.TransactionIsolationLevel }) => {
        try {
          return await db.$transaction(tx => body(new Proxy(tx, {
            get(transaction, model) {
              if (model !== "order") return Reflect.get(transaction, model, transaction);
              return new Proxy(transaction.order, {
                get(order, operation) {
                  if (operation !== "findUnique") return Reflect.get(order, operation, order);
                  return async (args: Prisma.OrderFindUniqueArgs) => {
                    const result = await order.findUnique(args);
                    if (orderGate && args.where.id === orderGate.id && args.select?.fulfillmentStage && !args.include) {
                      const hold = orderGate;
                      orderGate = null;
                      hold.reached();
                      await hold.release;
                    }
                    return result;
                  };
                }
              });
            }
          })), options);
        } catch (error) {
          if ((error as { code?: string }).code === "P2034") conflicts++;
          throw error;
        }
      };
    }
  }) });

  const { createApp } = require("../src/app") as typeof import("../src/app");
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const base = "http://127.0.0.1:" + addr.port;
  const owner = await db.user.create({ data: { email: prefix + "-user@example.invalid" } });
  const other = await db.user.create({ data: { email: prefix + "-other@example.invalid" } });
  const admin = await db.user.create({ data: { email: prefix + "-admin@example.invalid", role: "ADMIN" } });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: "lab-product-1099", isActive: true }, include: { product: true } });
  const { product } = variant;
  const { invalidateProductsListCache } = require("../src/modules/products/products.service") as typeof import("../src/modules/products/products.service");
  const { sendDeliveredOrderReviewRequestEmails } = require("../src/modules/reviews/reviews.service") as typeof import("../src/modules/reviews/reviews.service");
  type Body = Record<string, unknown>;
  // The harness inspects several unrelated HTTP DTOs; individual assertions constrain the values used.
  async function call<T = Record<string, unknown>>(path: string, method = "GET", body?: Body, actor: typeof owner | null = admin, headers: Record<string, string> = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {
        "content-type": "application/json",
        ...(actor ? { authorization: "Bearer " + await fixtureAccessToken(db, actor) } : {}),
        ...headers
      },
      body: body && JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() as T };
  }
  async function make(name: string, options: { status?: OrderStatus; stage?: OrderFulfillmentStage; payment?: PaymentStatus | null; invalidAmount?: boolean; mismatch?: boolean } = {}) {
    const id = prefix + "-" + name, rp = "order_" + id, pay = "pay_" + id;
    const { status = "pending", stage = "order_placed", payment = "created" } = options;
    const coupon = await db.coupon.create({ data: { code: id, type: "FLAT", discountValue: 10, usageLimit: 2 } });
    const order = await db.order.create({
      data: {
        id, status, fulfillmentStage: stage, userId: owner.id, email: owner.email, name: "Synthetic",
        addressLine1: "Synthetic", city: "Chennai", pincode: "600001", phone: "9000000000",
        originalSubtotal: 300, subtotal: 300, couponCode: coupon.code, couponDiscount: 10,
        baseSavings: 0, gst: 0, shipping: 0, total: 290, razorpayOrderId: rp,
        ...(payment ? { payment: { create: {
          razorpayOrderId: options.mismatch ? rp + "-mismatch" : rp, amount: options.invalidAmount ? 21900 : 29000, currency: "INR", status: payment,
          ...(payment === "paid" || payment === "refunded" ? { razorpayPaymentId: pay, razorpaySignature: "synthetic",
            rawPayload: { source: "verify", captureConfirmed: true } } : {})
        } } } : {}),
        items: { create: {
          productId: product.id, variantDbId: variant.id, variantId: variant.frontendVariantId, slug: product.slug,
          name: product.name, image: product.image, variantLabel: variant.label, unitPrice: 300, quantity: 1, lineTotal: 300
        } }
      },
      include: { items: true }
    });
    const capture = { id: pay, order_id: rp, amount: 29000, currency: "INR", status: "captured", captured: true, method: "upi" };
    captures.set(pay, capture);
    return { order, id, rp, pay, coupon, capture };
  }
  type Fixture = Awaited<ReturnType<typeof make>>;
  const move = (f: Fixture, status: OrderStatus, actor?: typeof owner | null) =>
    call<{ data?: { status: OrderStatus; fulfillmentStage: OrderFulfillmentStage; allowedStatuses: OrderStatus[] }; error?: { code: string } }>("/admin/orders/" + f.id + "/status", "PATCH", { status }, actor);
  const verify = (f: Fixture) => call("/payments/verify", "POST", {
    orderId: f.id, razorpayOrderId: f.rp, razorpayPaymentId: f.pay,
    razorpaySignature: createHmac("sha256", key).update(f.rp + "|" + f.pay).digest("hex")
  }, owner);
  const hook = (f: Fixture, kind = "payment.captured") => {
    const event = { event: kind, payload: { payment: { entity: kind === "payment.failed"
      ? { ...f.capture, id: f.pay + "-failed", status: "failed", captured: false, method: "card" }
      : f.capture } } };
    return call("/payments/webhook/razorpay", "POST", event, null, {
      "x-razorpay-event-id": f.id + kind,
      "x-razorpay-signature": createHmac("sha256", webhookKey).update(JSON.stringify(event)).digest("hex")
    });
  };
  const snapshot = async (f: Fixture) => ({
    order: await db.order.findUniqueOrThrow({ where: { id: f.id }, include: { payment: true, items: true } }),
    stock: (await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).stock,
    coupon: (await db.coupon.findUniqueOrThrow({ where: { id: f.coupon.id } })).usedCount,
    usage: await db.couponUsage.count({ where: { orderId: f.id } }),
    tokens: await db.reviewRequestToken.count({ where: { orderId: f.id } })
  });
  const rate = (f: Fixture, actor = owner) => call<{ data?: { reviewId: string }; error?: { code: string } }>("/reviews/verified/rate", "POST",
    { orderId: f.id, orderItemId: f.order.items[0]!.id, productId: product.id, rating: 4 }, actor);
  const reviewLink = (token: string) => call("/reviews/verified/from-link", "POST", { token, rating: 5 }, null);
  const detail = (f: Fixture) => call<{ data: { items: { canRate: boolean }[]; payment: { status: string; method: string } } }>("/orders/" + f.id, "GET", undefined, owner);
  const search = "/products?search=" + encodeURIComponent(product.name);
  type Catalog = { id: string; variants: { id: string; stock: number }[] };
  const listing = async () => {
    const result = await call<{ data: Catalog[] }>(search);
    assert.equal(result.status, 200);
    return result.body.data.find(p => p.id === product.id)?.variants.find(v => v.id === variant.frontendVariantId)?.stock;
  };
  const pdp = async () => (await call<{ data: Catalog }>("/products/" + product.slug)).body.data.variants.find(v => v.id === variant.frontendVariantId)?.stock;

  try {
    await t.test("unpaid, failed, cancelled, refunded and inconsistent orders cannot advance", async () => {
      for (const [name, options] of [
        ["pending", {}], ["failed", { status: "payment_failed", payment: "failed" }],
        ["cancelled", { status: "cancelled", payment: "paid" }], ["refunded", { status: "confirmed", payment: "refunded" }],
        ["no-pay", { status: "confirmed", payment: null }], ["amount", { status: "confirmed", payment: "paid", invalidAmount: true }],
        ["provider", { status: "confirmed", payment: "paid", mismatch: true }], ["stage", { status: "confirmed", stage: "shipped", payment: "paid" }]
      ] as const) {
        const f = await make(name, options), before = await snapshot(f);
        for (const status of ["confirmed", "packed", "shipped", "out_for_delivery", "delivered"] as const) {
          if (status === f.order.status) continue;
          const rejected = await move(f, status);
          assert.deepEqual([rejected.status, rejected.body.error?.code], [409, "INVALID_STATUS_TRANSITION"]);
        }
        assert.deepEqual(await snapshot(f), before);
      }
      assert.equal(emails.length, 0);
    });
    await t.test("admin authorization, writable status route and read-only legacy route", async () => {
      const f = await make("legacy"), before = await snapshot(f);
      assert.equal((await move(f, "delivered", null)).status, 401);
      assert.equal((await move(f, "delivered", owner)).status, 403);
      const result = await call<{ data: { fulfillmentStage: string } }>("/admin/orders/" + f.id + "/fulfillment-stage", "PATCH", { fulfillmentStage: "delivered" });
      assert.deepEqual([result.status, result.body.data.fulfillmentStage], [200, "order_placed"]);
      assert.deepEqual(await snapshot(f), before);
      assert.equal((await move(f, "cancelled")).status, 200);
      const cancelled = await snapshot(f);
      assert.equal((await hook(f)).status, 409);
      assert.deepEqual(await snapshot(f), cancelled);
    });
    await t.test("real capture, paid progression, simultaneous delivery, notifications and rating", async () => {
      await db.productVariant.update({ where: { id: variant.id }, data: { stock: 3 } });
      const f = await make("paid-delivery"), before = await snapshot(f);
      assert.equal((await hook(f)).status, 200);
      const paid = await snapshot(f);
      assert.deepEqual([paid.order.payment?.status, paid.order.payment?.razorpayPaymentId, paid.stock, paid.coupon, paid.usage], ["paid", f.pay, before.stock - 1, 1, 1]);
      assert.deepEqual(paid.order.items, before.order.items);
      assert.equal((await detail(f)).body.data.payment.method, "upi");
      for (const [state, stage] of [["packed", "processing"], ["shipped", "shipped"], ["out_for_delivery", "out_for_delivery"]] as const) {
        const moved = await move(f, state);
        assert.deepEqual([moved.status, moved.body.data?.fulfillmentStage], [200, stage]);
      }
      assert.equal((await move(f, "packed")).status, 409);
      const delivered = await Promise.all([move(f, "delivered"), move(f, "delivered")]);
      assert.deepEqual(delivered.map(r => r.status), [200, 200]);
      for (let n = 0; n < 40 && !emails.length; n++) await new Promise(resolve => setTimeout(resolve, 20));
      assert.equal(emails.length, 1);
      const final = await snapshot(f);
      assert.deepEqual([final.order.status, final.order.fulfillmentStage, final.tokens], ["delivered", "delivered", 1]);
      assert.deepEqual([final.order.payment, final.order.items, final.stock, final.coupon, final.usage],
        [paid.order.payment, paid.order.items, paid.stock, paid.coupon, paid.usage]);
      assert.deepEqual((await move(f, "delivered")).body.data?.allowedStatuses, []);
      assert.equal((await move(f, "cancelled")).status, 409);
      assert.equal((await hook(f, "payment.failed")).status, 200);
      assert.deepEqual(await snapshot(f), final);
      assert.equal((await detail(f)).body.data.items[0]?.canRate, true);
      assert.equal((await rate(f, other)).status, 400);
      assert.equal((await reviewLink(emails[0]!)).status, 200);
      const rating = await rate(f);
      assert.equal(rating.status, 200);
      assert.equal(await db.review.count({ where: { userId: owner.id, productId: product.id } }), 1);
      assert.equal((await call("/reviews/verified/text", "PATCH", { reviewId: rating.body.data!.reviewId, body: "Synthetic review" }, owner)).status, 200);
      await db.payment.update({ where: { orderId: f.id }, data: { status: "refunded" } });
      assert.equal((await detail(f)).body.data.items[0]?.canRate, true);
      assert.equal((await rate(f)).status, 200);
      assert.equal((await verify(f)).status, 409);
      assert.equal((await hook(f)).status, 200);
      assert.equal((await snapshot(f)).order.payment?.status, "refunded");
    });
    await t.test("historical unpaid deliveries do not grant fresh rating or notification eligibility", async () => {
      const f = await make("historical", { status: "delivered", stage: "delivered" });
      const token = prefix + "-legacy-token";
      const tokenHash = createHash("sha256").update(token).digest("hex");
      await db.reviewRequestToken.create({ data: {
        tokenHash, orderId: f.id, orderItemId: f.order.items[0]!.id, userId: owner.id, productId: product.id, email: owner.email,
        expiresAt: new Date(Date.now() + 60000)
      } });
      const before = await snapshot(f), priorEmails = emails.length;
      assert.equal((await detail(f)).body.data.items[0]?.canRate, false);
      const list = await call<{ data: { id: string; items: { canRate: boolean }[] }[] }>("/orders", "GET", undefined, owner);
      assert.equal(list.body.data.find(o => o.id === f.id)?.items[0]?.canRate, false);
      assert.equal((await rate(f)).body.error?.code, "REVIEW_NOT_ELIGIBLE");
      assert.equal((await reviewLink(token)).status, 400);
      await sendDeliveredOrderReviewRequestEmails(f.id);
      assert.equal(emails.length, priorEmails);
      assert.deepEqual(await snapshot(f), before);
      assert.equal(await db.review.count({ where: { userId: owner.id, productId: product.id } }), 1);
    });
    await t.test("concurrent fulfillment and cancellation revalidate after a real serialization conflict", async () => {
      const f = await make("race", { status: "confirmed", payment: "paid" }), before = conflicts;
      let release!: () => void, reached!: () => void;
      const entered = new Promise<void>(resolve => { reached = resolve; });
      orderGate = { id: f.id, reached, release: new Promise<void>(resolve => { release = resolve; }) };
      const stale = move(f, "shipped");
      try {
        await Promise.race([entered, stale.then(() => { throw new Error("race gate not reached"); })]);
        assert.equal((await move(f, "cancelled")).status, 200);
      } finally {
        release();
        orderGate = null;
      }
      assert.equal((await stale).status, 409);
      assert.equal(conflicts - before, 1);
      assert.equal((await snapshot(f)).order.status, "cancelled");
    });
    await t.test("browser-first and webhook-first invalidate after commit, without invalidating replays", async () => {
      for (const kind of ["browser", "webhook"]) {
        await db.productVariant.update({ where: { id: variant.id }, data: { stock: 1 } });
        invalidateProductsListCache();
        const f = await make("cache-" + kind);
        const reads = cacheReads, provider = providerReads;
        assert.equal(await listing(), 1);
        assert.equal(await listing(), 1);
        assert.equal(cacheReads, reads + 1);
        assert.equal((await (kind === "browser" ? verify(f) : hook(f))).status, 200);
        assert.equal(await pdp(), 0);
        assert.equal(await listing(), 0);
        assert.equal((await hook(f)).status, 200);
        assert.equal((await hook(f)).status, 200);
        assert.equal((await verify(f)).status, 200);
        assert.equal(await listing(), 0);
        assert.equal(cacheReads, reads + 2);
        assert.equal(providerReads - provider, kind === "browser" ? 1 : 0);
        const saved = await snapshot(f);
        assert.deepEqual([saved.order.payment?.razorpayPaymentId, saved.stock, saved.coupon, saved.usage], [f.pay, 0, 1, 1]);
      }
    });
    await t.test("stock failure rolls back coupon and cache; admin stock update still refreshes", async () => {
      const f = await make("rollback");
      const before = await snapshot(f), reads = cacheReads;
      assert.equal(await listing(), 0);
      assert.equal((await hook(f)).status, 409);
      assert.equal(await listing(), 0);
      assert.equal(reads, cacheReads);
      assert.deepEqual(await snapshot(f), before);
      const ledger = await db.paymentWebhookEvent.findUniqueOrThrow({ where: { razorpayEventId: f.id + "payment.captured" } });
      assert.equal(ledger.processedAt, null);
      assert.match(JSON.stringify(ledger.payload), /INSUFFICIENT_STOCK/);
      const updated = await call("/admin/products/" + product.id + "/variants/" + variant.frontendVariantId, "PATCH", { stock: 1 });
      assert.equal(updated.status, 200);
      assert.equal(await listing(), 1);
      assert.equal(cacheReads, reads + 1);
    });
    await t.test("an in-flight pre-commit list cannot reinsert stale stock", async () => {
      invalidateProductsListCache();
      let reached!: () => void, release!: () => void;
      const entered = new Promise<void>(resolve => { reached = resolve; });
      listGate = { reached, release: new Promise<void>(resolve => { release = resolve; }) };
      const inFlight = listing();
      try {
        await Promise.race([entered, inFlight.then(() => { throw new Error("list gate not reached"); })]);
        assert.equal((await hook(await make("in-flight"))).status, 200);
      } finally { release(); listGate = null; }
      assert.equal(await inFlight, 1);
      assert.equal(await listing(), 0);
    });
  } finally {
    globalThis.fetch = realFetch;
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await db.reviewRequestToken.deleteMany({ where: { userId: owner.id } });
    await db.review.deleteMany({ where: { userId: owner.id } });
    await db.paymentWebhookEvent.deleteMany({ where: { razorpayEventId: { startsWith: prefix } } });
    await db.couponUsage.deleteMany({ where: { orderId: { startsWith: prefix } } });
    await db.order.deleteMany({ where: { id: { startsWith: prefix } } });
    await db.coupon.deleteMany({ where: { code: { startsWith: prefix } } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, other.id, admin.id] } } });
    await db.productVariant.update({ where: { id: variant.id }, data: { stock: variant.stock } });
    await db.product.update({ where: { id: product.id }, data: { rating: product.rating, reviewCount: product.reviewCount } });
    await db.$disconnect();
  }
});
