"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ApiError, commerceApi } from "@/services/api";
import { useSectionInView } from "@/hooks/use-section-in-view";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { useAuthStore } from "@/stores/auth-store";

type Review = {
  id: string;
  name: string;
  subject: string;
  text: string;
  rating: number;
  productId: string | null;
};

type ReviewsListResponse = {
  data: Array<{
    id: string;
    rating: number;
    subject: string;
    body: string;
    productId: string | null;
    createdAt: string;
    user: {
      name: string | null;
      email: string;
    };
  }>;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

type CreateReviewResponse = {
  data: {
    id: string;
    message: string;
  };
};

const baseReviews: Review[] = [
  {
    id: "anika",
    name: "Anika R.",
    subject: "Balanced sweetness",
    rating: 5,
    text: "The energy bar feels clean and filling without being too sweet. Easy daily snack.",
    productId: null,
  },
  {
    id: "dev",
    name: "Dev M.",
    subject: "Honest launch",
    rating: 4,
    text: "Good ingredient profile and honest launch approach. Looking forward to the cookies.",
    productId: null,
  },
  {
    id: "meera",
    name: "Meera S.",
    subject: "Great ingredient story",
    rating: 5,
    text: "Palmyra sprout in a modern format is exactly what I wanted for office snacking.",
    productId: null,
  },
  {
    id: "pranav",
    name: "Pranav K.",
    subject: "Works on busy days",
    rating: 4,
    text: "Texture is solid and travel-friendly. Works well for pre-workout days.",
    productId: null,
  },
  {
    id: "ishita",
    name: "Ishita N.",
    subject: "Clean label",
    rating: 5,
    text: "Loved the taste and clean label. The brand story also feels meaningful.",
    productId: null,
  },
  {
    id: "harish",
    name: "Harish V.",
    subject: "Reliable quality",
    rating: 4,
    text: "Simple product, good quality, and straightforward checkout experience.",
    productId: null,
  },
];

const REVIEW_SUBJECT_MAX_LENGTH = 80;
const REVIEW_BODY_MAX_LENGTH = 300;

function subscribeToViewport(callback: () => void) {
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}

function getVisibleCards() {
  return window.innerWidth >= 1024 ? 3 : 1;
}

function isInteractiveTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    target.closest(
      "button, input, select, textarea, label, a, [role='button']",
    ) !== null
  );
}

function mapBackendReviews(response: ReviewsListResponse): Review[] {
  return response.data.map((item) => ({
    id: item.id,
    name: item.user.name?.trim() || "Verified Customer",
    subject: item.subject,
    text: item.body,
    rating: item.rating,
    productId: item.productId,
  }));
}

type CarouselArrowIconSize = "shelf" | "section" | "gallery";

function CarouselArrowIcon({ direction, size }: { direction: "previous" | "next"; size: CarouselArrowIconSize }) {
  const sizeClass =
    size === "gallery"
      ? "h-8 w-8"
      : size === "section"
        ? "h-7 w-7"
        : "h-6 w-6 sm:h-7 sm:w-7";

  return (
    <span aria-hidden="true" className="pointer-events-none inline-flex h-full w-full items-center justify-center">
      <svg
        className={sizeClass}
        fill="none"
        focusable="false"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="3.25"
        viewBox="0 0 24 24"
      >
        <path d={direction === "previous" ? "M15.5 4.75 8.25 12l7.25 7.25" : "m8.5 4.75 7.25 7.25-7.25 7.25"} />
      </svg>
    </span>
  );
}

export function ReviewsSlider({
  title,
  subtitle,
}: {
  title?: string;
  subtitle?: string;
}) {
  const user = useAuthStore((state) => state.user);
  const visibleCards = useSyncExternalStore(
    subscribeToViewport,
    getVisibleCards,
    () => 1,
  );

  const [reviews, setReviews] = useState<Review[]>([]);
  const [isLoadingReviews, setIsLoadingReviews] = useState(true);
  const [reviewsError, setReviewsError] = useState<string | null>(null);
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [rating, setRating] = useState(0);
  const [formMessage, setFormMessage] = useState("");
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  const cloneCount = Math.min(visibleCards, reviews.length);
  const loopReviews = useMemo(() => {
    if (reviews.length === 0) return [];
    if (reviews.length <= visibleCards) return reviews;
    const head = reviews.slice(0, cloneCount);
    const tail = reviews.slice(-cloneCount);
    return [...tail, ...reviews, ...head];
  }, [cloneCount, reviews, visibleCards]);

  const [offset, setOffset] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isTransitionEnabled, setIsTransitionEnabled] = useState(true);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isPointerHovering, setIsPointerHovering] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const carouselRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const dragMovedRef = useRef(false);
  const offsetRef = useRef(offset);
  const isSectionInView = useSectionInView(carouselRef);

  const canSlide = reviews.length > visibleCards;
  const trackIndex = canSlide ? offset + cloneCount : 0;

  useEffect(() => {
    let isCancelled = false;

    async function loadApprovedReviews() {
      setIsLoadingReviews(true);
      setReviewsError(null);

      try {
        const response = await commerceApi.reviews.list<ReviewsListResponse>({
          page: 1,
          limit: 30,
        });
        if (!isCancelled) {
          setReviews(mapBackendReviews(response));
        }
      } catch (error) {
        if (!isCancelled) {
          setReviews(baseReviews);
          if (error instanceof ApiError) {
            setReviewsError(error.message);
          } else {
            setReviewsError(
              "Unable to load live reviews right now. Showing featured testimonials.",
            );
          }
        }
      } finally {
        if (!isCancelled) {
          setIsLoadingReviews(false);
        }
      }
    }

    void loadApprovedReviews();

    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    offsetRef.current = offset;
  }, [offset]);

  const shiftOffset = useCallback(
    (delta: number) => {
      if (!canSlide || delta === 0 || isTransitioning) return;
      setIsTransitioning(true);
      setOffset((current) => current + delta);
    },
    [canSlide, isTransitioning],
  );

  useEffect(() => {
    if (
      !canSlide ||
      isDragging ||
      !isTransitionEnabled ||
      isTransitioning ||
      isPointerHovering
    )
      return;
    const timer = window.setInterval(() => {
      shiftOffset(1);
    }, 4300);
    return () => window.clearInterval(timer);
  }, [
    canSlide,
    isDragging,
    isTransitionEnabled,
    isTransitioning,
    isPointerHovering,
    shiftOffset,
  ]);

  useEffect(() => {
    if (!isComposerOpen) return;
    function onEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsComposerOpen(false);
      }
    }
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [isComposerOpen]);

  function silentJump(nextOffset: number) {
    setIsTransitionEnabled(false);
    setOffset(nextOffset);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setIsTransitionEnabled(true);
      });
    });
  }

  function beginDrag(
    pointerId: number,
    clientX: number,
    target: HTMLDivElement,
  ) {
    if (!canSlide || isTransitioning) return;
    pointerIdRef.current = pointerId;
    startXRef.current = clientX;
    dragMovedRef.current = false;
    target.setPointerCapture(pointerId);
    setIsDragging(true);
    setDragOffset(0);
  }

  function moveDrag(pointerId: number, clientX: number) {
    if (!isDragging || pointerIdRef.current !== pointerId) return;
    const nextOffset = clientX - startXRef.current;
    if (Math.abs(nextOffset) > 8) {
      dragMovedRef.current = true;
    }
    setDragOffset(nextOffset);
  }

  function endDrag(pointerId?: number, clientX?: number) {
    if (!isDragging) return;
    if (typeof pointerId === "number" && pointerIdRef.current !== pointerId)
      return;

    const finalOffset =
      typeof clientX === "number" ? clientX - startXRef.current : dragOffset;
    const width = viewportRef.current?.clientWidth ?? 0;
    const threshold = Math.max(32, Math.round(width * 0.1));

    if (finalOffset > threshold) {
      shiftOffset(-1);
    } else if (finalOffset < -threshold) {
      shiftOffset(1);
    }

    setDragOffset(0);
    setIsDragging(false);
    pointerIdRef.current = null;
    dragMovedRef.current = false;
  }

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!user) {
      setFormMessage("Please login to submit a review.");
      return;
    }

    if (!subject.trim() || !body.trim()) {
      setFormMessage("Please complete both subject and review text.");
      return;
    }

    if (rating < 1 || rating > 5) {
      setFormMessage("Please select a rating before submitting.");
      return;
    }

    setIsSubmittingReview(true);
    setFormMessage("");

    try {
      const response = await commerceApi.reviews.create<
        CreateReviewResponse,
        {
          rating: number;
          subject: string;
          body: string;
          productId?: string;
        }
      >({
        rating,
        subject: subject.trim(),
        body: body.trim(),
      });

      setSubject("");
      setBody("");
      setRating(0);
      setFormMessage(response.data.message || "Review submitted for approval.");
      setIsComposerOpen(false);
    } catch (error) {
      if (error instanceof ApiError) {
        setFormMessage(error.message);
      } else {
        setFormMessage("Unable to submit review right now.");
      }
    } finally {
      setIsSubmittingReview(false);
    }
  }

  return (
    <section
      className="container-page py-12 sm:py-16"
      aria-labelledby="reviews-title"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="reviews-title" className="editorial-heading text-2xl sm:text-3xl">
            {title?.trim() || "Reviews"}
          </h2>
          {subtitle?.trim() ? (
            <p className="mt-2 text-sm text-[var(--muted)]">
              {subtitle.trim()}
            </p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setIsComposerOpen(true)}
        >
          Write a Review
        </Button>
      </div>

      {isLoadingReviews ? (
        <div className="mt-6 rounded-lg border border-[var(--line)] bg-white p-5 text-sm text-[var(--muted)]">
          Loading reviews...
        </div>
      ) : reviews.length === 0 ? (
        <div className="mt-6 rounded-lg border border-[var(--line)] bg-white p-5 text-sm text-[var(--muted)]">
          No approved reviews yet.
        </div>
      ) : (
        <div className="relative mt-6" ref={carouselRef}>
          <div className="px-6 sm:px-8 md:px-10">
            <div
              className="overflow-hidden"
              ref={viewportRef}
              style={{ touchAction: "pan-y" }}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") {
                  setIsPointerHovering(true);
                }
              }}
              onPointerLeave={(event) => {
                if (event.pointerType === "mouse") {
                  setIsPointerHovering(false);
                }
                endDrag();
              }}
              onPointerCancel={() => endDrag()}
              onPointerDown={(event) => {
                if (event.pointerType === "mouse" && event.button !== 0) return;
                if (isInteractiveTarget(event.target)) return;
                if (event.pointerType !== "mouse") {
                  setIsPointerHovering(false);
                }
                beginDrag(event.pointerId, event.clientX, event.currentTarget);
              }}
              onPointerMove={(event) =>
                moveDrag(event.pointerId, event.clientX)
              }
              onPointerUp={(event) => {
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.releasePointerCapture(event.pointerId);
                }
                endDrag(event.pointerId, event.clientX);
              }}
            >
              <div
                className={`-mx-2 flex ${isDragging || !isTransitionEnabled ? "" : "transition-transform duration-500 ease-out"} lg:-mx-2.5`}
                style={{
                  transform: `translate3d(calc(-${(trackIndex * 100) / visibleCards}% + ${dragOffset}px), 0, 0)`,
                }}
                onTransitionEnd={(event) => {
                  if (!canSlide) return;
                  if (
                    event.target !== event.currentTarget ||
                    event.propertyName !== "transform"
                  )
                    return;

                  const current = offsetRef.current;
                  setIsTransitioning(false);
                  if (current >= reviews.length) {
                    silentJump(0);
                  } else if (current < 0) {
                    silentJump(reviews.length - 1);
                  }
                }}
              >
                {loopReviews.map((review, loopIndex) => (
                  <article
                    className="min-w-0 shrink-0 basis-full px-2 lg:basis-1/3 lg:px-2.5"
                    key={`${review.id}-${loopIndex}`}
                  >
                    <div className="h-[330px] min-w-0 overflow-hidden rounded-lg border border-[var(--line)] bg-white p-5 shadow-sm">
                      <div className="flex min-w-0 items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 overflow-hidden">
                          <p className="truncate text-sm font-bold">{review.name}</p>
                          <p className="mt-1 max-w-full break-words text-xs font-semibold uppercase tracking-wide text-[var(--muted)] [overflow-wrap:anywhere] [word-break:break-word]">
                            {review.subject}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-semibold text-[var(--leaf-deep)]">
                          {"★".repeat(review.rating)}
                        </p>
                      </div>
                      <div className="mt-4 h-[200px] min-w-0 overflow-hidden">
                        <p className="max-w-full whitespace-pre-wrap break-words text-sm leading-6 text-[var(--muted)] [overflow-wrap:anywhere] [word-break:break-word]">
                          {review.text}
                        </p>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>

          {canSlide && isSectionInView ? (
            <>
              <button
                aria-label="Show previous reviews"
                className="focus-ring absolute left-0 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--line)] bg-white/95 text-[1.9rem] font-bold leading-none text-[var(--leaf-deep)] shadow-sm transition active:scale-95"
                type="button"
                onClick={() => shiftOffset(-1)}
              >
              <CarouselArrowIcon direction="previous" size="section" />
            </button>
              <button
                aria-label="Show next reviews"
                className="focus-ring absolute right-0 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--line)] bg-white/95 text-[1.9rem] font-bold leading-none text-[var(--leaf-deep)] shadow-sm transition active:scale-95"
                type="button"
                onClick={() => shiftOffset(1)}
              >
              <CarouselArrowIcon direction="next" size="section" />
            </button>
            </>
          ) : null}
        </div>
      )}

      {reviewsError ? (
        <p
          className="mt-4 text-sm font-semibold text-[var(--muted)]"
          role="status"
          aria-live="polite"
        >
          {reviewsError}
        </p>
      ) : null}

      {isComposerOpen ? (
        <div className="fixed inset-0 z-[140] flex items-end justify-center bg-black/35 p-4 sm:items-center">
          <button
            aria-label="Close review composer"
            className="absolute inset-0"
            type="button"
            onClick={() => setIsComposerOpen(false)}
          />
          <div className="relative z-10 w-full max-w-lg rounded-lg border border-[var(--line)] bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-xl font-semibold">Write a Review</h3>
              <button
                aria-label="Close review composer"
                className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] text-lg transition active:scale-95"
                type="button"
                onClick={() => setIsComposerOpen(false)}
              >
                ×
              </button>
            </div>

            {user ? (
              <form
                className="mt-5 space-y-4"
                onSubmit={(event) => void submitReview(event)}
              >
                <label className="block">
                  <span className="text-sm font-semibold">Subject</span>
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
                  <span className="text-sm font-semibold">Review</span>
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

                <div>
                  <p className="text-sm font-semibold">Rating</p>
                  <div className="mt-2 flex items-center gap-2 sm:gap-3">
                    {Array.from({ length: 5 }).map((_, idx) => {
                      const nextRating = idx + 1;
                      return (
                        <button
                          aria-label={`Rate ${nextRating} stars`}
                          className={`focus-ring text-3xl leading-none transition sm:text-4xl ${
                            nextRating <= rating
                              ? "text-[var(--gold)]"
                              : "text-[var(--line)]"
                          }`}
                          key={nextRating}
                          type="button"
                          onClick={() => setRating(nextRating)}
                        >
                          ★
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Button
                  className="w-full"
                  type="submit"
                  disabled={isSubmittingReview}
                >
                  {isSubmittingReview ? "Submitting..." : "Submit Review"}
                </Button>
              </form>
            ) : (
              <div className="mt-5 rounded-lg border border-[var(--line)] bg-[var(--mint)] p-4">
                <p className="text-sm text-[var(--muted)]">
                  Login is required to submit a review.
                </p>
                <Button
                  className="mt-4"
                  href="/auth?next=/"
                  variant="secondary"
                >
                  Login to review
                </Button>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {formMessage ? (
        <p
          className="mt-4 text-sm font-semibold text-[var(--leaf-deep)]"
          role="status"
          aria-live="polite"
        >
          {formMessage}
        </p>
      ) : null}
    </section>
  );
}
