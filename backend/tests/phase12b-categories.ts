import assert from "node:assert/strict";
import { confirmTestDatabase } from "./local-test-database";
import { PrismaClient } from "@prisma/client";

async function main() {
  assert.equal(process.env.RUN_PHASE12B_DB_TESTS, "1");
  await confirmTestDatabase(["auraville_phase12b_empty","auraville_phase12b_small"]);
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["/auraville_phase12b_empty", "/auraville_phase12b_small"].includes(url.pathname));
  const prisma = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
  let events = 0;
  prisma.$on("query", (event) => { if (/^(SELECT|WITH)\b/i.test(event.query)) events++; });
  Object.assign(globalThis, { prisma });
  const { adminListCategories } = await import("../src/modules/admin/admin.service");
  const prefix = "phase12b-category-test-";
  const productId = prefix + "product";
  const categoryId = prefix + "0";
  const [db] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal("/" + db?.name, url.pathname);
  try {
    for (const size of [1, 60, 260]) {
      await prisma.category.createMany({
        skipDuplicates: true,
        data: Array.from({length:size}, (_,i) => ({id:prefix+i,slug:prefix+i,name:prefix+i}))
      });
      for (const isActive of [false,true]) {
        const id = productId + isActive;
        await prisma.product.upsert({ where: { id }, update: {}, create: {
          id, slug: id, categoryId, name:id, tagline:"Fixture", description:"Fixture",
          longDescription:"Fixture", image:"/example.webp", price:100, isActive
        } });
      }
      const reference = await prisma.$queryRaw<{
        id: string; productCount: number; activeProductCount: number;
      }[]>`
        SELECT c.id,COUNT(p.id)::int AS "productCount",
               COUNT(p.id) FILTER (WHERE p."isActive")::int AS "activeProductCount"
        FROM "Category" c LEFT JOIN "Product" p ON p."categoryId"=c.id GROUP BY c.id ORDER BY c.name`;
      await adminListCategories();
      const before = events;
      const result = await adminListCategories();
      assert.equal(events-before, 2);
      assert.deepEqual(result.data.map(({id,productCount,activeProductCount}) => ({id,productCount,activeProductCount})), reference);
      assert.deepEqual(reference.find(x=>x.id===categoryId), {id:categoryId,productCount:2,activeProductCount:1});
      console.log(JSON.stringify({ categories: reference.length, queries: events-before, exact: true }));
    }
  } finally {
    await prisma.product.deleteMany({where:{id:{startsWith:productId}}});
    await prisma.category.deleteMany({where:{id:{startsWith:prefix}}});
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
