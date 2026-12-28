import { Prisma } from "@prisma/client";
import { HttpError } from "../../utils/http-error";
import { prisma } from "../../prisma/prisma.service";
import type { ProductApiResponse, ProductListQuery, ProductListResult } from "./products.types";

const PRODUCTS_LIST_CACHE_TTL_MS = 45_000;
const MAX_PRODUCTS_LIST_CACHE_ENTRIES = 100;

type CachedProductListEntry = {
  expiresAt: number;
  value: ProductListResult;
};

const productsListCache = new Map<string, CachedProductListEntry>();
let productsListCacheGeneration = 0;

export function invalidateProductsListCache(): void {
  productsListCacheGeneration++;
  productsListCache.clear();
}

function variantIsPurchasable(variant: Pick<StorefrontVariantRecord, "isActive" | "stock">): boolean {
  return variant.isActive && variant.stock > 0;
}

function productHasActiveVariant(product: Pick<StorefrontProductRecord, "variants">): boolean {
  return product.variants.some((variant) => variant.isActive);
}

type StorefrontVariantRecord = {
  frontendVariantId: string;
  label: string;
  price: number;
  compareAtPrice: number | null;
  discountPercent: number;
  unit: string;
  stock: number;
  isFeatured: boolean;
  isBestSeller: boolean;
  sortOrder: number;
  isActive: boolean;
  createdAt: Date;
};

type StorefrontProductRecord = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  longDescription: string;
  price: number;
  compareAtPrice: number | null;
  promoLabel: string | null;
  currency: string;
  image: string;
  availability: string;
  launchStatus?: string | null;
  releaseNote: string | null;
  rating: unknown;
  reviewCount: number;
  isFeatured: boolean;
  isBestSeller: boolean;
  isNew: boolean;
  badgeLabel: string | null;
  popularity: number;
  ingredients: string[];
  benefits: string[];
  category: { name: string };
  images: Array<{ url: string; position: number }>;
  variants: StorefrontVariantRecord[];
};

function getVariantPriority(variant: StorefrontVariantRecord): number {
  if (variant.isActive && variant.stock > 0) return 0;
  if (variant.isActive) return 1;
  return 2;
}

function extractVariantQuantity(variant: StorefrontVariantRecord): number | null {
  const value = `${variant.label} ${variant.unit}`.toLowerCase();
  const match = value.match(/(?:pack|box)?\s*(?:of)?\s*(\d+(?:\.\d+)?)/i);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

function sortVariants(
  variants: StorefrontVariantRecord[],
  context: "default" | "featured" | "bestSeller"
): StorefrontVariantRecord[] {
  return [...variants].sort((a, b) => {
    const aFlag =
      context === "featured"
        ? a.isFeatured && variantIsPurchasable(a)
        : context === "bestSeller"
          ? a.isBestSeller && variantIsPurchasable(a)
          : true;
    const bFlag =
      context === "featured"
        ? b.isFeatured && variantIsPurchasable(b)
        : context === "bestSeller"
          ? b.isBestSeller && variantIsPurchasable(b)
          : true;
    const aFlagRank = aFlag ? 0 : 1;
    const bFlagRank = bFlag ? 0 : 1;
    if (aFlagRank !== bFlagRank) return aFlagRank - bFlagRank;

    const stockRankDelta = getVariantPriority(a) - getVariantPriority(b);
    if (stockRankDelta !== 0) return stockRankDelta;

    const quantityA = extractVariantQuantity(a);
    const quantityB = extractVariantQuantity(b);
    if (quantityA !== null && quantityB !== null && quantityA !== quantityB) return quantityA - quantityB;
    if (quantityA !== null && quantityB === null) return -1;
    if (quantityA === null && quantityB !== null) return 1;

    const sortOrderDelta = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (sortOrderDelta !== 0) return sortOrderDelta;

    const priceDelta = a.price - b.price;
    if (priceDelta !== 0) return priceDelta;

    return a.createdAt.getTime() - b.createdAt.getTime() ||
      (a.frontendVariantId < b.frontendVariantId ? -1 : a.frontendVariantId > b.frontendVariantId ? 1 : 0);
  });
}

function mapProduct(
  product: StorefrontProductRecord,
  context: "default" | "featured" | "bestSeller" = "default"
): ProductApiResponse {
  const gallery = product.images
    .sort((a, b) => a.position - b.position)
    .map((image) => image.url);
  const orderedVariants = sortVariants(product.variants, context);
  const primaryVariant = orderedVariants[0] ?? null;
  const mappedVariants = orderedVariants.map((variant) => ({
    id: variant.frontendVariantId,
    label: variant.label,
    price: variant.price,
    ...(variant.compareAtPrice !== null && variant.compareAtPrice > variant.price
      ? { compareAtPrice: variant.compareAtPrice }
      : {}),
    discountPercent: variant.discountPercent,
    unit: variant.unit,
    stock: variant.stock,
    isActive: variant.isActive,
    isFeatured: variant.isFeatured,
    isBestSeller: variant.isBestSeller,
    sortOrder: variant.sortOrder
  }));
  const hasActiveVariant = productHasActiveVariant(product);
  const hasFeaturedVariant = product.variants.some((variant) => variant.isFeatured && variantIsPurchasable(variant));
  const hasBestSellerVariant = product.variants.some((variant) => variant.isBestSeller && variantIsPurchasable(variant));

  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    tagline: product.tagline,
    description: product.description,
    longDescription: product.longDescription,
    price: primaryVariant?.price ?? product.price,
    ...(primaryVariant?.compareAtPrice !== null &&
    primaryVariant?.compareAtPrice !== undefined &&
    primaryVariant.compareAtPrice > (primaryVariant?.price ?? 0)
      ? { compareAtPrice: primaryVariant.compareAtPrice }
      : product.compareAtPrice !== null && product.compareAtPrice > (primaryVariant?.price ?? product.price)
        ? { compareAtPrice: product.compareAtPrice }
        : {}),
    ...(product.promoLabel !== null ? { promoLabel: product.promoLabel } : {}),
    currency: product.currency as "INR",
    image: product.image,
    gallery,
    category: product.category.name,
    availability: hasActiveVariant ? "available" : "coming-soon",
    launchStatus: hasActiveVariant ? "active" : "coming-soon",
    ...(product.releaseNote !== null ? { releaseNote: product.releaseNote } : {}),
    rating: typeof product.rating === "number" ? product.rating : Number(product.rating),
    reviewCount: product.reviewCount,
    isFeatured: hasFeaturedVariant || product.isFeatured,
    isBestSeller: hasBestSellerVariant || product.isBestSeller,
    isNew: product.isNew,
    ...(product.badgeLabel !== null ? { badgeLabel: product.badgeLabel } : {}),
    popularity: product.popularity,
    ingredients: product.ingredients,
    benefits: product.benefits,
    variants: mappedVariants
  };
}

function parseSort(sort: ProductListQuery["sort"]) {
  if (sort === "newest") {
    return [{ isNew: "desc" as const }, { createdAt: "desc" as const }, { id: "asc" as const }];
  }

  return [{ popularity: "desc" as const }, { id: "asc" as const }];
}

function getListCacheKey(query: ProductListQuery): string {
  return JSON.stringify({
    ...query,
    search: query.search?.trim().toLowerCase() ?? ""
  });
}

function readListCache(key: string): ProductListResult | null {
  const cached = productsListCache.get(key);
  if (!cached) {
    return null;
  }

  if (cached.expiresAt <= Date.now()) {
    productsListCache.delete(key);
    return null;
  }

  return cached.value;
}

function writeListCache(key: string, value: ProductListResult): void {
  if (productsListCache.size >= MAX_PRODUCTS_LIST_CACHE_ENTRIES) {
    const oldestKey = productsListCache.keys().next().value;
    if (oldestKey) {
      productsListCache.delete(oldestKey);
    }
  }

  productsListCache.set(key, {
    expiresAt: Date.now() + PRODUCTS_LIST_CACHE_TTL_MS,
    value
  });
}


function isPriceSort(sort: ProductListQuery["sort"]): boolean {
  return sort === "price-asc" || sort === "price-desc";
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function buildProductListWhereSql(query: ProductListQuery): Prisma.Sql {
  const conditions: Prisma.Sql[] = [Prisma.sql`p."isActive" = true`];

  if (query.category) {
    conditions.push(Prisma.sql`LOWER(c."name") = LOWER(${query.category})`);
  }

  if (query.search) {
    const searchPattern = `%${escapeLikePattern(query.search)}%`;
    conditions.push(Prisma.sql`(
      p."name" ILIKE ${searchPattern} ESCAPE '\\'
      OR p."tagline" ILIKE ${searchPattern} ESCAPE '\\'
      OR p."description" ILIKE ${searchPattern} ESCAPE '\\'
    )`);
  }

  if (typeof query.isNew === "boolean") {
    conditions.push(Prisma.sql`p."isNew" = ${query.isNew}`);
  }

  if (typeof query.featured === "boolean") {
    conditions.push(
      query.featured
        ? Prisma.sql`EXISTS (
            SELECT 1 FROM "ProductVariant" vf
            WHERE vf."productId" = p."id" AND vf."isActive" = true AND vf."isFeatured" = true AND vf."stock" > 0
          )`
        : Prisma.sql`NOT EXISTS (
            SELECT 1 FROM "ProductVariant" vf
            WHERE vf."productId" = p."id" AND vf."isActive" = true AND vf."isFeatured" = true AND vf."stock" > 0
          )`
    );
  }

  if (typeof query.bestSeller === "boolean") {
    conditions.push(
      query.bestSeller
        ? Prisma.sql`EXISTS (
            SELECT 1 FROM "ProductVariant" vb
            WHERE vb."productId" = p."id" AND vb."isActive" = true AND vb."isBestSeller" = true AND vb."stock" > 0
          )`
        : Prisma.sql`NOT EXISTS (
            SELECT 1 FROM "ProductVariant" vb
            WHERE vb."productId" = p."id" AND vb."isActive" = true AND vb."isBestSeller" = true AND vb."stock" > 0
          )`
    );
  }

  if (query.launchStatus === "coming-soon" || query.availability === "coming-soon") {
    conditions.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "ProductVariant" vl
      WHERE vl."productId" = p."id" AND vl."isActive" = false
    )`);
  } else if (query.availability === "available" || query.launchStatus === "active" || query.featured === true || query.bestSeller === true) {
    conditions.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "ProductVariant" va
      WHERE va."productId" = p."id" AND va."isActive" = true AND va."stock" > 0
    )`);
  }

  return Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
}

function variantContextRankSql(context: "default" | "featured" | "bestSeller"): Prisma.Sql {
  if (context === "featured") {
    return Prisma.sql`CASE WHEN pv."isFeatured" = true AND pv."isActive" = true AND pv."stock" > 0 THEN 0 ELSE 1 END`;
  }

  if (context === "bestSeller") {
    return Prisma.sql`CASE WHEN pv."isBestSeller" = true AND pv."isActive" = true AND pv."stock" > 0 THEN 0 ELSE 1 END`;
  }

  return Prisma.sql`CASE WHEN true THEN 0 ELSE 0 END`;
}

function canonicalPriceOrderBySql(sort: ProductListQuery["sort"]): Prisma.Sql {
  if (sort === "newest") return Prisma.sql`ORDER BY m."isNew" DESC, m."createdAt" DESC, m."id" ASC`;
  if (!isPriceSort(sort)) return Prisma.sql`ORDER BY m."popularity" DESC, m."id" ASC`;
  const priceDirection = sort === "price-desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
  return Prisma.sql`ORDER BY m.stock_rank ASC, m.display_price ${priceDirection}, m."createdAt" DESC, m."id" ASC`;
}

async function getCanonicalPricePage(
  query: ProductListQuery,
  context: "default" | "featured" | "bestSeller"
) {
  // Read the matching count and page IDs from the same snapshot, including empty pages.
  return prisma.$transaction(async tx => {
    const [page] = await tx.$queryRaw<Array<{ total: number; ids: string[] }>>(Prisma.sql`
      WITH matching AS MATERIALIZED (
        SELECT p."id", p."isNew", p."createdAt", p."popularity",
               COALESCE(display_variant."price", p."price") AS display_price,
               COALESCE(display_variant.stock_rank, 2) AS stock_rank
        FROM "Product" p
        JOIN "Category" c ON c."id" = p."categoryId"
        LEFT JOIN LATERAL (
          SELECT pv."price",
            CASE WHEN pv."isActive" AND pv."stock" > 0 THEN 0 WHEN pv."isActive" THEN 1 ELSE 2 END AS stock_rank
          FROM "ProductVariant" pv
          WHERE pv."productId" = p."id"
          ORDER BY ${variantContextRankSql(context)}, stock_rank ASC,
            substring(pv."label" || ' ' || pv."unit" FROM '([0-9]+([.][0-9]+)?)')::numeric ASC NULLS LAST,
            pv."sortOrder" ASC, pv."price" ASC, pv."createdAt" ASC, pv."frontendVariantId" ASC
          LIMIT 1
        ) display_variant ON true
        ${buildProductListWhereSql(query)}
        ${query.minPrice !== undefined ? Prisma.sql`AND COALESCE(display_variant."price", p."price") >= ${query.minPrice}` : Prisma.empty}
        ${query.maxPrice !== undefined ? Prisma.sql`AND COALESCE(display_variant."price", p."price") <= ${query.maxPrice}` : Prisma.empty}
      )
      SELECT (SELECT count(*)::int FROM matching) AS total,
        ARRAY(SELECT m."id" FROM matching m ${canonicalPriceOrderBySql(query.sort)}
          LIMIT ${query.limit} OFFSET ${(query.page - 1) * query.limit}) AS ids
    `);
    const ids = page?.ids ?? [];
    const products = ids.length ? await tx.product.findMany({
      where: { id: { in: ids } },
      include: storefrontProductInclude
    }) : [];
    const byId = new Map(products.map(product => [product.id, product]));
    return { total: page?.total ?? 0, products: ids.flatMap(id => byId.get(id) ?? []) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function listProducts(query: ProductListQuery): Promise<ProductListResult> {
  const cacheGeneration = productsListCacheGeneration;
  const cacheKey = getListCacheKey(query);
  const cached = readListCache(cacheKey);
  if (cached) {
    return cached;
  }

  const variantFlagFilters: Array<Record<string, unknown>> = [];

  if (typeof query.featured === "boolean") {
    if (query.featured) {
      variantFlagFilters.push({
        variants: {
          some: {
            isActive: true,
            isFeatured: true,
            stock: {
              gt: 0
            }
          }
        }
      });
    } else {
      variantFlagFilters.push({
        variants: {
          none: {
            isActive: true,
            isFeatured: true,
            stock: {
              gt: 0
            }
          }
        }
      });
    }
  }

  if (typeof query.bestSeller === "boolean") {
    if (query.bestSeller) {
      variantFlagFilters.push({
        variants: {
          some: {
            isActive: true,
            isBestSeller: true,
            stock: {
              gt: 0
            }
          }
        }
      });
    } else {
      variantFlagFilters.push({
        variants: {
          none: {
            isActive: true,
            isBestSeller: true,
            stock: {
              gt: 0
            }
          }
        }
      });
    }
  }

  const lifecycleVariantFilter =
    query.launchStatus === "coming-soon" || query.availability === "coming-soon"
      ? { variants: { some: { isActive: false } } }
      : query.availability === "available" || query.launchStatus === "active" || query.featured === true || query.bestSeller === true
        ? { variants: { some: { isActive: true, stock: { gt: 0 } } } }
        : {};

  const where = {
    isActive: true,
    ...(query.category
      ? {
          category: {
            name: {
              equals: query.category,
              mode: "insensitive" as const
            }
          }
        }
      : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" as const } },
            { tagline: { contains: query.search, mode: "insensitive" as const } },
            { description: { contains: query.search, mode: "insensitive" as const } }
          ]
        }
      : {}),
    ...(typeof query.isNew === "boolean" ? { isNew: query.isNew } : {}),
    ...(variantFlagFilters.length > 0 ? { AND: variantFlagFilters } : {}),
    ...lifecycleVariantFilter
  };

  const context = query.featured ? "featured" : query.bestSeller ? "bestSeller" : "default";
  const needsCanonicalPrice = query.minPrice !== undefined || query.maxPrice !== undefined || isPriceSort(query.sort);
  const { total, products } = needsCanonicalPrice
    ? await getCanonicalPricePage(query, context)
    : await Promise.all([
        prisma.product.count({ where }),
        prisma.product.findMany({
          where,
          include: storefrontProductInclude,
          orderBy: parseSort(query.sort),
          skip: (query.page - 1) * query.limit,
          take: query.limit
        })
      ]).then(([total, products]) => ({ total, products }));

  const result: ProductListResult = {
    data: products.map((product) => mapProduct(product as unknown as StorefrontProductRecord, context)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit)
    }
  };

  // An in-flight read must not repopulate the cache with pre-commit stock.
  if (productsListCacheGeneration === cacheGeneration) writeListCache(cacheKey, result);
  return result;
}

const storefrontProductInclude = {
  category: { select: { name: true } },
  images: { select: { url: true, position: true } },
  variants: {
    select: {
      frontendVariantId: true,
      label: true,
      price: true,
      compareAtPrice: true,
      discountPercent: true,
      unit: true,
      stock: true,
      isFeatured: true,
      isBestSeller: true,
      sortOrder: true,
      isActive: true,
      createdAt: true
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }]
  }
} satisfies Prisma.ProductInclude;

type SearchSuggestion = Pick<ProductApiResponse, "id" | "slug" | "name" | "category" | "tagline" | "image">;

async function rankSearchIds(search: string, limit: number): Promise<string[]> {
  const normalize = (column: Prisma.Sql) => Prisma.sql`LOWER(BTRIM(REGEXP_REPLACE(${column}, '[[:space:]]+', ' ', 'g')))`;
  const query = search.trim().replace(/\s+/g, " ").toLowerCase();
  const literal = escapeLikePattern(query);
  const contains = "%" + literal + "%";
  const starts = literal + "%";
  const match = (column: Prisma.Sql, pattern: string) =>
    Prisma.sql`${normalize(column)} LIKE ${pattern} ESCAPE '\\'`;
  const score = query
    ? Prisma.sql`CASE
        WHEN ${normalize(Prisma.sql`p.name`)} = ${query} THEN 10000
        WHEN ${match(Prisma.sql`p.name`, starts)} THEN 9000
        WHEN ${match(Prisma.sql`p.name`, contains)} THEN 8000
        WHEN EXISTS (SELECT 1 FROM "ProductVariant" v WHERE v."productId"=p.id AND ${match(Prisma.sql`v.label`, contains)}) THEN 6000
        WHEN ${match(Prisma.sql`c.name`, contains)} THEN 4000
        WHEN ${match(Prisma.sql`p.description`, contains)} THEN 2000
        WHEN ${match(Prisma.sql`p.tagline`, contains)} OR ${match(Prisma.sql`p.slug`, contains)} THEN 1000
        ELSE 0 END`
    : Prisma.sql`1`;
  const order = query
    ? Prisma.sql`candidates.score DESC, variants.availability ASC, merit DESC, LOWER(candidates.name), candidates.id`
    : Prisma.sql`merit DESC, variants.availability ASC, candidates.popularity DESC, candidates.id`;
  const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT candidates.id,
           candidates.popularity + CASE WHEN candidates."isFeatured" OR variants.featured THEN 3 ELSE 0 END
           + CASE WHEN candidates."isBestSeller" OR variants.best_seller THEN 2 ELSE 0 END
           + CASE WHEN candidates."reviewCount" > 0 THEN 1 ELSE 0 END AS merit
    FROM (
      SELECT p.id, p.name, p.popularity, p."isFeatured", p."isBestSeller", p."reviewCount", ${score} AS score
      FROM "Product" p JOIN "Category" c ON c.id=p."categoryId"
      WHERE p."isActive"
    ) candidates
    CROSS JOIN LATERAL (
      SELECT COALESCE(MIN(CASE WHEN v."isActive" AND v.stock>0 THEN 0 WHEN v."isActive" THEN 1 ELSE 2 END),2) AS availability,
             COALESCE(BOOL_OR(v."isActive" AND v.stock>0 AND v."isFeatured"),false) AS featured,
             COALESCE(BOOL_OR(v."isActive" AND v.stock>0 AND v."isBestSeller"),false) AS best_seller
      FROM "ProductVariant" v WHERE v."productId"=candidates.id
    ) variants
    WHERE candidates.score>0
    ORDER BY ${order}
    LIMIT ${limit}`);
  return rows.map(row => row.id);
}

export async function getSearchSuggestions(search: string): Promise<SearchSuggestion[]> {
  const ids = await rankSearchIds(search, 7);
  if (!ids.length) return [];
  const matches = await prisma.product.findMany({
    where: { id: { in: ids }, isActive: true },
    select: { id: true, slug: true, name: true, category: { select: { name: true } }, tagline: true, image: true }
  });
  const byId = new Map(matches.map(product => [product.id, { ...product, category: product.category.name }]));
  return ids.flatMap(id => byId.get(id) ?? []);
}

export async function getSearchResults(search: string): Promise<ProductApiResponse[]> {
  const ids = await rankSearchIds(search, 24);
  if (!ids.length) return [];
  const matches = await prisma.product.findMany({
    where: { id: { in: ids }, isActive: true },
    include: storefrontProductInclude
  });
  const byId = new Map(matches.map(product => [product.id, mapProduct(product)]));
  return ids.flatMap(id => byId.get(id) ?? []);
}

export async function getProductBySlug(slug: string): Promise<ProductApiResponse> {
  const product = await prisma.product.findFirst({
    where: {
      slug,
      isActive: true
    },
    include: storefrontProductInclude
  });

  if (!product) {
    throw new HttpError(404, "Product not found");
  }

  return mapProduct(product as unknown as StorefrontProductRecord);
}
