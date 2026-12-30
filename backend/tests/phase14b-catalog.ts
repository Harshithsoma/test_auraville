import { fixtureAccessToken } from "./fixture-access-token";
import assert from "node:assert/strict";
import { confirmTestDatabase } from "./local-test-database";
import test from "node:test";
import { once } from "node:events";
import { performance } from "node:perf_hooks";

test("Phase 14B canonical catalog ranges and freshness", { timeout: 30_000 }, async t => {
  assert.equal(process.env.RUN_PHASE14B_DB_TESTS, "1");
  await confirmTestDatabase(["auraville_phase14b_lab"]);
  assert.equal(process.env.NODE_ENV, "test");
  const target = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(target.pathname, "/auraville_phase14b_lab");
  assert.equal(process.env.RAZORPAY_API_BASE_URL, "http://127.0.0.1:8091");
  const { PrismaClient } = require("@prisma/client") as typeof import("@prisma/client");
  const db = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
  const [database] = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(database?.name, "auraville_phase14b_lab");
  let statements = 0;
  db.$on("query", () => { statements++; });
  Object.assign(globalThis, { prisma: db });
  const { createApp } = require("../src/app") as typeof import("../src/app");
  const { invalidateProductsListCache } = require("../src/modules/products/products.service") as typeof import("../src/modules/products/products.service");
  const admin = await db.user.findUniqueOrThrow({ where: { id: "lab-admin" } });
  assert.equal(admin.role, "ADMIN");
  const authorization = "Bearer " + await fixtureAccessToken(db, admin);
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const origin = "http://127.0.0.1:" + addr.port;
  const prefix = "p14b-" + Date.now();
  const category = await db.category.create({ data: { name: prefix, slug: prefix } });
  const secondary = await db.category.create({ data: { name: prefix + "-other", slug: prefix + "-other" } });
  type Sort = "newest" | "popular" | "price-asc" | "price-desc";
  type Fixture = { id: string; price: number; rank: number; category: string; created: number; popularity: number; isNew: boolean };
  const expected: Fixture[] = [];
  const p = (label: string, price: number, stock: number, isActive = true) => ({ frontendVariantId: label.replaceAll(" ", "-"), label, unit: "pack", price, stock, isActive });
  const now = Date.now();
  async function seed(n: number, opts: {
    price: number; rank?: number; variants?: ReturnType<typeof p>[]; other?: boolean; visible?: boolean;
  }) {
    const id = prefix + "-" + n;
    const created = now + n * 1000, popularity = n % 5, isNew = n % 3 !== 0;
    const group = opts.other ? secondary : category;
    await db.product.create({ data: {
      id, slug: id, name: prefix + " product " + n, price: 777, image: "/fixture.png", categoryId: group.id,
      tagline: "Synthetic", description: "Synthetic", longDescription: "Synthetic",
      ingredients: [], benefits: [], isActive: opts.visible ?? true, isNew, popularity,
      createdAt: new Date(created), variants: { create: opts.variants ?? [p("Pack of 1", opts.price, 8)] }
    } });
    if (opts.visible !== false) expected.push({ id, price: opts.price, rank: opts.rank ?? 0, category: group.name, created, popularity, isNew });
    return id;
  }
  for (let n = 0; n < 34; n++) {
    const price = n < 19 ? (n % 2 === 0 ? 90 : 100) : 400;
    await seed(n, { price, other: n % 6 === 0 });
  }
  const mixed = await seed(34, { price: 120, variants: [
    p("Pack of 1", 60, 0), p("Box of 2", 120, 3), p("Pack of 10", 40, 9), p("Pack of 12", 12, 0, false)
  ] });
  await seed(35, { price: 100, rank: 1, variants: [p("Pack of 1", 100, 0), p("Pack of 2", 1, 0, false)] });
  await seed(36, { price: 100, rank: 2, variants: [p("Pack of 1", 100, 0, false)] });
  await seed(37, { price: 777, rank: 2, variants: [] });
  await seed(38, { price: 0, variants: [p("Pack of 1", 0, 12)] });
  await seed(39, { price: 100, visible: false });
  const equalA = await seed(40, { price: 100, variants: [p("Pack of 1.5", 100, 5), p("Pack of 1.75", 10, 9)] });
  const equalB = await seed(41, { price: 100 });
  await db.product.update({ where: { id: equalB }, data: { createdAt: new Date(now + 40000) } });
  expected.find(product => product.id === equalB)!.created = now + 40000;
  invalidateProductsListCache();

  type ListBody = { data: { id: string; price: number; category: string }[]; pagination: { page: number; limit: number; total: number; totalPages: number } };
  async function read(overrides: Record<string, string | number> = {}) {
    const query = new URLSearchParams(Object.entries({ search: prefix, limit: 6, ...overrides }).map(([k,v]) => [k, String(v)]));
    const response = await fetch(origin + "/products?" + query);
    return { status: response.status, data: await response.json() as ListBody };
  }
  function order(rows: Fixture[], sort: Sort) {
    return [...rows].sort((a,b) => {
      const tie = a.id.localeCompare(b.id);
      if (sort === "newest") return Number(b.isNew) - Number(a.isNew) || b.created - a.created || tie;
      if (sort === "popular") return b.popularity - a.popularity || tie;
      return a.rank - b.rank || (sort === "price-asc" ? a.price - b.price : b.price - a.price) || b.created - a.created || tie;
    });
  }
  async function check(opts: { sort: Sort; minPrice?: number; maxPrice?: number; category?: string }) {
    const matching = order(expected.filter(row => (opts.minPrice === undefined || row.price >= opts.minPrice)
      && (opts.maxPrice === undefined || row.price <= opts.maxPrice) && (!opts.category || row.category === opts.category)), opts.sort);
    const totalPages = Math.ceil(matching.length / 6);
    for (let page = 1; page <= totalPages + 1; page++) {
      const response = await read({ ...opts, page });
      assert.equal(response.status, 200);
      assert.deepEqual(response.data.pagination, { page, limit: 6, total: matching.length, totalPages });
      assert.deepEqual(response.data.data.map(({ id, price }) => [id, price]),
        matching.slice((page - 1) * 6, page * 6).map(({ id, price }) => [id, price]));
    }
  }

  try {
    await t.test("ranges, inclusive exact values and stable filtered pagination", async () => {
      for (const sort of ["newest", "popular", "price-asc", "price-desc"] as const) {
        await check({ sort, minPrice: 90, maxPrice: 100 });
      }
      await check({ sort: "newest", maxPrice: 100 });
      await check({ sort: "popular", minPrice: 400 });
      await check({ sort: "price-asc", minPrice: 0, maxPrice: 0 });
      await check({ sort: "price-desc", minPrice: 100, maxPrice: 100, category: category.name });
      await check({ sort: "newest", minPrice: 101, maxPrice: 110 });
    });

    await t.test("canonical defaults use availability and logical pack ordering, not the cheapest variant", async () => {
      const exact = await read({ minPrice: 120, maxPrice: 120 });
      assert.deepEqual(exact.data.data.map(row => row.id), [mixed]);
      const cheap = await read({ maxPrice: 60 });
      assert.ok(!cheap.data.data.some(row => row.id === mixed));
      const tied = await read({ minPrice: 100, maxPrice: 100, sort: "price-desc", limit: 100 });
      assert.equal(tied.data.data.findIndex(row => row.id === equalB) - tied.data.data.findIndex(row => row.id === equalA), 1);
      const detail = await fetch(origin + "/products/" + mixed);
      assert.equal((await detail.json() as { data: { price: number } }).data.price, 120);
    });

    await t.test("invalid input is rejected", async () => {
      for (const maxPrice of ["", "-1", "1.5", "1e2", "no", "2147483648"]) assert.equal((await read({ maxPrice })).status, 400);
      assert.equal((await read({ minPrice: 101, maxPrice: 100 })).status, 400);
      const repeat = await fetch(origin + "/products?maxPrice=100&maxPrice=200");
      assert.equal(repeat.status, 400);
    });

    await t.test("range keys isolate cache entries and variant edits invalidate them", async () => {
      const cacheKey = { minPrice: 120, maxPrice: 120, sort: "newest" } as const;
      assert.equal((await read(cacheKey)).data.pagination.total, 1);
      const afterCold = statements;
      assert.equal((await read(cacheKey)).data.pagination.total, 1);
      assert.equal(statements, afterCold);
      assert.equal((await read({ minPrice: 121, maxPrice: 121, sort: "newest" })).data.pagination.total, 0);
      const patch = await fetch(origin + "/admin/products/" + mixed + "/variants/Box-of-2", {
        method: "PATCH", headers: { authorization, "Content-Type": "application/json" }, body: JSON.stringify({ price: 121 })
      });
      assert.equal(patch.status, 200);
      assert.equal((await read(cacheKey)).data.pagination.total, 0);
      assert.equal((await read({ minPrice: 121, maxPrice: 121, sort: "newest" })).data.pagination.total, 1);
    });

    await t.test("representative cold and warm request cost", async () => {
      for (const sort of ["newest", "price-asc"] as const) {
        for (const filtered of [false, true]) {
          const times: number[] = [], counts: number[] = [];
          for (let n = 0; n < 5; n++) {
            invalidateProductsListCache();
            const before = statements, started = performance.now();
            const query = new URLSearchParams({ sort, limit: "12", ...(filtered ? { minPrice: "100", maxPrice: "500" } : {}) });
            assert.equal((await fetch(origin + "/products?" + query)).status, 200);
            times.push(Math.round(performance.now() - started));
            counts.push(statements - before);
          }
          const warmBefore = statements;
          const query = new URLSearchParams({ sort, limit: "12", ...(filtered ? { minPrice: "100", maxPrice: "500" } : {}) });
          assert.equal((await fetch(origin + "/products?" + query)).status, 200);
          assert.equal(statements, warmBefore);
          console.log({ sort, filtered, coldMs: times.sort((a,b) => a-b), crudAndTxStatements: counts, warmStatements: 0 });
          assert.ok(counts.every(n => n <= 9), "read cost must be bounded per page");
        }
      }
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await db.product.deleteMany({ where: { id: { startsWith: prefix } } });
    await db.category.deleteMany({ where: { slug: { startsWith: prefix } } });
    await db.$disconnect();
  }
});
