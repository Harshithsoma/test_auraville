import assert from "node:assert/strict";
import { confirmTestDatabase } from "./local-test-database";

async function main() {
  assert.equal(process.env.RUN_PHASE12B2_DB_TESTS, "1");
  await confirmTestDatabase(["auraville_phase12b2_lab"]);
  const target = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(target.pathname, "/auraville_phase12b2_lab");
  const { prisma } = require("../src/prisma/prisma.service") as typeof import("../src/prisma/prisma.service");
  const { adminPatchCategory, adminPatchProduct } = require("../src/modules/admin/admin.service") as typeof import("../src/modules/admin/admin.service");
  const { getSearchResults, getSearchSuggestions, listProducts } = require("../src/modules/products/products.service") as typeof import("../src/modules/products/products.service");
  const { catalogSearchSchema } = await import("../src/modules/products/products.validation");
  const id = "lab-product-1099";
  const categoryId = "lab-category-19";
  let originalProduct: { name: string; isActive: boolean; categoryId: string } | undefined;
  let originalCategory: { name: string } | undefined;
  try {
    const [db] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
    assert.equal(db?.name, target.pathname.slice(1));
    const firstPage = await listProducts({ page: 1, limit: 100, sort: "popular" });
    assert.ok(firstPage.pagination.total > 100);
    assert.ok(!firstPage.data.some(row => row.id === id));
    const exact = await getSearchSuggestions("  AUDIT  product 1099 ");
    assert.equal(exact[0]?.id, id);
    assert.deepEqual(Object.keys(exact[0] ?? {}).sort(), ["category","id","image","name","slug","tagline"]);
    assert.equal((await getSearchResults("Audit product 1099"))[0]?.id, id);
    assert.ok((await getSearchResults("Audit category 19")).some(row => row.id === id));
    assert.ok((await getSearchResults("pack 0")).length > 0);
    assert.deepEqual(await getSearchSuggestions("%"), []);
    assert.deepEqual(await getSearchSuggestions("no-fixture-match-xyz"), []);
    assert.equal((await getSearchSuggestions("")).length, 7);
    assert.ok(!catalogSearchSchema.safeParse({body:{},params:{},query:{search:"x".repeat(81)}}).success);
    assert.ok(!catalogSearchSchema.safeParse({body:{},params:{},query:{search:["this","that"]}}).success);
    assert.ok(!catalogSearchSchema.safeParse({body:{},params:{},query:{limit:500}}).success);

    originalProduct = await prisma.product.findUniqueOrThrow({where:{id},select:{name:true,isActive:true,categoryId:true}});
    assert.equal(originalProduct.categoryId, categoryId);
    originalCategory = await prisma.category.findUniqueOrThrow({where:{id:categoryId},select:{name:true}});
    await adminPatchProduct({route:{id},payload:{name:"Synthetic renamed discovery product"}});
    assert.equal((await getSearchSuggestions("Synthetic renamed discovery product"))[0]?.id,id);
    assert.deepEqual(await getSearchSuggestions(originalProduct.name),[]);
    const originalCategoryQuery = { page: 1, limit: 100, sort: "popular", category: originalCategory.name } as const;
    const renamedProductQuery = { page: 1, limit: 12, sort: "popular", search: "Synthetic renamed discovery product" } as const;
    assert.ok((await listProducts(originalCategoryQuery)).data.some(row => row.id === id));
    assert.equal((await listProducts(renamedProductQuery)).data.find(row => row.id === id)?.category, originalCategory.name);
    await adminPatchCategory({route:{id:categoryId},payload:{name:"Synthetic search category freshness"}});
    assert.equal((await listProducts(renamedProductQuery)).data.find(row => row.id === id)?.category, "Synthetic search category freshness");
    assert.equal((await listProducts(originalCategoryQuery)).pagination.total, 0);
    assert.equal((await getSearchSuggestions("Synthetic renamed discovery product"))[0]?.category,"Synthetic search category freshness");
    assert.ok((await getSearchResults("Synthetic search category freshness")).some(row=>row.id===id));
    await adminPatchProduct({route:{id},payload:{isActive:false}});
    assert.deepEqual(await getSearchSuggestions("Synthetic renamed discovery product"),[]);
    assert.deepEqual(await getSearchResults("Synthetic renamed discovery product"),[]);
    console.log("Search limits, visibility, catalog-wide relevance and admin product/category freshness verified");
  } finally {
    if (originalProduct) await adminPatchProduct({route:{id},payload:originalProduct});
    if (originalCategory) await adminPatchCategory({route:{id:categoryId},payload:originalCategory});
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
