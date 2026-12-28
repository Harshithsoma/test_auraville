"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, commerceApi } from "@/services/api";
import type { Product } from "@/types/product";
import { ProductCard } from "@/components/product/product-card";
import { Input } from "@/components/ui/input";

type SearchClientProps = {
  initialProducts: Product[];
  initialError: boolean;
  initialQuery: string;
  showSearchInput: boolean;
};

const SEARCH_DEBOUNCE_MS = 150;

export function SearchClient({ initialProducts, initialQuery, showSearchInput, initialError }: SearchClientProps) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [attempt, setAttempt] = useState(0);
  const search = query.trim().replace(/\s+/g, " ");
  const [response, setResponse] = useState<{ search: string; data: Product[]; error?: string } | null>(null);
  const current = response?.search === search ? response : null;
  const results = current?.data ?? (search === initialQuery ? initialProducts : []);
  const isLoading = showSearchInput && search !== initialQuery && !current;
  const errorMessage = current?.error ?? (search === initialQuery && initialError ? "Unable to load search results right now." : null);

  useEffect(() => {
    if (!showSearchInput || search === initialQuery) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const result = await commerceApi.products.search<{ data: Product[] }>(search, "results", controller.signal);
        if (!controller.signal.aborted) setResponse({ search, data: result.data });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResponse({ search, data: [], error: error instanceof ApiError ? error.message : "Unable to search products right now." });
        }
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [showSearchInput, search, initialQuery, attempt]);

  return (
    <section>
      {showSearchInput ? (
        <label className="block max-w-2xl">
          <span className="text-sm font-semibold">Search Auraville</span>
          <Input
            autoFocus
            className="mt-2"
            placeholder="Search energy bar, cookies, laddu..."
            maxLength={80}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      ) : null}
      {errorMessage ? (
        <div className="mt-4 rounded-lg border border-[#e7c9c6] bg-[#fff7f7] px-4 py-3 text-sm text-[#a84843]">
          <p role="status">{errorMessage}</p>
          <button type="button" className="focus-ring mt-2 underline" onClick={() => {
            if (search === initialQuery) router.refresh();
            else { setResponse(null); setAttempt(value => value + 1); }
          }}>Retry search</button>
        </div>
      ) : null}
      {isLoading ? <p role="status" className="mt-4 text-sm text-[var(--muted)]">Searching...</p> : null}
      {!query.trim() ? <p className="mt-5 text-sm text-[var(--muted)]">{results.length} results</p> : null}
      {isLoading || (errorMessage && results.length === 0) ? null : results.length === 0 ? (
        <div className="mt-8 rounded-lg border border-[var(--line)] bg-white p-8 text-center">
          <h2 className="text-xl font-semibold">
            {query.trim() ? `No products found for “${query.trim()}”` : "No products found."}
          </h2>
          <p className="mt-2 text-sm text-[var(--muted)]">Try a different keyword or browse all products.</p>
          <Link
            className="focus-ring mt-4 inline-flex h-10 items-center justify-center rounded-lg border border-[var(--line)] px-4 text-sm font-semibold"
            href="/products"
          >
            Browse all products
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {results.map((product) => (
            <div key={product.id} className="w-full max-w-[292px] justify-self-center">
              <ProductCard product={product} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
