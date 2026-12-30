import { fixtureAccessToken } from "./fixture-access-token";
import assert from "node:assert/strict";
import { confirmTestDatabase } from "./local-test-database";
import { createServer } from "node:http";

async function main() {
  assert.equal(process.env.RUN_PHASE12B_DB_TESTS, "1");
  await confirmTestDatabase(["auraville_phase12b_lab","auraville_phase12b_empty"]);
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["/auraville_phase12b_lab", "/auraville_phase12b_empty"].includes(url.pathname));
  const { prisma } = await import("../src/prisma/prisma.service");
  const { createApp } = await import("../src/app");
  const { adminGetDashboardMetrics, adminListOrders, adminListProducts } = await import("../src/modules/admin/admin.service");
  const from = new Date("2025-01-01T00:00:00.000Z");
  const to = new Date("2025-01-01T00:03:19.999Z");
  const date = { dateFrom: from, dateTo: to };
  const qs = new URLSearchParams({ dateFrom: from.toISOString(), dateTo: to.toISOString() });
  const [db] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal("/" + db?.name, url.pathname);
  const server = createServer(createApp());
  try {
    if (db.name === "auraville_phase12b_empty") {
      assert.deepEqual((await adminGetDashboardMetrics(date)).data, {
        totalOrders: 0, todayOrders: 0, todayRevenue: 0, pendingOrders: 0, lowStockProducts: 0
      });
      const row = {
        name: "Fixture", email: "batch1-dashboard@example.invalid", phone: "9000000000",
        addressLine1: "Synthetic address", city: "Chennai", pincode: "600001",
        subtotal: 104, originalSubtotal: 104, baseSavings: 0, couponDiscount: 5, gst: 0, shipping: 0, total: 99
      };
      const states = [
        ["confirmed", "paid", from], ["delivered", "paid", to],
        ["packed", "paid", from], ["shipped", "paid", to], ["out_for_delivery", "paid", from],
        ["delivered", "refunded", to], ["cancelled", "paid", from],
        ["payment_failed", "failed", to], ["pending", "created", from], ["delivered", null, to],
        ["confirmed", "paid", new Date(+from - 1)], ["confirmed", "paid", new Date(+to + 1)]
      ] as const;
      for (const [i, [status, payment, createdAt]] of states.entries()) {
        await prisma.order.create({ data: {
          ...row, id: "batch1-metric-order-" + i, status, createdAt,
          ...(payment ? { payment: { create: { amount: 9900, razorpayOrderId: "order_batch1_fixture_" + i, status: payment } } } : {})
        } });
      }
      const category = await prisma.category.findFirstOrThrow({select:{id:true}});
      for (const [i, [isActive, variants]] of ([
        [true, [[true, 0], [true, 10]]], [true, [[true, 11], [false, 0]]],
        [false, [[true, 0]]], [true, [[false, 5]]], [true, []], [true, [[true, 9]]]
      ] as const).entries()) {
        const id = "batch1-metric-product-" + i;
        await prisma.product.create({ data: {
          id, slug: id, categoryId: category.id, isActive, name: id, tagline: "Synthetic",
          description: "Synthetic", longDescription: "Synthetic", image: "/example.png", price: 100,
          variants: { create: variants.map(([active, stock], j) => ({
            isActive: active, stock, label: "Pack", unit: "unit", frontendVariantId: String(j), price: 100
          })) }
        } });
      }
      assert.deepEqual((await adminGetDashboardMetrics(date)).data, {
        totalOrders: 12, todayOrders: 10, todayRevenue: 495, pendingOrders: 1, lowStockProducts: 2
      });
    } else {
      const today = [] as Awaited<ReturnType<typeof adminListOrders>>["data"];
      const products = [] as Awaited<ReturnType<typeof adminListProducts>>["data"];
      for (let page = 1; ; page++) {
        const result = await adminListOrders({ ...date, page, limit: 100 });
        today.push(...result.data);
        if (page >= result.pagination.totalPages) break;
      }
      for (let page = 1; ; page++) {
        const result = await adminListProducts({ isActive: true, page, limit: 100 });
        products.push(...result.data);
        if (page >= result.pagination.totalPages) break;
      }
      assert.equal(new Set(products.map(x => x.id)).size, products.length);
      assert.equal(new Set(today.map(x => x.id)).size, today.length);
      const [reference] = await prisma.$queryRaw<{
        totalOrders: number; pendingOrders: number; todayOrders: number; todayRevenue: number; lowStockProducts: number;
      }[]>`
        SELECT (SELECT COUNT(*)::int FROM "Order") AS "totalOrders",
               (SELECT COUNT(*)::int FROM "Order" WHERE status='pending') AS "pendingOrders",
               (SELECT COUNT(*)::int FROM "Order" WHERE "createdAt" BETWEEN ${from} AND ${to}) AS "todayOrders",
               (SELECT COALESCE(SUM(o.total),0)::int FROM "Order" o JOIN "Payment" p ON p."orderId"=o.id
                WHERE o."createdAt" BETWEEN ${from} AND ${to} AND p.status='paid'
                AND o.status IN ('confirmed','packed','shipped','out_for_delivery','delivered')) AS "todayRevenue",
               (SELECT COUNT(DISTINCT p.id)::int FROM "Product" p JOIN "ProductVariant" v ON v."productId"=p.id
                WHERE p."isActive" AND v."isActive" AND v.stock<=10) AS "lowStockProducts"`;
      assert.ok(reference);
      assert.equal(reference.todayOrders, today.length);
      assert.equal(reference.lowStockProducts, products.filter(x => x.variants.some(v => v.isActive && v.stock <= 10)).length);
      const paid = new Set(["confirmed","packed","shipped","out_for_delivery","delivered"]);
      assert.equal(reference.todayRevenue, today.filter(x => x.payment.status === "paid" && paid.has(x.status)).reduce((n,x)=>n+x.pricing.total,0));
      assert.deepEqual((await adminGetDashboardMetrics(date)).data, reference);
    }
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const base = "http://127.0.0.1:" + address.port;
    const bearer = async (sub: string, role: "ADMIN" | "USER") => ({
      Authorization: "Bearer " + await fixtureAccessToken(prisma, {id: sub, role})
    });
    const admin = await bearer("lab-admin", "ADMIN");
    const user = await bearer("lab-customer", "USER");
    const route = base + "/admin/dashboard/metrics";
    assert.equal((await fetch(route + "?" + qs)).status, 401);
    assert.equal((await fetch(route + "?" + qs, {headers: user})).status, 403);
    for (const q of ["", "?dateFrom=bad&dateTo=bad", "?dateFrom=" + to.toISOString() + "&dateTo=" + from.toISOString()]) {
      assert.equal((await fetch(route + q, {headers: admin})).status, 400);
    }
    const response = await fetch(route + "?" + qs, {headers: admin});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await response.json(), await adminGetDashboardMetrics(date));
    if (db.name === "auraville_phase12b_lab") {
      for (const [path, cap, headers] of [
        ["/admin/products", 100, admin], ["/admin/orders", 100, admin], ["/admin/reviews", 100, admin],
        ["/admin/coupons", 100, admin], ["/products", 100, {}], ["/reviews", 50, {}], ["/orders", 50, user]
      ] as const) {
        assert.equal((await fetch(base + path + "?limit=" + cap, {headers})).status, 200);
        assert.equal((await fetch(base + path + "?limit=" + (cap+1), {headers})).status, 400);
        assert.equal((await fetch(base + path + "?page=0", {headers})).status, 400);
      }
      assert.equal((await fetch(base + "/orders/lab-order-1", {headers: user})).status, 404);
      assert.equal((await fetch(base + "/orders/lab-order-0", {headers: user})).status, 200);
    }
    console.log("Batch 1 dashboard parity, dates, authorization, cache and HTTP limits verified on " + db.name);
  } finally {
    if (server.listening) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    if (db.name === "auraville_phase12b_empty") {
      await prisma.order.deleteMany({ where: { id: { startsWith: "batch1-metric-order-" } } });
      await prisma.product.deleteMany({ where: { id: { startsWith: "batch1-metric-product-" } } });
    }
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
