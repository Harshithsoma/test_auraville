import { z } from "zod";
import { boundedInteger } from "../../utils/input-schema";

const REVIEW_SUBJECT_MAX_LENGTH = 80;
const REVIEW_BODY_MAX_LENGTH = 300;

export const createReviewSchema = z.object({
  params: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  body: z.object({
    rating: boundedInteger(1, 5),
    subject: z.string().trim().min(1).max(REVIEW_SUBJECT_MAX_LENGTH),
    body: z.string().trim().min(1).max(REVIEW_BODY_MAX_LENGTH),
    productId: z.string().trim().min(1).optional()
  })
});

export const listReviewsSchema = z.object({
  params: z.object({}).passthrough(),
  body: z.object({}).passthrough(),
  query: z.object({
    productId: z.string().trim().min(1).optional(),
    page: boundedInteger(1, 10_000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10)
  })
});

export const verifiedRateSchema = z.object({
  params: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  body: z.object({
    orderId: z.string().trim().min(1).max(128),
    orderItemId: z.string().trim().min(1).max(128),
    productId: z.string().trim().min(1).max(128),
    rating: boundedInteger(1, 5)
  })
});

export const verifiedTextSchema = z.object({
  params: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  body: z
    .object({
      reviewId: z.string().trim().min(1).max(128),
      subject: z.string().trim().max(REVIEW_SUBJECT_MAX_LENGTH).optional(),
      body: z.string().trim().max(REVIEW_BODY_MAX_LENGTH).optional()
    })
    .refine((value) => Boolean(value.subject?.trim() || value.body?.trim()), {
      message: "Either subject or body is required"
    })
});

export const verifiedPromptSchema = z.object({
  params: z.object({}).passthrough(),
  body: z.object({}).passthrough(),
  query: z.object({}).passthrough()
});

export const verifiedFromLinkSchema = z.object({
  params: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  body: z.object({
    token: z.string().trim().min(1).max(128),
    rating: boundedInteger(1, 5)
  })
});

export const verifiedFromLinkTextSchema = z.object({
  params: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  body: z
    .object({
      token: z.string().trim().min(1).max(128),
      reviewId: z.string().trim().min(1).max(128),
      subject: z.string().trim().max(REVIEW_SUBJECT_MAX_LENGTH).optional(),
      body: z.string().trim().max(REVIEW_BODY_MAX_LENGTH).optional()
    })
    .refine((value) => Boolean(value.subject?.trim() || value.body?.trim()), {
      message: "Either subject or body is required"
    })
});

export type CreateReviewValidatedInput = z.infer<typeof createReviewSchema>;
export type ListReviewsValidatedInput = z.infer<typeof listReviewsSchema>;
export type VerifiedRateValidatedInput = z.infer<typeof verifiedRateSchema>;
export type VerifiedTextValidatedInput = z.infer<typeof verifiedTextSchema>;
export type VerifiedPromptValidatedInput = z.infer<typeof verifiedPromptSchema>;
export type VerifiedFromLinkValidatedInput = z.infer<typeof verifiedFromLinkSchema>;
export type VerifiedFromLinkTextValidatedInput = z.infer<typeof verifiedFromLinkTextSchema>;
