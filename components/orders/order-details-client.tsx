"use client";

import { LoadingPanel } from "@/components/ui/loading-panel";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ApiError, commerceApi } from "@/services/api";
import { SessionRetry } from "@/components/auth/session-retry";
import { useAuthStore } from "@/stores/auth-store";
import { useHasMounted } from "@/hooks/use-has-mounted";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/components/ui/price";
import {
  formatDiscount,
  getOrderSummaryValues,
  paymentStatusLabel,
  totalLabel
} from "@/components/orders/order-receipt-details";
import {
  deriveTrackingState,
  formatOrderDate,
  getOrderItemCount,
  getShippingPreview,
  orderStatusTone,
  type CustomerOrder,
  type OrderDetailResponse
} from "@/components/orders/order-data";
import { OrderItemThumbnail } from "@/components/orders/order-item-thumbnail";
import { OrderTrackingProgress } from "@/components/orders/order-tracking-progress";
import { getPaymentMethodDisplay } from "@/lib/payment-method-display";
import { getRateableItems, ProductRatingDialog } from "@/components/orders/product-rating-dialog";
import { productRatingKey, useProductRatingStore } from "@/stores/product-rating-store";

type DetailSectionKey = "items" | "summary" | "shipping";

function DetailIcon({ kind }: { kind: DetailSectionKey }) {
  if (kind === "shipping") {
    return (
      <svg aria-hidden="true" className="h-6 w-6" fill="none" viewBox="0 0 24 24">
        <path
          d="M12 21s6-5.2 6-11a6 6 0 1 0-12 0c0 5.8 6 11 6 11Z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
        <circle cx="12" cy="10" r="2" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }

  if (kind === "summary") {
    return (
      <svg aria-hidden="true" className="h-6 w-6" fill="none" viewBox="0 0 24 24">
        <path
          d="M7 3.5h10v17H7zM9.5 8h5M9.5 11.5h5M9.5 15h3"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      </svg>
    );
  }

  return (
    <svg aria-hidden="true" className="h-6 w-6" fill="none" viewBox="0 0 24 24">
      <path
        d="M5 8.5h14l-1 11H6l-1-11Zm4 0V7a3 3 0 0 1 6 0v1.5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function DetailCard({
  sectionKey,
  title,
  preview,
  isOpen,
  onToggle,
  children
}: {
  sectionKey: DetailSectionKey;
  title: string;
  preview: ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const contentId = `order-detail-${sectionKey}`;

  return (
    <section className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--mint)]/28">
      <button
        aria-controls={contentId}
        aria-expanded={isOpen}
        className="focus-ring flex w-full items-center gap-3 rounded-xl p-4 text-left md:hidden"
        type="button"
        onClick={onToggle}
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[var(--leaf-deep)]">
          <DetailIcon kind={sectionKey} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold">{title}</span>
          {!isOpen ? <span className="mt-1 block min-w-0 text-xs text-[var(--muted)]">{preview}</span> : null}
        </span>
        <svg
          aria-hidden="true"
          className={`h-5 w-5 shrink-0 transition ${isOpen ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
        >
          <path d="m5 9 7 7 7-7" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        </svg>
      </button>

      <header className="hidden items-center gap-3 p-4 md:flex">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[var(--leaf-deep)]">
          <DetailIcon kind={sectionKey} />
        </span>
        <h2 className="text-lg font-semibold">{title}</h2>
      </header>

      <div
        id={contentId}
        className={`${isOpen ? "block" : "hidden"} border-t border-[var(--line)] p-4 md:block md:border-t-0 md:pt-1`}
      >
        {children}
      </div>
    </section>
  );
}

function OrderSummaryContent({ order }: { order: CustomerOrder }) {
  const values = getOrderSummaryValues(order.pricing);

  return (
    <dl className="space-y-3 text-sm">
      <div className="flex items-center justify-between gap-4">
        <dt className="text-[var(--muted)]">Items subtotal</dt>
        <dd className="font-medium">{formatPrice(values.itemsSubtotal)}</dd>
      </div>
      {order.pricing.baseSavings > 0 ? (
        <div className="flex items-center justify-between gap-4 text-[var(--leaf-deep)]">
          <dt>Product savings</dt>
          <dd className="font-medium">{formatDiscount(order.pricing.baseSavings)}</dd>
        </div>
      ) : null}
      {values.couponDiscount > 0 ? (
        <div className="flex items-center justify-between gap-4 text-[var(--leaf-deep)]">
          <dt className="min-w-0 break-words">{values.couponLabel}</dt>
          <dd className="shrink-0 font-medium">{formatDiscount(values.couponDiscount)}</dd>
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-4">
        <dt className="text-[var(--muted)]">Delivery</dt>
        <dd className="font-medium">{order.pricing.shipping > 0 ? formatPrice(order.pricing.shipping) : "FREE"}</dd>
      </div>
      {order.pricing.gst > 0 ? (
        <div className="flex items-center justify-between gap-4">
          <dt className="text-[var(--muted)]">GST</dt>
          <dd className="font-medium">{formatPrice(order.pricing.gst)}</dd>
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-4 border-t border-[var(--line)] pt-3 text-base font-semibold">
        <dt>{totalLabel(order.payment, order.status)}</dt>
        <dd>{formatPrice(order.pricing.total)}</dd>
      </div>
    </dl>
  );
}

export function OrderDetailsClient({ orderId }: { orderId: string }) {
  const ownerId = useAuthStore((state) => state.user?.id);
  return <OrderDetailsContent key={JSON.stringify([ownerId, orderId])} orderId={orderId} />;
}

function OrderDetailsContent({ orderId }: { orderId: string }) {
  const searchParams = useSearchParams();
  const requestedReviewItemId = searchParams.get("review");
  const hasMounted = useHasMounted();
  const user = useAuthStore((state) => state.user);
  const isHydrating = useAuthStore((state) => state.isHydrating);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);

  const [order, setOrder] = useState<OrderDetailResponse["data"] | null>(null);
  const [openSections, setOpenSections] = useState<Record<DetailSectionKey, boolean>>({
    items: true,
    summary: false,
    shipping: false
  });
  const [activeRatingItemId, setActiveRatingItemId] = useState<string | null | undefined>(undefined);
  const ratings = useProductRatingStore((state) => state.entries);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const ownerId = user?.id;
  useEffect(() => {
    if (!ownerId) return;
    let active = true;
    void commerceApi.orders.byId<OrderDetailResponse>(orderId).then(
      response => { if (active) setOrder(response.data); },
      error => {
        if (active) setErrorMessage(error instanceof ApiError ? error.message : "Unable to load this order right now.");
      }
    );
    return () => { active = false; };
  }, [orderId, ownerId]);

  if (!hasMounted || isHydrating || !hasHydrated || (user && !errorMessage && !order)) {
    return (
      <div className="container-page py-10">
        <SessionRetry><LoadingPanel label="Loading order details..." rows={4} /></SessionRetry>
      </div>
    );
  }

  if (!user) {
    const nextPath = encodeURIComponent(`/orders/${orderId}`);
    return (
      <div className="container-page py-10">
        <section className="rounded-xl border border-[var(--line)] bg-white p-8 text-center">
          <h1 className="editorial-heading text-2xl font-semibold">Login to view this order.</h1>
          <p className="mt-3 text-[var(--muted)]">Order details are available only to the account that placed the order.</p>
          <Button className="mt-6" href={`/auth?next=${nextPath}`}>Login</Button>
        </section>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="container-page py-10">
        <section className="rounded-xl border border-[var(--line)] bg-white p-8 text-center">
          <h1 className="editorial-heading text-2xl font-semibold">Order details unavailable.</h1>
          <p className="mt-3 text-[var(--muted)]">{errorMessage ?? "This order could not be found."}</p>
          <Button className="mt-6" href="/orders" variant="secondary">Back to My Orders</Button>
        </section>
      </div>
    );
  }

  const tracking = deriveTrackingState(order);
  const paymentMethod = getPaymentMethodDisplay(order.payment?.method, order.payment?.status);
  const rateableIds = new Set(getRateableItems(order).map((item) => item.id));
  const requestedProductId = requestedReviewItemId
    ? order.items.find(item => item.id === requestedReviewItemId)?.productId
    : undefined;
  const requestedItemId = order.items.find(item => item.productId === requestedProductId && rateableIds.has(item.id))?.id;
  const selectedRatingId = activeRatingItemId === undefined ? requestedItemId : activeRatingItemId;
  const activeItem = order.items.find(item => item.id === selectedRatingId && rateableIds.has(item.id));
  const itemCount = getOrderItemCount(order);
  const previewItems = order.items.filter((item) => Boolean(item.image)).slice(0, 3);

  return (
    <div className="container-page py-6 sm:py-10 md:py-14">
      <Link className="focus-ring inline-flex items-center gap-2 rounded-lg text-sm font-semibold text-[var(--leaf-deep)]" href="/orders">
        <span aria-hidden="true">←</span>
        Back to My Orders
      </Link>

      <article className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-4 shadow-[0_18px_55px_rgb(23_33_28_/_6%)] sm:p-6">
        <header className="flex flex-col gap-4 border-b border-[var(--line)] pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--coral)]">Order details</p>
            <h1 className="editorial-heading mt-2 break-words text-2xl font-semibold leading-tight sm:text-3xl">Order {order.id}</h1>
            <p className="mt-2 text-sm text-[var(--muted)]">{formatOrderDate(order.createdAt)}</p>
          </div>
          <span className={`w-fit rounded-lg border px-3 py-1.5 text-sm font-semibold ${orderStatusTone(order)}`}>
            {tracking.headline}
          </span>
        </header>

        <section aria-label="Payment summary" className="grid gap-3 border-b border-[var(--line)] py-5 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-[var(--muted)]">{paymentMethod.heading}</p>
            <p className="mt-1 font-semibold">{paymentMethod.label}</p>
          </div>
          {order.payment?.provider ? (
            <div className="sm:border-l sm:border-[var(--line)] sm:pl-4">
              <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Payment provider</p>
              <p className="mt-1 font-semibold">{order.payment.provider}</p>
            </div>
          ) : null}
          <div className="sm:border-l sm:border-[var(--line)] sm:pl-4">
            <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Payment status</p>
            <p className={`mt-1 font-semibold ${tracking.isFailed ? "text-[var(--coral)]" : ""}`}>
              {paymentStatusLabel(order.payment, order.status)}
            </p>
          </div>
        </section>

        <div className="py-5">
          <OrderTrackingProgress order={order} />
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.15fr_0.9fr_1fr]">
          <DetailCard
            isOpen={openSections.items || Boolean(activeItem && activeRatingItemId === undefined)}
            onToggle={() => setOpenSections((current) => ({ ...current, items: !current.items }))}
            preview={
              <span className="flex items-center gap-2">
                {previewItems.length > 0 ? (
                  <span className="flex -space-x-2">
                    {previewItems.map((item) => <OrderItemThumbnail item={item} key={item.id} sizeClass="h-7 w-7" />)}
                  </span>
                ) : null}
                <span>{itemCount} {itemCount === 1 ? "item" : "items"}</span>
              </span>
            }
            sectionKey="items"
            title="Ordered Items"
          >
            <ul className="space-y-4">
              {order.items.map((item) => {
                const entry = ratings[productRatingKey(user.id, item.productId)];
                const review = entry ? entry.confirmed : item.verifiedReview;
                return (
                  <li className="border-b border-[var(--line)] pb-4 last:border-b-0 last:pb-0" key={item.id}>
                    <div className="flex items-start gap-3">
                      <OrderItemThumbnail item={item} sizeClass="h-12 w-12" />
                      <div className="min-w-0 flex-1">
                        <Link className="focus-ring rounded font-semibold leading-5 hover:text-[var(--leaf-deep)]" href={`/product/${item.slug}`}>
                          {item.quantity} x {item.name}
                        </Link>
                        <p className="mt-1 break-words text-xs text-[var(--muted)]">{item.variantLabel}</p>
                        {rateableIds.has(item.id) ? (
                          <button
                            className="focus-ring mt-2 rounded text-xs font-semibold text-[var(--leaf-deep)] underline"
                            type="button"
                            onClick={() => setActiveRatingItemId(item.id)}
                          >
                            {review ? `Rated ${review.rating}/5 · Edit rating` : "Rate product"}
                          </button>
                        ) : null}
                      </div>
                      <span className="shrink-0 text-sm font-semibold">{formatPrice(item.unitPrice * item.quantity)}</span>
                    </div>

                  </li>
                );
              })}
            </ul>
          </DetailCard>

          <DetailCard
            isOpen={openSections.summary}
            onToggle={() => setOpenSections((current) => ({ ...current, summary: !current.summary }))}
            preview={<span>Total: <strong className="text-[var(--foreground)]">{formatPrice(order.pricing.total)}</strong></span>}
            sectionKey="summary"
            title="Order Summary"
          >
            <OrderSummaryContent order={order} />
          </DetailCard>

          <DetailCard
            isOpen={openSections.shipping}
            onToggle={() => setOpenSections((current) => ({ ...current, shipping: !current.shipping }))}
            preview={
              <span className="block">
                <strong className="block truncate text-[var(--foreground)]">{order.shippingAddress.name}</strong>
                <span className="mt-0.5 block truncate">{getShippingPreview(order.shippingAddress)}</span>
              </span>
            }
            sectionKey="shipping"
            title="Ship To"
          >
            <address className="not-italic text-sm leading-6 text-[var(--muted)] break-words">
              <p className="font-semibold text-[var(--foreground)]">{order.shippingAddress.name}</p>
              <p>{order.shippingAddress.addressLine1}</p>
              {order.shippingAddress.addressLine2 ? <p>{order.shippingAddress.addressLine2}</p> : null}
              <p>
                {order.shippingAddress.city}{order.shippingAddress.state ? `, ${order.shippingAddress.state}` : ""} - {order.shippingAddress.pincode}
              </p>
              <p>{order.shippingAddress.country}</p>
              <p className="mt-1">Phone: {order.shippingAddress.phone}</p>
            </address>
          </DetailCard>
        </div>

        {activeItem ? (
          <ProductRatingDialog key={`${user.id}:${activeItem.id}`} userId={user.id} orderId={order.id} items={[activeItem]} onClose={() => setActiveRatingItemId(null)} />
        ) : null}
        {errorMessage ? (
          <p className="mt-4 text-sm font-semibold text-[var(--coral)]" role="status">{errorMessage}</p>
        ) : null}
      </article>
    </div>
  );
}
