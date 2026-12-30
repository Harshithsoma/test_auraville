import { z } from "zod";

export const cartLineLimit = 50;
export const cartQuantityLimit = 999;

export function boundedArray<T extends z.ZodTypeAny>(item: T, max: number, min = 0) {
  // Check length before Zod allocates per-element validation results.
  return z.custom<unknown[]>(value => Array.isArray(value) && value.length >= min && value.length <= max,
    { message: `Expected an array with ${min} to ${max} entries` }).pipe(z.array(item));
}

export function boundedInteger(min: number, max = 2_147_483_647) {
  return z.union([z.number(), z.string().regex(/^\d{1,10}$/).transform(Number)])
    .pipe(z.number().int().min(min).max(max));
}

export const cartItemSchema = z.object({
  productId: z.string().trim().min(1).max(120),
  variantId: z.string().trim().min(1).max(80),
  quantity: boundedInteger(1, cartQuantityLimit)
});
