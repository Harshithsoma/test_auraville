import { fetchProducts } from "@/lib/catalog-api";
import { products as fallbackProducts } from "@/lib/products";
import { sortStorefrontProducts } from "@/lib/storefront-product-order";
import { ProductShelfCarousel } from "@/components/product/product-shelf-carousel";

export async function loadFeaturedProducts() {
  try {
    const response = await fetchProducts({
      featured: true,
      sort: "popular",
      limit: 12
    });
    return response.data;
  } catch {
    return process.env.NODE_ENV === "production"
      ? []
      : sortStorefrontProducts(fallbackProducts.filter((product) => product.isFeatured));
  }
}

export async function FeaturedProducts({ products }: { products: ReturnType<typeof loadFeaturedProducts> }) {
  const featuredProducts = await products;

  if (featuredProducts.length === 0) {
    return null;
  }

  return (
    <section className="container-page py-8 sm:py-12" aria-labelledby="featured-products">
      <h2 id="featured-products" className="mb-5 text-center text-2xl font-bold sm:mb-7 sm:text-3xl">
        Our Products
      </h2>
      <ProductShelfCarousel products={featuredProducts} variantContext="featured" />
    </section>
  );
}
