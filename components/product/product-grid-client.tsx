"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { fetchProducts, type ProductsListResponse } from "@/lib/catalog-api";
import { MAX_CATALOG_PRICE, parseShopFilters, shopUrl, SHOP_PAGE_SIZE, type ShopFilters } from "@/lib/shop-filters";
import { ProductCard } from "@/components/product/product-card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

type ProductGridClientProps = {
  filters: ShopFilters;
  initial: ProductsListResponse | null;
  initialCategories: string[];
  initialError?: string;
};

export function ProductGridClient({ filters, initial, initialCategories, initialError }: ProductGridClientProps) {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  const [minPrice, setMinPrice] = useState(filters.minPrice?.toString() ?? "");
  const [maxPrice, setMaxPrice] = useState(filters.maxPrice?.toString() ?? "");
  const [extra, setExtra] = useState<ProductsListResponse["data"]>([]);
  const [nextPagination, setPagination] = useState<ProductsListResponse["pagination"]>();
  const pagination = nextPagination ?? initial?.pagination;
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const loadInProgress = useRef(false);
  const visibleProducts = [...(initial?.data ?? []), ...extra];
  const categories = Array.from(new Set([...initialCategories, ...(filters.category ? [filters.category] : [])]));

  const priceActive = filters.minPrice !== undefined || filters.maxPrice !== undefined;
  const hasFilters = Boolean(filters.category || filters.search || priceActive || filters.sort !== "newest");

  function navigate(next: ShopFilters) {
    setError(undefined);
    const link = shopUrl(next);
    if (link === window.location.pathname + window.location.search) {
      if (initialError) startNavigation(() => router.refresh());
      return;
    }
    startNavigation(() => router.push(link, { scroll: false }));
  }

  function applyPrices(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseShopFilters({
      ...filters,
      minPrice: minPrice.trim() || undefined,
      maxPrice: maxPrice.trim() || undefined
    });
    if (parsed.error) { setError(parsed.error); return; }
    navigate(parsed.filters);
  }

  async function loadMore() {
    if (!pagination || pagination.page >= pagination.totalPages || loadInProgress.current || navigating) return;
    loadInProgress.current = true;
    setIsLoadingMore(true);
    setError(undefined);
    try {
      const result = await fetchProducts({ ...filters, page: pagination.page + 1, limit: SHOP_PAGE_SIZE });
      setExtra(current => {
        const seen = new Set([...(initial?.data ?? []), ...current].map(product => product.id));
        return [...current, ...result.data.filter(product => !seen.has(product.id))];
      });
      setPagination(result.pagination);
    } catch {
      setError("Unable to load more products right now.");
    } finally {
      setIsLoadingMore(false);
      loadInProgress.current = false;
    }
  }

  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
      <details className="group panel-surface h-fit min-w-0 p-4 lg:sticky lg:top-28">
        <summary className="focus-ring flex min-h-11 cursor-pointer items-center justify-between gap-2 font-semibold">
          Filters and sort <span aria-hidden="true" className="text-sm text-[var(--muted)]"><span className="group-open:hidden">+</span><span className="hidden group-open:inline">−</span></span>
        </summary>
        <div className="mt-3 border-t border-[var(--line)] pt-3">
        <div>
          <label className="text-sm font-semibold" htmlFor="category">Category</label>
          <Select className="mt-2" id="category" value={filters.category ?? ""} disabled={navigating}
            onChange={event => navigate({ ...filters, category: event.target.value || undefined })}>
            <option value="">All categories</option>
            {categories.map(category => <option key={category} value={category}>{category}</option>)}
          </Select>
        </div>
        <div className="mt-6">
          <label className="text-sm font-semibold" htmlFor="sort">Sort</label>
          <Select className="mt-2" id="sort" value={filters.sort} disabled={navigating}
            onChange={event => navigate({ ...filters, sort: event.target.value as ShopFilters["sort"] })}>
            <option value="popular">Popular</option>
            <option value="newest">Newest</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
          </Select>
        </div>
        <form className="mt-6" onSubmit={applyPrices}>
          <fieldset disabled={navigating}>
            <legend className="text-sm font-semibold">Price range (₹)</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="text-xs text-[var(--muted)]">
                Minimum price
                <Input className="mt-1" type="number" min={0} max={MAX_CATALOG_PRICE} step={1}
                  value={minPrice} onChange={event => setMinPrice(event.target.value)} />
              </label>
              <label className="text-xs text-[var(--muted)]">
                Maximum price
                <Input className="mt-1" type="number" min={0} max={MAX_CATALOG_PRICE} step={1}
                  value={maxPrice} onChange={event => setMaxPrice(event.target.value)} />
              </label>
            </div>
            <Button className="mt-3 w-full" type="submit" variant="secondary">Apply price range</Button>
          </fieldset>
        </form>
      </div>
      </details>

      <section className="min-w-0" aria-label="Catalog results">
        <div className="flex flex-col justify-between gap-3 border-b border-[var(--line)] pb-5 sm:flex-row sm:items-center">
          <p role="status" className="text-sm text-[var(--muted)]">
            {navigating ? "Updating products..." : pagination
              ? `${visibleProducts.length} shown of ${pagination.total} ${pagination.total === 1 ? "product" : "products"}`
              : "Products unavailable"}
          </p>
          {hasFilters ? <Button type="button" variant="ghost" disabled={navigating} onClick={() => {
            setMinPrice(""); setMaxPrice("");
            navigate({ sort: "newest" });
          }}>Clear filters</Button> : null}
        </div>

        {hasFilters ? (
          <p className="mt-3 break-words text-sm text-[var(--muted)]">
            Applied: {filters.category ?? "All categories"}
            {filters.search ? ` · Search: ${filters.search}` : ""}
            {filters.minPrice !== undefined ? ` · Min ₹${filters.minPrice}` : ""}
            {filters.maxPrice !== undefined ? ` · Max ₹${filters.maxPrice}` : ""}
            {filters.sort === "price-asc" ? " · Price: low to high" : filters.sort === "price-desc" ? " · Price: high to low" : filters.sort === "popular" ? " · Popular" : ""}
          </p>
        ) : null}
        {error || initialError ? (
          <div role="status" className="mt-6 rounded-lg border border-[var(--line)] bg-[var(--rose)] p-4 text-sm text-[var(--coral)]">
            {error ?? initialError}
            {initialError && !initial ? (
              <button className="focus-ring ml-2 underline" type="button"
                onClick={() => startNavigation(() => router.refresh())}>Retry</button>
            ) : null}
          </div>
        ) : null}

        {visibleProducts.length ? (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visibleProducts.map((product, index) => (
              <ProductCard key={product.id} priority={index < 3} product={product} />
            ))}
          </div>
        ) : !initialError && !navigating ? (
          <div className="mt-8 rounded-lg border border-[var(--line)] bg-white p-8 text-center">
            <h2 className="text-xl font-semibold">No products match this filter.</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">Clear filters to see the full palmyra range.</p>
          </div>
        ) : null}

        {pagination && pagination.page < pagination.totalPages ? (
          <div className="mt-10 flex justify-center">
            <Button type="button" variant="secondary" disabled={navigating || isLoadingMore} onClick={() => void loadMore()}>
              {isLoadingMore ? "Loading..." : "Load more"}
            </Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
