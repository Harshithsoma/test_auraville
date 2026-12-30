import { z } from "zod";
import { boundedArray, boundedInteger } from "../../utils/input-schema";
import contentUrls from "../../utils/content-urls.cjs";
const { isContentImageUrl, isContentLinkUrl } = contentUrls;

const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(180)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const booleanFromQuery = z
  .union([z.boolean(), z.enum(["true", "false"])])
  .transform((value) => (typeof value === "boolean" ? value : value === "true"));

const availabilitySchema = z.enum(["available", "coming-soon"]);
const launchStatusSchema = z.enum(["active", "coming-soon"]);
const homepageSectionKeySchema = z.enum([
  "hero",
  "infinite_scrolling_banner",
  "usp_features",
  "announcement",
  "featured_core_product",
  "why_auraville",
  "do_you_know",
  "faq"
]);
const orderStatusSchema = z.enum([
  "pending",
  "confirmed",
  "packed",
  "shipped",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "payment_failed"
]);
const orderFulfillmentStageSchema = z.enum([
  "order_placed",
  "processing",
  "shipped",
  "out_for_delivery",
  "delivered"
]);

const homepageImageUrlSchema = z.string().trim().max(2048).refine(isContentImageUrl, {
  message: "Use a local image or an approved HTTPS image provider"
});
const homepageLinkUrlSchema = z.string().trim().max(2048).refine(isContentLinkUrl, {
  message: "Use a local path or a valid HTTPS link"
});

const shortText = z.string().trim().max(500);
const nullableText = shortText.nullish();
const optionalImage = homepageImageUrlSchema.or(z.literal("")).nullish();
const optionalLink = homepageLinkUrlSchema.or(z.literal("")).nullish();
const rowFields = { sortOrder: boundedInteger(0, 1000).optional(), isActive: z.boolean().optional() };
const metadataObjectSchema = z.object({
  displayMode: z.enum(["custom", "default", "hidden"]).optional(),
  slides: boundedArray(z.object({
    ...rowFields, title: nullableText, subtitle: nullableText, imageUrl: optionalImage, linkUrl: optionalLink,
    buttonText: nullableText, objectPosition: z.string().trim().max(80).nullish()
  }), 25).optional(),
  cards: boundedArray(z.object({
    ...rowFields, title: nullableText, body: z.string().trim().max(10000).nullish(),
    imageUrl: optionalImage, linkUrl: optionalLink, buttonText: nullableText, postedAt: nullableText
  }), 40).optional(),
  labels: boundedArray(z.union([shortText, z.object({
    ...rowFields, label: shortText.optional(), text: shortText.optional()
  })]), 30).optional(),
  items: boundedArray(z.union([shortText, z.object({
    ...rowFields, text: shortText.optional(), q: shortText.optional(), a: z.string().trim().max(10000).optional()
  })]), 50).optional(),
  featuredCore: z.object({ buttonText: nullableText, eyebrow: nullableText, secondaryText: nullableText }).optional(),
  buttonText: nullableText,
  eyebrow: nullableText,
  secondaryText: nullableText
}).passthrough();

const productVariantBodySchema = z.object({
  frontendVariantId: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(120),
  price: boundedInteger(0).optional(),
  compareAtPrice: boundedInteger(0).nullable().optional(),
  discountPercent: z.coerce.number().int().min(0).max(100).optional(),
  unit: z.string().trim().min(1).max(40),
  stock: boundedInteger(0),
  sku: z.string().trim().min(1).max(120).optional(),
  isFeatured: z.boolean().optional(),
  isBestSeller: z.boolean().optional(),
  sortOrder: boundedInteger(0).optional(),
  isActive: z.boolean().optional()
});

const productBaseBodySchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  slug: slugSchema,
  name: z.string().trim().min(1).max(180),
  tagline: z.string().trim().min(1).max(255),
  description: z.string().trim().min(1).max(1000),
  longDescription: z.string().trim().min(1).max(10000),
  price: boundedInteger(0).optional(),
  compareAtPrice: boundedInteger(0).nullable().optional(),
  promoLabel: z.string().trim().min(1).max(120).nullable().optional(),
  currency: z.literal("INR").optional(),
  image: homepageImageUrlSchema,
  gallery: boundedArray(homepageImageUrlSchema, 24, 1).optional(),
  categoryId: z.string().trim().min(1),
  availability: availabilitySchema,
  launchStatus: launchStatusSchema.optional(),
  releaseNote: z.string().trim().min(1).max(255).nullable().optional(),
  isFeatured: z.boolean().optional(),
  isBestSeller: z.boolean().optional(),
  isNew: z.boolean().optional(),
  badgeLabel: z.string().trim().min(1).max(120).nullable().optional(),
  popularity: boundedInteger(0).optional(),
  ingredients: boundedArray(z.string().trim().min(1).max(255), 60).optional(),
  benefits: boundedArray(z.string().trim().min(1).max(255), 60).optional(),
  isActive: z.boolean().optional(),
  variants: boundedArray(productVariantBodySchema, 50).optional()
});

export const adminListProductsSchema = z.object({
  body: z.object({}).passthrough(),
  params: z.object({}).passthrough(),
  query: z.object({
    page: boundedInteger(1, 10_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().min(1).optional(),
    category: z.string().trim().min(1).optional(),
    availability: availabilitySchema.optional(),
    launchStatus: launchStatusSchema.optional(),
    isActive: booleanFromQuery.optional(),
    isFeatured: booleanFromQuery.optional(),
    isBestSeller: booleanFromQuery.optional(),
    isNew: booleanFromQuery.optional()
  })
});

export const adminGetProductByIdSchema = z.object({
  body: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  })
});

export const adminCreateProductSchema = z.object({
  params: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  body: productBaseBodySchema.extend({ availability: availabilitySchema.default("available") })
});

const adminPatchProductBodySchema = productBaseBodySchema
  .omit({ id: true, variants: true })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required"
  });

export const adminPatchProductSchema = z.object({
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  }),
  body: adminPatchProductBodySchema
});

export const adminDeleteProductSchema = z.object({
  body: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  })
});

export const adminHardDeleteProductSchema = z.object({
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  }),
  body: z.object({
    confirmText: z.string().trim().min(1).max(255)
  })
});

export const adminCreateVariantSchema = z.object({
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  }),
  body: productVariantBodySchema
});

const adminPatchVariantBodySchema = productVariantBodySchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  {
    message: "At least one field is required"
  }
);

export const adminPatchVariantSchema = z.object({
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1),
    variantId: z.string().trim().min(1)
  }),
  body: adminPatchVariantBodySchema
});

export const adminDeleteVariantSchema = z.object({
  body: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1),
    variantId: z.string().trim().min(1)
  })
});

export const adminHardDeleteVariantSchema = z.object({
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1),
    variantId: z.string().trim().min(1)
  }),
  body: z.object({
    confirmText: z.string().trim().min(1).max(255)
  })
});

export const adminListCategoriesSchema = z.object({
  body: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  params: z.object({}).passthrough()
});

export const adminCreateCategorySchema = z.object({
  query: z.object({}).passthrough(),
  params: z.object({}).passthrough(),
  body: z.object({
    name: z.string().trim().min(1).max(120),
    slug: slugSchema
  })
});

export const adminPatchCategorySchema = z.object({
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  }),
  body: z
    .object({
      name: z.string().trim().min(1).max(120).optional(),
      slug: slugSchema.optional()
    })
    .refine((value) => Object.keys(value).length > 0, {
      message: "At least one field is required"
    })
});

export const adminDeleteCategorySchema = z.object({
  body: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  })
});

const couponBodyObjectSchema = z.object({
  code: z.string().trim().min(1).max(64),
  description: z.string().trim().max(220).nullable().optional(),
  type: z.enum(["PERCENT", "FLAT"]),
  discountValue: boundedInteger(1),
  minOrderValue: boundedInteger(0).nullable().optional(),
  maxDiscount: boundedInteger(0).nullable().optional(),
  startsAt: z.coerce.date().nullable().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
  usageLimit: boundedInteger(1).nullable().optional(),
  usageLimitPerUser: boundedInteger(1).nullable().optional(),
  isActive: z.boolean().optional()
});

const couponBodyBaseSchema = couponBodyObjectSchema.superRefine((value, ctx) => {
    if (value.type === "PERCENT" && (value.discountValue < 1 || value.discountValue > 100)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountValue"],
        message: "PERCENT discount must be between 1 and 100"
      });
    }

    if (value.type === "FLAT" && value.discountValue <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountValue"],
        message: "FLAT discount must be positive"
      });
    }

    if (value.startsAt && value.expiresAt && value.expiresAt <= value.startsAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expiresAt"],
        message: "expiresAt must be after startsAt"
      });
    }
  });

export const adminListCouponsSchema = z.object({
  body: z.object({}).passthrough(),
  params: z.object({}).passthrough(),
  query: z.object({
    page: boundedInteger(1, 10_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().min(1).optional(),
    isActive: booleanFromQuery.optional()
  })
});

export const adminCreateCouponSchema = z.object({
  query: z.object({}).passthrough(),
  params: z.object({}).passthrough(),
  body: couponBodyBaseSchema
});

export const adminPatchCouponSchema = z.object({
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  }),
  body: couponBodyObjectSchema
    .partial()
    .superRefine((value, ctx) => {
      if (Object.keys(value).length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "At least one field is required"
        });
      }

      if (value.type === "PERCENT" && value.discountValue !== undefined) {
        if (value.discountValue < 1 || value.discountValue > 100) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["discountValue"],
            message: "PERCENT discount must be between 1 and 100"
          });
        }
      }

      if (value.type === "FLAT" && value.discountValue !== undefined && value.discountValue <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["discountValue"],
          message: "FLAT discount must be positive"
        });
      }

      if (value.startsAt && value.expiresAt && value.expiresAt <= value.startsAt) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["expiresAt"],
          message: "expiresAt must be after startsAt"
        });
      }
    })
});

export const adminDeleteCouponSchema = z.object({
  body: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  })
});

export const adminHardDeleteCouponSchema = z.object({
  body: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  })
});

export const adminListReviewsSchema = z.object({
  body: z.object({}).passthrough(),
  params: z.object({}).passthrough(),
  query: z.object({
    page: boundedInteger(1, 10_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    isApproved: booleanFromQuery.optional(),
    productId: z.string().trim().min(1).optional()
  })
});

export const adminApproveReviewSchema = z.object({
  body: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  })
});

export const adminDeleteReviewSchema = z.object({
  body: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  })
});

export const adminDashboardMetricsSchema = z.object({
  body: z.object({}).passthrough(),
  params: z.object({}).passthrough(),
  query: z.object({
    dateFrom: z.string().datetime().transform((value) => new Date(value)),
    dateTo: z.string().datetime().transform((value) => new Date(value))
  }).strict().refine((value) => value.dateTo >= value.dateFrom, {
    path: ["dateTo"],
    message: "dateTo must be on or after dateFrom"
  })
});

export const adminListOrdersSchema = z.object({
  body: z.object({}).passthrough(),
  params: z.object({}).passthrough(),
  query: z
    .object({
      page: boundedInteger(1, 10_000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      status: orderStatusSchema.optional(),
      email: z.string().trim().min(1).optional(),
      dateFrom: z.coerce.date().optional(),
      dateTo: z.coerce.date().optional()
    })
    .superRefine((value, ctx) => {
      if (value.dateFrom && value.dateTo && value.dateTo < value.dateFrom) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["dateTo"],
          message: "dateTo must be on or after dateFrom"
        });
      }
    })
});

export const adminGetOrderByIdSchema = z.object({
  body: z.object({}).passthrough(),
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  })
});

export const adminPatchOrderStatusSchema = z.object({
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  }),
  body: z.object({
    status: orderStatusSchema
  })
});

export const adminPatchOrderFulfillmentStageSchema = z.object({
  query: z.object({}).passthrough(),
  params: z.object({
    id: z.string().trim().min(1)
  }),
  body: z.object({
    fulfillmentStage: orderFulfillmentStageSchema
  })
});

export const adminListHomepageSchema = z.object({
  body: z.object({}).passthrough(),
  params: z.object({}).passthrough(),
  query: z.object({}).passthrough()
});

export const adminPatchHomepageSchema = z.object({
  query: z.object({}).passthrough(),
  params: z.object({
    key: homepageSectionKeySchema
  }),
  body: z
    .object({
      title: z.string().trim().min(1).max(255).nullable().optional(),
      subtitle: z.string().trim().min(1).max(500).nullable().optional(),
      body: z.string().trim().min(1).max(10000).nullable().optional(),
      imageUrl: homepageImageUrlSchema.optional(),
      linkUrl: homepageLinkUrlSchema.optional(),
      metadata: metadataObjectSchema.optional(),
      isActive: z.boolean().optional(),
      position: boundedInteger(0).optional()
    })
    .refine((value) => Object.keys(value).length > 0, {
      message: "At least one field is required"
    })
});

export type AdminListProductsValidatedInput = z.infer<typeof adminListProductsSchema>;
export type AdminGetProductByIdValidatedInput = z.infer<typeof adminGetProductByIdSchema>;
export type AdminCreateProductValidatedInput = z.infer<typeof adminCreateProductSchema>;
export type AdminPatchProductValidatedInput = z.infer<typeof adminPatchProductSchema>;
export type AdminDeleteProductValidatedInput = z.infer<typeof adminDeleteProductSchema>;
export type AdminHardDeleteProductValidatedInput = z.infer<typeof adminHardDeleteProductSchema>;

export type AdminCreateVariantValidatedInput = z.infer<typeof adminCreateVariantSchema>;
export type AdminPatchVariantValidatedInput = z.infer<typeof adminPatchVariantSchema>;
export type AdminDeleteVariantValidatedInput = z.infer<typeof adminDeleteVariantSchema>;
export type AdminHardDeleteVariantValidatedInput = z.infer<typeof adminHardDeleteVariantSchema>;

export type AdminCreateCategoryValidatedInput = z.infer<typeof adminCreateCategorySchema>;
export type AdminPatchCategoryValidatedInput = z.infer<typeof adminPatchCategorySchema>;
export type AdminDeleteCategoryValidatedInput = z.infer<typeof adminDeleteCategorySchema>;

export type AdminListCouponsValidatedInput = z.infer<typeof adminListCouponsSchema>;
export type AdminCreateCouponValidatedInput = z.infer<typeof adminCreateCouponSchema>;
export type AdminPatchCouponValidatedInput = z.infer<typeof adminPatchCouponSchema>;
export type AdminDeleteCouponValidatedInput = z.infer<typeof adminDeleteCouponSchema>;
export type AdminHardDeleteCouponValidatedInput = z.infer<typeof adminHardDeleteCouponSchema>;

export type AdminListReviewsValidatedInput = z.infer<typeof adminListReviewsSchema>;
export type AdminApproveReviewValidatedInput = z.infer<typeof adminApproveReviewSchema>;
export type AdminDeleteReviewValidatedInput = z.infer<typeof adminDeleteReviewSchema>;

export type AdminDashboardMetricsValidatedInput = z.infer<typeof adminDashboardMetricsSchema>;
export type AdminListOrdersValidatedInput = z.infer<typeof adminListOrdersSchema>;
export type AdminGetOrderByIdValidatedInput = z.infer<typeof adminGetOrderByIdSchema>;
export type AdminPatchOrderStatusValidatedInput = z.infer<typeof adminPatchOrderStatusSchema>;
export type AdminPatchOrderFulfillmentStageValidatedInput = z.infer<typeof adminPatchOrderFulfillmentStageSchema>;
export type AdminListHomepageValidatedInput = z.infer<typeof adminListHomepageSchema>;
export type AdminPatchHomepageValidatedInput = z.infer<typeof adminPatchHomepageSchema>;
