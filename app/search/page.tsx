import type { Metadata } from "next";
import { SearchClient } from "@/components/search/search-client";
import { commerceApi } from "@/services/api";
import type { Product } from "@/types/product";
import { sortProductsByName } from "@/lib/product-name-sort";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Search",
  description: "Search Auraville products and upcoming palmyra sprout launches.",
  alternates: {
    canonical: absoluteUrl("/search")
  },
  robots: {
    index: false,
    follow: true
  }
};

export const dynamic = "force-dynamic";

type SearchPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const rawSearch = resolvedSearchParams.search;
  const initialQuery = typeof rawSearch === "string" ? rawSearch.trim().slice(0, 80).replace(/\s+/g, " ") : "";
  let initialProducts: Product[] = [];
  let initialError = false;

  try {
    const response = await commerceApi.products.search<{ data: Product[] }>(initialQuery, "results");
    initialProducts = initialQuery ? response.data : sortProductsByName(response.data);
  } catch {
    initialError = true;
  }

  return (
    <div className="container-page py-8 md:py-12">
      {initialQuery ? (
        <div className="mb-8 max-w-3xl">
          <h1 className="editorial-heading break-words text-3xl leading-tight sm:text-4xl">
            Search results for “{initialQuery}”
          </h1>
          <p className="mt-3 text-sm text-[var(--muted)]">
            {initialError ? "Search results are temporarily unavailable." : `${initialProducts.length} ${initialProducts.length === 1 ? "product" : "products"} found`}
          </p>
        </div>
      ) : (
        <div className="mb-10 max-w-2xl">
          <p className="text-sm font-semibold uppercase text-[var(--coral)]">Search</p>
          <h1 className="editorial-heading mt-2 text-4xl leading-tight sm:text-5xl">
            Find products and upcoming launches.
          </h1>
        </div>
      )}
      <SearchClient
        key={initialQuery}
        initialError={initialError}
        initialProducts={initialProducts}
        initialQuery={initialQuery}
        showSearchInput={!initialQuery}
      />
    </div>
  );
}
