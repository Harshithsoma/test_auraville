"use client";

import { create } from "zustand";
import type { VerifiedReview } from "@/components/orders/order-data";
import { ApiError, commerceApi } from "@/services/api";
import { useAuthStore } from "@/stores/auth-store";

export type RatingTarget = {
  orderId: string;
  orderItemId: string;
  productId: string;
};

type RatingEntry = {
  confirmed: VerifiedReview | null;
  desired: number | null;
  error: string | null;
  retryRating: number | null;
  saved: boolean;
};

type RatingResponse = { data: { reviewId: string; message: string } };
type RatingState = { entries: Record<string, RatingEntry | undefined> };

export const useProductRatingStore = create<RatingState>(() => ({ entries: {} }));
const queues = new Map<string, RatingTarget & { rating: number }>();
const active = new Set<string>();

export function productRatingKey(userId: string, productId: string) {
  return JSON.stringify([userId, productId]);
}

function setEntry(key: string, entry: RatingEntry) {
  useProductRatingStore.setState(({ entries }) => ({ entries: { ...entries, [key]: entry } }));
}

export function updateConfirmedReview(userId: string, productId: string, review: VerifiedReview) {
  const key = productRatingKey(userId, productId);
  const current = useProductRatingStore.getState().entries[key];
  setEntry(key, {
    desired: null, error: null, retryRating: null, saved: false,
    ...current,
    confirmed: { ...review, rating: current?.confirmed?.rating ?? review.rating }
  });
}

export async function selectProductRating(
  userId: string,
  target: RatingTarget,
  rating: number,
  initial: VerifiedReview | null
) {
  if (useAuthStore.getState().user?.id !== userId) return;
  const key = productRatingKey(userId, target.productId);
  const current = useProductRatingStore.getState().entries[key];
  const confirmed = current ? current.confirmed : initial;
  if (current?.desired === rating || (!active.has(key) && !current?.error && confirmed?.rating === rating)) return;

  queues.set(key, { ...target, rating });
  setEntry(key, { confirmed, desired: rating, error: null, retryRating: null, saved: false });
  if (active.has(key)) return;
  active.add(key);

  // Keep one write in flight per account/product, even when its editor unmounts.
  try {
    while (queues.has(key)) {
      const pending = queues.get(key)!;
      queues.delete(key);
      if (useAuthStore.getState().user?.id !== userId) {
        const entry = useProductRatingStore.getState().entries[key]!;
        setEntry(key, { ...entry, desired: null, saved: false });
        break;
      }

      try {
        const response = await commerceApi.reviews.verifiedRate<RatingResponse, RatingTarget & { rating: number }>(pending);
        const entry = useProductRatingStore.getState().entries[key]!;
        const queued = queues.get(key);
        if (queued?.rating === pending.rating) queues.delete(key);
        const desired = queues.get(key)?.rating ?? null;
        setEntry(key, {
          confirmed: {
            subject: null, body: "", textStatus: "NONE",
            ...entry.confirmed,
            reviewId: response.data.reviewId,
            rating: pending.rating
          },
          desired, error: null, retryRating: null, saved: desired === null
        });
      } catch (error) {
        if (queues.has(key)) continue;
        const entry = useProductRatingStore.getState().entries[key]!;
        setEntry(key, {
          ...entry,
          desired: null,
          error: error instanceof ApiError ? error.message : "We couldn't save your rating.",
          retryRating: pending.rating,
          saved: false
        });
      }
    }
  } finally {
    active.delete(key);
  }
}
