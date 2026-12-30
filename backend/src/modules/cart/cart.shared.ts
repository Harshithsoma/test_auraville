import type { Prisma } from "@prisma/client";
import { prisma } from "../../prisma/prisma.service";
import { calculateVariantCompareAtUnitPrice } from "../../utils/pricing";
import { cartLineLimit, cartQuantityLimit } from "../../utils/input-schema";
import { HttpError } from "../../utils/http-error";
import type { CartPriceItemInput, CartPriceResponseItem } from "./cart.types";

export class CouponValidationError extends HttpError {
  public constructor(message: string, details?: unknown) {
    super(400, message, details, "INVALID_COUPON");
  }
}

export type CouponValidationContext = {
  userId?: string;
  email?: string;
};

export type CouponPricingResult = {
  code: string;
  type: "PERCENT" | "FLAT";
  discountValue: number;
  discountAmount: number;
};

export type ValidatedCartItem = CartPriceResponseItem & {
  variantDbId: string;
};

export function normalizePromoCode(code: string | undefined): string | undefined {
  if (!code) {
    return undefined;
  }

  const normalized = code.trim().toUpperCase();
  return normalized.length > 0 ? normalized : undefined;
}

export async function enrichCartItems(
  items: CartPriceItemInput[],
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<ValidatedCartItem[]> {
  if (items.length === 0) {
    throw new HttpError(400, "Cart cannot be empty");
  }

  if (items.length > cartLineLimit) throw new HttpError(400, "Too many cart items", undefined, "CART_LIMIT");
  const seen = new Set<string>();
  for (const item of items) {
    const key = JSON.stringify([item.productId, item.variantId]);
    if (seen.has(key)) throw new HttpError(400, "Duplicate cart item", undefined, "DUPLICATE_CART_ITEM");
    seen.add(key);
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > cartQuantityLimit) {
      throw new HttpError(400, "Invalid quantity", {
        productId: item.productId,
        variantId: item.variantId
      });
    }
  }

  const uniqueProductIds = [...new Set(items.map((item) => item.productId))];
  const [products, variants] = await Promise.all([
    db.product.findMany({
      where: { id: { in: uniqueProductIds } },
      select: {
        id: true,
        slug: true,
        name: true,
        image: true,
        isActive: true
      }
    }),
    db.productVariant.findMany({
      where: { productId: { in: uniqueProductIds } },
      select: {
        id: true,
        productId: true,
        frontendVariantId: true,
        label: true,
        price: true,
        compareAtPrice: true,
        stock: true,
        isActive: true
      }
    })
  ]);

  const productById = new Map(products.map((product) => [product.id, product]));
  const variantByCompositeKey = new Map(
    variants.map((variant) => [JSON.stringify([variant.productId, variant.frontendVariantId]), variant])
  );

  const enrichedItems: ValidatedCartItem[] = [];

  for (const item of items) {
    const product = productById.get(item.productId);

    if (!product) {
      throw new HttpError(404, "Invalid product", {
        productId: item.productId,
        variantId: item.variantId
      });
    }

    if (!product.isActive) {
      throw new HttpError(400, "Inactive product", {
        productId: item.productId
      });
    }

    const variant = variantByCompositeKey.get(JSON.stringify([item.productId, item.variantId]));

    if (!variant) {
      throw new HttpError(404, "Variant not found", {
        productId: item.productId,
        variantId: item.variantId
      });
    }

    if (!variant.isActive) {
      throw new HttpError(400, "Inactive variant", {
        productId: item.productId,
        variantId: item.variantId
      });
    }

    if (item.quantity > variant.stock) {
      throw new HttpError(400, "Insufficient stock", {
        productId: item.productId,
        variantId: item.variantId,
        requestedQuantity: item.quantity,
        availableStock: variant.stock
      });
    }

    const unitPrice = variant.price;
    const compareAtUnitPrice = calculateVariantCompareAtUnitPrice({
      variantPrice: unitPrice,
      variantCompareAtPrice: variant.compareAtPrice
    });

    enrichedItems.push({
      productId: product.id,
      slug: product.slug,
      name: product.name,
      image: product.image,
      variantId: variant.frontendVariantId,
      variantDbId: variant.id,
      variantLabel: variant.label,
      unitPrice,
      compareAtUnitPrice,
      quantity: item.quantity,
      lineTotal: unitPrice * item.quantity,
      available: true,
      stock: variant.stock
    });
  }

  return enrichedItems;
}

function calculatePromoDiscount(params: {
  couponType: "PERCENT" | "FLAT";
  discountValue: number;
  subtotal: number;
  maxDiscount: number | null;
}): number {
  const { couponType, discountValue, subtotal, maxDiscount } = params;

  let discount =
    couponType === "PERCENT" ? Math.round((subtotal * discountValue) / 100) : discountValue;

  if (maxDiscount !== null) {
    discount = Math.min(discount, maxDiscount);
  }

  return Math.max(0, Math.min(discount, subtotal));
}

export async function validateAndCalculateCoupon(params: {
  code: string;
  subtotal: number;
  context?: CouponValidationContext;
}): Promise<CouponPricingResult> {
  const { code, subtotal, context } = params;

  const coupon = await prisma.coupon.findUnique({
    where: { code },
    select: {
      id: true,
      code: true,
      type: true,
      discountValue: true,
      minOrderValue: true,
      maxDiscount: true,
      startsAt: true,
      expiresAt: true,
      usageLimit: true,
      usageLimitPerUser: true,
      usedCount: true,
      isActive: true
    }
  });

  if (!coupon) {
    throw new CouponValidationError("Invalid promo code");
  }

  if (!coupon.isActive) {
    throw new CouponValidationError("Invalid promo code");
  }

  const now = new Date();

  if (coupon.startsAt && now < coupon.startsAt) {
    throw new CouponValidationError("Invalid promo code");
  }

  if (coupon.expiresAt && now > coupon.expiresAt) {
    throw new CouponValidationError("Invalid promo code");
  }

  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
    throw new CouponValidationError("Invalid promo code");
  }

  if (coupon.minOrderValue !== null && subtotal < coupon.minOrderValue) {
    throw new CouponValidationError("Invalid promo code");
  }

  if (coupon.usageLimitPerUser !== null) {
    if (context?.userId) {
      const usageCount = await prisma.couponUsage.count({
        where: {
          couponId: coupon.id,
          userId: context.userId
        }
      });

      if (usageCount >= coupon.usageLimitPerUser) {
        throw new CouponValidationError("Invalid promo code");
      }
    } else if (context?.email) {
      const usageCount = await prisma.couponUsage.count({
        where: {
          couponId: coupon.id,
          email: context.email.toLowerCase()
        }
      });

      if (usageCount >= coupon.usageLimitPerUser) {
        throw new CouponValidationError("Invalid promo code");
      }
    }
  }

  const discountAmount = calculatePromoDiscount({
    couponType: coupon.type,
    discountValue: coupon.discountValue,
    subtotal,
    maxDiscount: coupon.maxDiscount
  });

  return {
    code: coupon.code,
    type: coupon.type,
    discountValue: coupon.discountValue,
    discountAmount
  };
}
