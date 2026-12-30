"use client";

import { LoadingPanel } from "@/components/ui/loading-panel";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, commerceApi } from "@/services/api";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

type AdminReview = {
  id: string;
  productId: string | null;
  userId: string | null;
  name: string;
  email: string | null;
  rating: number;
  subject: string | null;
  body: string;
  isApproved: boolean;
  reviewType: "GENERAL_TESTIMONIAL" | "VERIFIED_PRODUCT";
  moderationStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
  product: { id: string; name: string } | null;
  verifiedPurchase: { orderId: string | null; variantLabel: string | null } | null;
  createdAt: string;
  updatedAt: string;
};

type ListReviewsResponse = {
  data: AdminReview[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

type ApproveReviewResponse = {
  data: AdminReview;
};

type DeleteReviewResponse = {
  data: {
    id: string;
    deleted: boolean;
    textRejected: boolean;
  };
};

type Filters = {
  isApproved: "all" | "true" | "false";
  productId: string;
};

const defaultFilters: Filters = {
  isApproved: "all",
  productId: ""
};

function formatDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "-";
  }

  return parsed.toLocaleString();
}

function toBooleanFilter(value: Filters["isApproved"]): boolean | undefined {
  if (value === "all") return undefined;
  return value === "true";
}

export function AdminReviewsClient() {
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const listRequestId = useRef(0);
  const [isLoading, setIsLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyReviewId, setBusyReviewId] = useState<string | null>(null);

  const query = useMemo(
    () => ({
      page,
      limit,
      isApproved: toBooleanFilter(filters.isApproved),
      productId: filters.productId.trim() || undefined
    }),
    [filters.isApproved, filters.productId, limit, page]
  );

  const loadReviews = useCallback(async () => {
    const requestId = ++listRequestId.current;
    setIsLoading(true);
    setListError(null);

    try {
      const response = await commerceApi.admin.reviews.list<ListReviewsResponse>(query);
      if (requestId !== listRequestId.current) return;
      setReviews(response.data);
      setPagination(response.pagination);
    } catch (error) {
      if (requestId !== listRequestId.current) return;
      if (error instanceof ApiError) {
        setListError(error.message);
      } else {
        setListError("Unable to load reviews.");
      }
    } finally {
      if (requestId === listRequestId.current) setIsLoading(false);
    }
  }, [query]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  async function approveReview(reviewId: string) {
    setBusyReviewId(reviewId);
    setActionError(null);
    setMessage(null);

    try {
      await commerceApi.admin.reviews.approve<ApproveReviewResponse>(reviewId);
      await loadReviews();
      setMessage("Review approved.");
    } catch (error) {
      if (error instanceof ApiError) {
        setActionError(error.message);
      } else {
        setActionError("Unable to approve review.");
      }
    } finally {
      setBusyReviewId(null);
    }
  }

  async function deleteReview(review: AdminReview) {
    const isVerified = review.reviewType === "VERIFIED_PRODUCT";
    const prompt = isVerified
      ? "Reject this written review? The verified star rating will remain."
      : "Delete this general testimonial permanently?";

    if (!window.confirm(prompt)) {
      return;
    }

    setBusyReviewId(review.id);
    setActionError(null);
    setMessage(null);

    try {
      const response = await commerceApi.admin.reviews.delete<DeleteReviewResponse>(review.id);
      await loadReviews();
      setMessage(response.data.textRejected ? "Written review rejected; star rating preserved." : "Review deleted.");
    } catch (error) {
      if (error instanceof ApiError) {
        setActionError(error.message);
      } else {
        setActionError(isVerified ? "Unable to reject written review." : "Unable to delete review.");
      }
    } finally {
      setBusyReviewId(null);
    }
  }

  return (
    <section className="rounded-lg border border-[var(--line)] bg-white p-5 md:p-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase text-[var(--coral)]">Admin</p>
          <h1 className="mt-1 text-2xl font-semibold">Reviews</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">Moderate testimonials and optional text from verified product ratings.</p>
        </div>
        <Button type="button" variant="secondary" onClick={() => void loadReviews()}>
          Refresh
        </Button>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label>
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Approval</span>
          <Select
            className="mt-2"
            value={filters.isApproved}
            onChange={(event) => {
              setPage(1);
              setFilters((current) => ({
                ...current,
                isApproved: event.target.value as Filters["isApproved"]
              }));
            }}
          >
            <option value="all">All</option>
            <option value="true">Approved</option>
            <option value="false">Pending</option>
          </Select>
        </label>

        <label>
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Product Id</span>
          <Input
            className="mt-2"
            placeholder="optional productId"
            value={filters.productId}
            onChange={(event) => {
              setPage(1);
              setFilters((current) => ({ ...current, productId: event.target.value }));
            }}
          />
        </label>

        <label>
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Items/Page</span>
          <Select
            className="mt-2"
            value={String(limit)}
            onChange={(event) => {
              setPage(1);
              setLimit(Number(event.target.value));
            }}
          >
            <option value="10">10</option>
            <option value="20">20</option>
            <option value="50">50</option>
          </Select>
        </label>
      </div>

      {message ? (
        <div className="mt-4 rounded-lg border border-[var(--line)] bg-[var(--mint)] p-3 text-sm text-[var(--leaf-deep)]">
          {message}
        </div>
      ) : null}
      {actionError ? (
        <div className="mt-4 rounded-lg border border-[#e7c9c6] bg-[#fff7f7] p-3 text-sm text-[var(--coral)]">
          {actionError}
        </div>
      ) : null}
      {listError ? (
        <div className="mt-4 rounded-lg border border-[#e7c9c6] bg-[#fff7f7] p-3 text-sm text-[var(--coral)]">
          {listError}
        </div>
      ) : null}

      {isLoading && reviews.length > 0 ? (
          <p className="sr-only" role="status">Refreshing reviews...</p>
        ) : null}
        {isLoading && reviews.length === 0 ? (
          <div className="mt-4"><LoadingPanel label="Loading reviews..." rows={4} /></div>
        ) : reviews.length === 0 ? (
        <div className="mt-4 rounded-lg border border-[var(--line)] bg-[var(--mint)] p-4 text-sm text-[var(--muted)]">
          No reviews found for current filters.
        </div>
      ) : (
        <>
          <div tabIndex={0} role="region" aria-label="Reviews table" className="focus-ring mt-4 hidden overflow-x-auto rounded-lg border border-[var(--line)] xl:block">
            <table className="w-full min-w-[920px] table-fixed text-sm">
              <colgroup>
                <col className="w-[6%]" />
                <col className="w-[16%]" />
                <col className="w-[12%]" />
                <col className="w-[19%]" />
                <col className="w-[15%]" />
                <col className="w-[9%]" />
                <col className="w-[9%]" />
                <col className="w-[14%]" />
              </colgroup>
              <thead className="bg-[var(--mint)] text-left text-xs uppercase tracking-wide text-[var(--muted)]">
                <tr>
                  <th scope="col" className="px-3 py-2">Rating</th>
                  <th scope="col" className="px-3 py-3">Type / Product</th>
                  <th scope="col" className="px-3 py-3">Subject</th>
                  <th scope="col" className="px-3 py-3">Review text</th>
                  <th scope="col" className="px-3 py-3">Customer</th>
                  <th scope="col" className="px-3 py-3">Moderation</th>
                  <th scope="col" className="px-3 py-3">Created</th>
                  <th scope="col" className="px-3 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {reviews.map((review) => {
                  const isVerified = review.reviewType === "VERIFIED_PRODUCT";
                  const canApprove = review.moderationStatus === "PENDING";
                  const canRejectText =
                    isVerified && review.moderationStatus !== "NONE" && review.moderationStatus !== "REJECTED";

                  return (
                    <tr className="border-t border-[var(--line)]" key={review.id}>
                      <td className="px-3 py-3 align-top font-semibold">{review.rating}/5</td>
                      <td className="break-words px-3 py-3 align-top text-xs">
                        <p className="font-semibold">
                          {isVerified ? "Verified product" : "General testimonial"}
                        </p>
                        <p className="mt-1">{review.product?.name ?? "Site-wide"}</p>
                        {review.verifiedPurchase ? (
                          <p className="mt-1 text-[var(--muted)]">
                            {review.verifiedPurchase.variantLabel ?? "Variant unavailable"}
                            {review.verifiedPurchase.orderId
                              ? ` · Order ${review.verifiedPurchase.orderId}`
                              : ""}
                          </p>
                        ) : null}
                      </td>
                      <td
                        className="break-words px-3 py-3 align-top leading-5"
                        title={review.subject ?? undefined}
                      >
                        {review.subject ?? "No written review"}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <p className="line-clamp-3">{review.body || "Rating only"}</p>
                      </td>
                      <td className="break-words px-3 py-3 align-top text-xs">
                        <p>{review.name}</p>
                        <p className="break-all">{review.email ?? "-"}</p>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded px-2 py-1 text-[11px] font-semibold ${review.moderationStatus === "APPROVED" ? "bg-[var(--mint)] text-[var(--leaf-deep)]" : "bg-[#fff3f2] text-[var(--coral)]"}`}
                        >
                          {review.moderationStatus}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs">{formatDate(review.createdAt)}</td>
                      <td className="px-3 py-3">
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={busyReviewId === review.id || !canApprove}
                            onClick={() => void approveReview(review.id)}
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            disabled={busyReviewId === review.id || (isVerified && !canRejectText)}
                            onClick={() => void deleteReview(review)}
                          >
                            {isVerified ? "Reject text" : "Delete"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 grid gap-3 xl:hidden">
            {reviews.map((review) => {
              const isVerified = review.reviewType === "VERIFIED_PRODUCT";
              const canApprove = review.moderationStatus === "PENDING";
              const canRejectText =
                isVerified && review.moderationStatus !== "NONE" && review.moderationStatus !== "REJECTED";

              return (
                <article className="rounded-lg border border-[var(--line)] bg-white p-4" key={review.id}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-sm font-semibold">
                      {review.rating}/5 · {isVerified ? "Verified product" : "General testimonial"}
                    </p>
                    <span className="rounded bg-[var(--mint)] px-2 py-1 text-[10px] font-semibold uppercase text-[var(--leaf-deep)]">
                      {review.moderationStatus}
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-semibold">{review.product?.name ?? "Site-wide"}</p>
                  {review.verifiedPurchase ? (
                    <p className="text-xs text-[var(--muted)]">
                      {review.verifiedPurchase.variantLabel ?? "Variant unavailable"}
                      {review.verifiedPurchase.orderId ? ` · Order ${review.verifiedPurchase.orderId}` : ""}
                    </p>
                  ) : null}
                  <p className="mt-2 break-words text-sm font-medium">{review.subject ?? "No written review"}</p>
                  <p className="mt-1 break-words text-sm">{review.body || "Rating only"}</p>
                  <p className="mt-2 break-words text-xs text-[var(--muted)]">
                    {review.name} ({review.email ?? "-"})
                  </p>
                  <p className="text-xs text-[var(--muted)]">{formatDate(review.createdAt)}</p>
                  <div className="mt-3 flex gap-2">
                    <Button
                      className="flex-1"
                      type="button"
                      variant="secondary"
                      disabled={busyReviewId === review.id || !canApprove}
                      onClick={() => void approveReview(review.id)}
                    >
                      Approve
                    </Button>
                    <Button
                      className="flex-1"
                      type="button"
                      variant="destructive"
                      disabled={busyReviewId === review.id || (isVerified && !canRejectText)}
                      onClick={() => void deleteReview(review)}
                    >
                      {isVerified ? "Reject text" : "Delete"}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between text-sm">
            <p className="text-[var(--muted)]">
              Page {pagination.page} of {Math.max(pagination.totalPages, 1)} ({pagination.total} reviews)
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={pagination.totalPages === 0 || page >= pagination.totalPages}
                onClick={() => setPage((current) => current + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
