import { parseShopFilters, SHOP_PAGE_SIZE, type ShopQueryParams } from "@/lib/shop-filters";
import type { Metadata } from "next";
import { ProductGridClient } from "@/components/product/product-grid-client";
import { fetchCategories, fetchProducts } from "@/lib/catalog-api";
import { absoluteUrl, defaultShareImageUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Buy Palmyra Sprouts Snacks Online",
  description:
    "Shop Auraville Palmyra Sprouts snacks online. Buy healthy Indian snacks with dates, palm jaggery, gluten free choices, and fiber rich ingredients.",
  alternates: {
    canonical: absoluteUrl("/products")
  },
  openGraph: {
    title: "Buy Palmyra Sprouts Snacks Online",
    description:
      "Shop Auraville Palmyra Sprouts snacks online. Buy healthy Indian snacks with dates, palm jaggery, gluten free choices, and fiber rich ingredients.",
    url: absoluteUrl("/products"),
    images: [{ url: defaultShareImageUrl(), width: 1200, height: 630, alt: "Auraville Palmyra Sprouts snacks" }]
  },
  twitter: {
    card: "summary_large_image",
    title: "Buy Palmyra Sprouts Snacks Online",
    description:
      "Shop Auraville Palmyra Sprouts snacks online. Buy healthy Indian snacks with dates, palm jaggery, gluten free choices, and fiber rich ingredients.",
    images: [defaultShareImageUrl()]
  }
};

export const dynamic = "force-dynamic";
export default async function ProductsPage({ searchParams }: { searchParams: Promise<ShopQueryParams> }) {
  const params = await searchParams;
  const { filters, error } = parseShopFilters(params);
  const [products, categories] = await Promise.allSettled([
    error ? Promise.resolve(null) : fetchProducts({ ...filters, page: 1, limit: SHOP_PAGE_SIZE }),
    fetchCategories()
  ]);
  const result = products.status === "fulfilled" ? products.value : null;
  const loadError = error ?? (products.status === "rejected" ? "Unable to load products right now." : undefined);

  return (
    <div className="container-page py-12 md:py-16">
      <div className="max-w-3xl">
        <p className="text-sm font-semibold uppercase text-[var(--coral)]">Shop Auraville</p>
        <h1 className="mt-4 text-4xl font-semibold leading-tight sm:text-5xl">
          Shop the palmyra sprout range.
        </h1>
        <p className="mt-5 text-base leading-7 text-[var(--muted)]">
          The energy bar is ready to buy now. The rest of the shelf is marked clearly as coming soon.
        </p>
      </div>
      <div className="mt-10">
        <ProductGridClient
          key={JSON.stringify(params)}
          filters={filters}
          initialCategories={categories.status === "fulfilled" ? categories.value.data : []}
          initial={result}
          initialError={loadError}
        />
      </div>
    </div>
  );
}
