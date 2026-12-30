import type { Metadata } from "next";
import { CartLoader } from "@/components/cart/cart-loader";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Cart",
  description: "Review selected Auraville products, update quantities, and continue to checkout.",
  alternates: {
    canonical: absoluteUrl("/cart")
  },
  robots: {
    index: false,
    follow: true
  }
};

export default function CartPage() {
  return (
    <div className="container-page py-7 md:py-12">
      <div className="max-w-2xl">
        <p className="text-sm font-semibold uppercase text-[var(--coral)]">Cart</p>
        <h1 className="editorial-heading mt-2 text-3xl leading-tight sm:text-4xl">Your cart</h1>
      </div>
      <div className="mt-6">
        <CartLoader />
      </div>
    </div>
  );
}
