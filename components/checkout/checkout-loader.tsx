"use client";

import { LoadingPanel } from "@/components/ui/loading-panel";
import dynamic from "next/dynamic";

const CheckoutClient = dynamic(() => import("@/components/checkout/checkout-client"), {
  ssr: false,
  loading: () => <LoadingPanel label="Preparing checkout..." rows={4} />
});

export function CheckoutLoader() {
  return <CheckoutClient />;
}
