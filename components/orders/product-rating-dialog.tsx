"use client";

import { useEffect, useId, useRef, useState } from "react";
import { OrderItemThumbnail } from "@/components/orders/order-item-thumbnail";
import { deriveTrackingState, type CustomerOrder, type CustomerOrderItem } from "@/components/orders/order-data";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import {
  productRatingKey, selectProductRating, updateConfirmedReview, useProductRatingStore
} from "@/stores/product-rating-store";
import { ApiError, commerceApi } from "@/services/api";

export function getRateableItems(order: CustomerOrder) {
  if (order.status !== "delivered" || deriveTrackingState(order).isStopped) return [];
  const unique = new Map<string, CustomerOrderItem>();
  for (const item of order.items) {
    if (item.canRate && !unique.has(item.productId)) unique.set(item.productId, item);
  }
  return [...unique.values()];
}

function ProductRatingEditor({ userId, orderId, item }: { userId: string; orderId: string; item: CustomerOrderItem }) {
  const entry = useProductRatingStore((state) => state.entries[productRatingKey(userId, item.productId)]);
  const review = entry ? entry.confirmed : item.verifiedReview;
  const selected = entry?.desired ?? review?.rating ?? 0;
  const saving = entry?.desired != null;
  const [subject, setSubject] = useState(review?.subject ?? "");
  const [body, setBody] = useState(review?.body ?? "");
  const [isSavingText, setIsSavingText] = useState(false);
  const [textMessage, setTextMessage] = useState("");
  const [textError, setTextError] = useState(false);
  const labelId = useId();

  function select(rating: number) {
    void selectProductRating(userId, { orderId, orderItemId: item.id, productId: item.productId }, rating, review);
  }

  async function submitText() {
    if (!review || saving || isSavingText) return;
    const nextSubject = subject.trim() || undefined;
    const nextBody = body.trim() || undefined;
    if (!nextSubject && !nextBody) return;

    setIsSavingText(true);
    setTextMessage("");
    setTextError(false);
    try {
      const response = await commerceApi.reviews.verifiedText<
        { data: { message: string } },
        { reviewId: string; subject?: string; body?: string }
      >({ reviewId: review.reviewId, subject: nextSubject, body: nextBody });
      updateConfirmedReview(userId, item.productId, {
        ...review, subject: nextSubject ?? review.subject, body: nextBody ?? review.body, textStatus: "PENDING"
      });
      setTextMessage(response.data.message);
    } catch (error) {
      setTextError(true);
      setTextMessage(error instanceof ApiError ? error.message : "We couldn't submit your written review. Try again.");
    } finally {
      setIsSavingText(false);
    }
  }

  return (
    <section className="min-w-0 rounded-xl border border-[var(--line)] bg-white p-3 sm:p-4" aria-labelledby={labelId}>
      <div className="flex items-center gap-3">
        <OrderItemThumbnail item={item} />
        <h3 className="min-w-0 break-words text-sm font-semibold" id={labelId}>{item.name}</h3>
      </div>
      <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label={`Star rating for ${item.name}`}>
        {[1, 2, 3, 4, 5].map((rating) => (
          <button
            aria-label={`Rate ${rating} ${rating === 1 ? "star" : "stars"}`}
            aria-pressed={selected === rating}
            className={`focus-ring inline-flex h-11 w-11 items-center justify-center rounded-lg text-2xl leading-none hover:bg-[var(--mint)] ${rating <= selected ? "text-[var(--gold)]" : "text-[var(--muted)]"}`}
            key={rating}
            type="button"
            onClick={() => select(rating)}
          >
            <span aria-hidden="true">{rating <= selected ? "★" : "☆"}</span>
          </button>
        ))}
      </div>
      <p className="min-h-5 text-xs text-[var(--muted)]" role="status">
        {saving ? "Saving rating…" : entry?.saved ? `Rating saved · ${review?.rating}/5` : review ? `Your rating: ${review.rating}/5` : "Select a star to save your rating."}
      </p>
      {entry?.error && entry.retryRating !== null ? (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-[var(--coral)]">
          <p role="alert">{entry.error}</p>
          <button className="focus-ring min-h-9 rounded font-semibold underline" type="button" onClick={() => select(entry.retryRating!)}>
            Retry {entry.retryRating}-star rating
          </button>
        </div>
      ) : null}
      {review ? (
        <details className="mt-2 border-t border-[var(--line)] pt-2">
          <summary className="focus-ring cursor-pointer rounded py-1 text-xs font-semibold text-[var(--leaf-deep)]">
            Written review (optional){review.textStatus !== "NONE" ? ` · ${review.textStatus.toLowerCase()}` : ""}
          </summary>
          <label className="mt-3 block text-xs font-semibold">
            Subject (optional)
            <Input className="mt-1" maxLength={80} value={subject} onChange={(event) => setSubject(event.target.value)} />
          </label>
          <label className="mt-3 block text-xs font-semibold">
            Your experience (optional)
            <Textarea className="mt-1 min-h-20" maxLength={300} value={body} onChange={(event) => setBody(event.target.value)} />
          </label>
          <Button className="mt-3" type="button" disabled={saving || isSavingText || (!subject.trim() && !body.trim())} onClick={() => void submitText()}>
            {isSavingText ? "Submitting…" : "Submit written review"}
          </Button>
          {textMessage ? <p className={`mt-2 text-xs ${textError ? "text-[var(--coral)]" : "text-[var(--muted)]"}`} role={textError ? "alert" : "status"}>{textMessage}</p> : null}
        </details>
      ) : null}
    </section>
  );
}

export function ProductRatingDialog({ userId, orderId, items, onClose }: {
  userId: string; orderId: string; items: CustomerOrderItem[]; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    const previousFocus = document.activeElement;
    if (!element?.open) element?.showModal();
    return () => {
      element?.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  return (
    <dialog
      aria-labelledby={titleId}
      className="fixed inset-x-0 bottom-0 m-0 max-h-[88dvh] w-full max-w-none overflow-y-auto scroll-pt-24 overscroll-contain rounded-t-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-0 text-[var(--foreground)] shadow-xl backdrop:bg-black/45 sm:inset-0 sm:m-auto sm:max-w-lg sm:rounded-[var(--radius-panel)]"
      ref={dialog}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[var(--line)] bg-[var(--surface)] p-4">
        <div>
          <h2 className="text-lg font-semibold" id={titleId}>{items.length === 1 ? "Rate product" : "Rate purchased products"}</h2>
          <p className="text-xs text-[var(--muted)]">Order {orderId}</p>
        </div>
        <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
      </header>
      <div className="space-y-3 p-4">
        {items.map((item) => <ProductRatingEditor key={item.productId} userId={userId} orderId={orderId} item={item} />)}
      </div>
    </dialog>
  );
}
