import { z } from "zod";

import { boundedArray, cartItemSchema, cartLineLimit } from "../../utils/input-schema";

export const validateCouponSchema = z.object({
  params: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  body: z.object({
    code: z.string().trim().min(1).max(64),
    items: boundedArray(cartItemSchema, cartLineLimit, 1)
  })
});

export const listCouponsSchema = z.object({
  params: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  body: z.object({}).passthrough()
});

export const availableCouponsSchema = z.object({
  params: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  body: z.object({
    items: boundedArray(cartItemSchema, cartLineLimit, 1)
  })
});

export type ValidateCouponValidatedInput = z.infer<typeof validateCouponSchema>;
export type ListCouponsValidatedInput = z.infer<typeof listCouponsSchema>;
export type AvailableCouponsValidatedInput = z.infer<typeof availableCouponsSchema>;
