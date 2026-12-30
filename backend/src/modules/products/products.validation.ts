import { z } from "zod";
import { boundedInteger } from "../../utils/input-schema";

const booleanFromQuery = z
  .union([z.boolean(), z.enum(["true", "false"])])
  .transform((value) => {
    if (typeof value === "boolean") return value;
    return value === "true";
  });

const priceBound = z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.number().int().max(2147483647));

export const listProductsSchema = z.object({
  body: z.object({}).passthrough(),
  params: z.object({}).passthrough(),
  query: z.object({
    page: boundedInteger(1, 10_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(12),
    category: z.string().trim().min(1).max(180).optional(),
    search: z.string().trim().min(1).max(160).optional(),
    minPrice: priceBound.optional(),
    maxPrice: priceBound.optional(),
    featured: booleanFromQuery.optional(),
    bestSeller: booleanFromQuery.optional(),
    isNew: booleanFromQuery.optional(),
    availability: z.enum(["available", "coming-soon"]).optional(),
    launchStatus: z.enum(["active", "coming-soon"]).optional(),
    sort: z.enum(["popular", "price-asc", "price-desc", "newest"]).default("popular")
  }).refine(({ minPrice, maxPrice }) => minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice, {
    path: ["maxPrice"], message: "Maximum price must be at least the minimum price."
  })
});

export const getProductBySlugSchema = z.object({
  body: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  params: z.object({
    slug: z.string().trim().min(1).max(180)
  })
});

export type ListProductsValidatedInput = z.infer<typeof listProductsSchema>;
export type GetProductBySlugValidatedInput = z.infer<typeof getProductBySlugSchema>;

export const catalogSearchSchema = z.object({
  body: z.object({}).passthrough(),
  params: z.object({}).passthrough(),
  query: z.object({
    search: z.string().max(80).transform(value => value.trim().replace(/\s+/g, " ")).default(""),
    view: z.enum(["suggestions", "results"]).default("suggestions")
  }).strict()
});

export type CatalogSearchValidatedInput = z.infer<typeof catalogSearchSchema>;
