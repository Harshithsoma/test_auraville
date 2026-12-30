import assert from "node:assert/strict";
import { confirmTestDatabase } from "./local-test-database";

async function main() {
  assert.equal(process.env.RUN_PHASE12B_DB_TESTS, "1");
  await confirmTestDatabase(["auraville_phase12b_lab"]);
  const database = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(database.pathname, "/auraville_phase12b_lab");
  const { prisma } = await import("../src/prisma/prisma.service");
  const admin = await import("../src/modules/admin/admin.service");
  const { listProducts } = await import("../src/modules/products/products.service");
  const { listUserOrders } = await import("../src/modules/orders/orders.service");
  const { listApprovedReviews } = await import("../src/modules/reviews/reviews.service");
  type Read = (q: { page: number; limit: number }) => Promise<{
    data: { id: string }[]; pagination: { page: number; limit: number; total: number; totalPages: number };
  }>;
  async function traverse(name: string, expected: string[], read: Read, limit = 20, exact = true) {
    const returned: string[] = [];
    const pages = Math.ceil(expected.length / limit);
    for (let page = 1; page <= Math.max(pages, 1) + 1; page++) {
      const result = await read({ page, limit });
      const slice = expected.slice((page - 1) * limit, page * limit);
      assert.deepEqual(result.pagination, { page, limit, total: expected.length, totalPages: pages }, name);
      assert.equal(result.data.length, slice.length, name);
      if (exact) assert.deepEqual(result.data.map((x) => x.id), slice, name);
      returned.push(...result.data.map((x) => x.id));
    }
    assert.equal(new Set(returned).size, returned.length, name);
    assert.deepEqual(new Set(returned), new Set(expected), name);
    const repeat = await read({ page: 1, limit });
    assert.deepEqual(repeat.data.map((x) => x.id), returned.slice(0, limit), name);
    console.log(JSON.stringify({ check: name, matched: returned.length, limit }));
  }

  try {
    const [target] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
    assert.equal(target?.name, "auraville_phase12b_lab");
    const idRows = (rows: { id: string }[]) => rows.map((row) => row.id);
    const productIds = idRows(await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM "Product" ORDER BY "updatedAt" DESC,id ASC`);
    assert.ok(productIds.length > 1000, "Prepare the scaled Phase 12 fixture first");
    await traverse("admin products", productIds, admin.adminListProducts);
    const filteredProducts = idRows(await prisma.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM "Product" p WHERE p."isActive" AND p."categoryId"='lab-category-13'
      AND p.name ILIKE '%audit product%' AND p."launchStatus"='active'
      AND EXISTS (SELECT 1 FROM "ProductVariant" v WHERE v."productId"=p.id AND v."isActive" AND v.stock>0)
      ORDER BY p."updatedAt" DESC,p.id ASC`);
    assert.ok(filteredProducts.length > 0);
    await traverse("admin products combined filters", filteredProducts, q => admin.adminListProducts({
      ...q, search: "Audit product", category: "lab-category-13", isActive: true, availability: "available", launchStatus: "active"
    }), 7);
    await traverse("admin products empty filter", [], q => admin.adminListProducts({ ...q, search: "no-batch1-match" }));
    const allOrders = idRows(await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM "Order" ORDER BY "createdAt" DESC,id ASC`);
    await traverse("admin orders", allOrders, admin.adminListOrders);
    const owner = "lab-customer";
    const owned = idRows(await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Order" WHERE "userId"=${owner} ORDER BY "createdAt" DESC,id ASC`);
    await traverse("customer orders", owned, q => listUserOrders({ userId: owner, query: q }));
    await traverse("second owner isolation", [], q => listUserOrders({ userId: "lab-admin", query: q }));
    const coupons = idRows(await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Coupon" WHERE code ILIKE '%BATCH1FIX%' ORDER BY "createdAt" DESC,id ASC`);
    assert.equal(coupons.length, 75);
    await traverse("admin coupons (tied)", coupons, q => admin.adminListCoupons({ ...q, search: "BATCH1FIX" }), 7);
    const reviews = idRows(await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM "Review" ORDER BY "createdAt" DESC,id ASC`);
    await traverse("admin reviews", reviews, admin.adminListReviews);
    const productId = "aur-palmyra-sprout-energy-bar";
    const approved = idRows(await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Review" WHERE "productId"=${productId} AND "isApproved"
      AND (NOT "isVerifiedPurchase" OR ("verifiedRatingKey" IS NOT NULL AND "textStatus"='APPROVED'))
      ORDER BY "createdAt" DESC,id ASC`);
    assert.ok(approved.length >= 90);
    await traverse("public reviews", approved, q => listApprovedReviews({ ...q, productId }), 11);
    const newest = idRows(await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Product" WHERE "isActive" ORDER BY "isNew" DESC,"createdAt" DESC,id ASC`);
    const popular = idRows(await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Product" WHERE "isActive" ORDER BY popularity DESC,id ASC`);
    await traverse("catalog newest", newest, q => listProducts({ ...q, sort: "newest" }));
    await traverse("catalog popular", popular, q => listProducts({ ...q, sort: "popular" }));
    for (const sort of ["price-asc", "price-desc"] as const) {
      // Keep the canonical-variant SQL untouched; compare the complete sets and reverse price directions.
      await traverse("catalog " + sort, newest, q => listProducts({ ...q, sort }), 100, false);
      const category = "Audit category 13";
      const where = { isActive: true, category: { name: category }, name: { contains: "Audit product" } };
      const eligible = idRows(await prisma.product.findMany({ where, select: { id: true } }));
      const expected = await prisma.$queryRaw<{ id: string; price: number; isAvailable: boolean }[]>`
        SELECT p.id, v.price, v."isActive" AND v.stock>0 AS "isAvailable"
        FROM "Product" p JOIN "Category" c ON c.id=p."categoryId"
        JOIN LATERAL (
          SELECT price, "isActive", stock FROM "ProductVariant" WHERE "productId"=p.id
          ORDER BY CASE WHEN "isActive" AND stock>0 THEN 0 WHEN "isActive" THEN 1 ELSE 2 END,
            substring(label from '[0-9]+')::int,"sortOrder",price,"createdAt" LIMIT 1
        ) v ON true
        WHERE p."isActive" AND c.name=${category} AND p.name ILIKE '%Audit product%'`;
      assert.equal(expected.length, eligible.length);
      const prices = new Map(expected.map(row => [row.id, row]));
      const result = await listProducts({ page: 1, limit: 100, category, search: "Audit product", sort });
      assert.equal(result.pagination.total, eligible.length);
      assert.deepEqual(new Set(result.data.map(x => x.id)), new Set(eligible));
      const inStock = result.data.map(x => prices.get(x.id)!).filter(x => x.isAvailable);
      const paid = inStock.map(x => x.price);
      assert.deepEqual(paid, [...paid].sort((a, b) => sort === "price-asc" ? a-b : b-a));
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
