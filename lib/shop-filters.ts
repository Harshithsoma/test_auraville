import type { ProductsListQuery } from "./catalog-api";

export const SHOP_PAGE_SIZE = 12;
export const MAX_CATALOG_PRICE = 2147483647;
type ShopSort = NonNullable<ProductsListQuery["sort"]>;
export type ShopFilters = { category?: string; search?: string; sort: ShopSort; minPrice?: number; maxPrice?: number };
export type ShopQueryParams = Record<string, string | string[] | undefined>;

export function parseShopFilters(params: ShopQueryParams): { filters: ShopFilters; error?: string } {
  const sort: ShopSort = params.sort === "price-asc" || params.sort === "price-desc" || params.sort === "popular"
    ? params.sort : "newest";
  const filters: ShopFilters = {
    sort,
    category: typeof params.category === "string" ? params.category.trim() || undefined : undefined,
    search: typeof params.search === "string" ? params.search.trim() || undefined : undefined
  };
  const { minPrice, maxPrice } = params;
  const parse = (value: string | string[] | undefined) =>
    typeof value === "string" && /^\d{1,10}$/.test(value) && Number(value) <= MAX_CATALOG_PRICE ? Number(value) : undefined;
  filters.minPrice = parse(minPrice);
  filters.maxPrice = parse(maxPrice);
  if ((minPrice !== undefined && filters.minPrice === undefined) ||
      (maxPrice !== undefined && filters.maxPrice === undefined) ||
      (filters.minPrice !== undefined && filters.maxPrice !== undefined && filters.minPrice > filters.maxPrice)) {
    return { filters, error: "Enter a valid price range in whole rupees, with the minimum no higher than the maximum." };
  }
  return { filters };
}

export function shopUrl(filters: ShopFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && !(key === "sort" && value === "newest")) params.set(key, String(value));
  }
  const query = params.toString();
  return query ? "/products?" + query : "/products";
}
