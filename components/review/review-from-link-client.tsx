"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, commerceApi } from "@/services/api";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";

type VerifyFromLinkResponse = {
  data: {
    reviewId: string;
    message: string;
    productSlug: string;
  };
};

type SaveTextResponse = {
  data: {
    reviewId: string;
    message: string;
  };
};

const REVIEW_SUBJECT_MAX_LENGTH = 80;
const REVIEW_BODY_MAX_LENGTH = 300;

export function ReviewFromLinkClient() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [link, setLink] = useState<{ token: string | null; rating: number } | null>(null);
  const captured = useRef(false);
  useEffect(() => {
    if (captured.current) return;
    captured.current = true;
    const url = new URL(window.location.href);
    const fragment = new URLSearchParams(url.hash.slice(1));
    const source = fragment.has("token") ? fragment : url.searchParams;
    const value = { token: source.get("token"), rating: Number(source.get("rating")) };
    url.hash = "";
    url.searchParams.delete("token");
    url.searchParams.delete("rating");
    window.history.replaceState(window.history.state, "", url);
    // The fragment exists only on the client, after hydration. Never persist it.
    setLink(value);
  }, []);
  const token = link?.token ?? null;
  const rating = link?.rating ?? 0;
  const validLink = Boolean(token) && Number.isInteger(rating) && rating >= 1 && rating <= 5;
  const [message, setMessage] = useState("");
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [productSlug, setProductSlug] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const submitting = useRef(false);

  async function confirmRating() {
    if (!validLink || !token || submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    try {
      const response = await commerceApi.reviews.verifiedFromLink<VerifyFromLinkResponse, { token: string; rating: number }>({
        token, rating
      });
      setReviewId(response.data.reviewId);
      setProductSlug(response.data.productSlug);
      setMessage(response.data.message);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "Unable to process this review link right now.");
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  }

  async function submitOptionalText() {
    if (!reviewId) {
      return;
    }

    if (!subject.trim() && !body.trim()) {
      setMessage("You can leave this blank, or add subject/review text.");
      return;
    }

    if (!token) {
      setMessage("This review link is invalid.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await commerceApi.reviews.verifiedFromLinkText<
        SaveTextResponse,
        { token: string; reviewId: string; subject?: string; body?: string }
      >({
        token: token,
        reviewId,
        subject: subject.trim() || undefined,
        body: body.trim() || undefined
      });
      setMessage(response.data.message);
      setSubject("");
      setBody("");
    } catch (error) {
      if (error instanceof ApiError) {
        setMessage(error.message);
      } else {
        setMessage("Unable to save review text right now.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="container-page py-12 md:py-16">
      <section className="mx-auto max-w-2xl rounded-2xl border border-[var(--line)] bg-white p-6 shadow-sm md:p-8">
        <h1 className="text-2xl font-semibold">Rate your delivered product</h1>
        <p className="mt-3 text-sm text-[var(--muted)]">
          Confirm the star rating from your email. You can add written feedback afterward.
        </p>
        <p className="mt-4 text-sm font-semibold text-[var(--leaf-deep)]" role="status" aria-live="polite">
          {!link ? "Checking your review link..." : validLink ? message : "This review link is invalid or incomplete."}
        </p>

        {validLink && !reviewId ? (
          <Button className="mt-4" type="button" disabled={isSubmitting} onClick={() => void confirmRating()}>
            {isSubmitting ? "Saving..." : `Confirm ${rating}-star rating`}
          </Button>
        ) : null}

        {reviewId ? (
          <div className="mt-6 space-y-4">
            <label className="block">
              <span className="text-sm font-semibold">Subject (optional)</span>
              <Input
                className="mt-2"
                maxLength={REVIEW_SUBJECT_MAX_LENGTH}
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
              />
              <p className="mt-1 text-right text-xs text-[var(--muted)]">
                {subject.length}/{REVIEW_SUBJECT_MAX_LENGTH}
              </p>
            </label>
            <label className="block">
              <span className="text-sm font-semibold">Review (optional)</span>
              <Textarea
                className="mt-2 min-h-28"
                maxLength={REVIEW_BODY_MAX_LENGTH}
                value={body}
                onChange={(event) => setBody(event.target.value)}
              />
              <p className="mt-1 text-right text-xs text-[var(--muted)]">
                {body.length}/{REVIEW_BODY_MAX_LENGTH}
              </p>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={isSubmitting} onClick={() => void submitOptionalText()}>
                {isSubmitting ? "Saving..." : "Save optional review text"}
              </Button>
              {productSlug ? (
                <Button type="button" variant="secondary" href={`/product/${productSlug}`}>
                  Back to product
                </Button>
              ) : null}
              <Button type="button" variant="secondary" href="/orders">
                Go to my orders
              </Button>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
