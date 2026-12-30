import { randomBytes } from "crypto";
import type { Prisma } from "@prisma/client";
import { env } from "../../config/env";
import type { AuthenticatedUser } from "../../middleware/auth.middleware";
import { prisma } from "../../prisma/prisma.service";
import { sha256 } from "../../utils/hash";
import { escapeHtml } from "../../utils/html";
import contentUrls from "../../utils/content-urls.cjs";
const { isContentImageUrl } = contentUrls;
import { logFailure } from "../../utils/diagnostics";
import { HttpError } from "../../utils/http-error";
import { hasVerifiedDelivery, purchaseEvidenceSelect } from "../orders/order-integrity";
import { invalidateProductsListCache } from "../products/products.service";
import type {
  CreateReviewRequest,
  CreateReviewResponse,
  ListReviewsQuery,
  ListReviewsResponse,
  VerifiedRateRequest,
  VerifiedReviewPromptResponse,
  VerifiedReviewTextRequest
} from "./reviews.types";

function maskEmail(email: string | null): string {
  if (!email) {
    return "masked";
  }

  const [localPart, domainPart] = email.split("@");
  if (!localPart || !domainPart) {
    return "masked";
  }

  const firstChar = localPart[0]?.toLowerCase() ?? "*";
  return `${firstChar}***@${domainPart.toLowerCase()}`;
}

function snapshotName(user: AuthenticatedUser): string {
  if (user.name && user.name.trim().length > 0) {
    return user.name.trim();
  }

  const fallback = user.email.split("@")[0];
  return fallback && fallback.trim().length > 0 ? fallback : "Auraville User";
}

function isValidEmail(email: string): boolean {
  return /^\S+@\S+\.\S+$/.test(email);
}

function buildReviewLink(params: { token: string; rating: number }): string {
  const origin = env.FRONTEND_URL.replace(/\/+$/, "");
  const url = new URL("/review", origin);
  url.hash = new URLSearchParams({ token: params.token, rating: String(params.rating) }).toString();
  return url.toString();
}

function buildReviewEmail(params: {
  productName: string;
  productImage: string;
  links: Array<{ rating: number; url: string }>;
}) {
  const productName = params.productName.replace(/[\r\n]+/g, " ");
  const htmlName = escapeHtml(productName);
  const resolvedImage = isContentImageUrl(params.productImage) ? new URL(params.productImage, env.FRONTEND_URL).toString() : undefined;
  const subject = `How was your ${productName}?`;
  const textLines = [
    `Thanks for your Auraville order. How was your ${params.productName}?`,
    "",
    ...params.links.map((item) => `${item.rating} star${item.rating > 1 ? "s" : ""}: ${item.url}`),
    "",
    "Auraville"
  ];

  const starsHtml = params.links
    .map(
      (item) =>
        `<a href="${escapeHtml(item.url)}" style="text-decoration:none;font-size:24px;line-height:1;margin-right:8px;color:#c99a2e;">${"★".repeat(item.rating)}${"☆".repeat(5 - item.rating)}</a>`
    )
    .join("");

  const htmlContent = `
  <div style="font-family:Arial,Helvetica,sans-serif;color:#1f2d26;line-height:1.5;">
    <h2 style="margin:0 0 12px;">How was your ${htmlName}?</h2>
    <p style="margin:0 0 12px;">Tap a star rating below to rate your delivered product.</p>
    <div style="margin:10px 0 16px;">${starsHtml}</div>
    <a href="${escapeHtml(params.links[4]?.url ?? params.links[0]?.url ?? "")}" style="display:inline-block;background:#2f5d45;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700;">
      Rate now
    </a>
    ${resolvedImage ? `<div style="margin-top:16px;"><img src="${escapeHtml(resolvedImage)}" alt="${htmlName}" style="max-width:220px;border-radius:12px;" /></div>` : ""}
    <p style="margin:16px 0 0;">Auraville</p>
  </div>
  `.trim();

  return {
    subject,
    textContent: textLines.join("\n"),
    htmlContent
  };
}

async function sendReviewRequestEmail(params: {
  email: string;
  productName: string;
  productImage: string;
  links: Array<{ rating: number; url: string }>;
}): Promise<void> {
  if (env.OTP_DELIVERY_MODE === "dev_log") {
    return;
  }

  if (env.OTP_EMAIL_PROVIDER !== "brevo" || !env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) {
    throw new HttpError(
      500,
      "Review email provider is not configured",
      undefined,
      "REVIEW_EMAIL_PROVIDER_NOT_CONFIGURED"
    );
  }

  const content = buildReviewEmail(params);
  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), env.EXTERNAL_API_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": env.BREVO_API_KEY
      },
      body: JSON.stringify({
        sender: {
          email: env.BREVO_SENDER_EMAIL,
          name: env.BREVO_SENDER_NAME || "Auraville"
        },
        to: [{ email: params.email }],
        subject: content.subject,
        textContent: content.textContent,
        htmlContent: content.htmlContent
      }),
      signal: abortController.signal,
      redirect: "error"
    });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    await response.text();
    throw new HttpError(500, "Unable to send review request email", undefined, "REVIEW_EMAIL_SEND_FAILED");
  }
}

async function ensureValidProductForReview(productId: string): Promise<void> {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      isActive: true
    }
  });

  if (!product || !product.isActive) {
    throw new HttpError(404, "Product not found", undefined, "PRODUCT_NOT_FOUND");
  }
}

async function enforceReviewFrequencyLimit(params: {
  userId: string;
  productId: string | null;
}): Promise<void> {
  const cutoff = new Date(Date.now() - 2 * 60 * 1000);

  const latest = await prisma.review.findFirst({
    where: {
      userId: params.userId,
      productId: params.productId,
      createdAt: {
        gte: cutoff
      }
    },
    select: {
      id: true
    },
    orderBy: {
      createdAt: "desc"
    }
  });

  if (latest) {
    throw new HttpError(
      429,
      "Please wait before submitting another review",
      {
        cooldownSeconds: 120
      },
      "REVIEW_RATE_LIMITED"
    );
  }
}

async function recomputeProductRating(
  tx: Prisma.TransactionClient,
  productId: string
): Promise<void> {
  const aggregate = await tx.review.aggregate({
    where: {
      productId,
      verifiedRatingKey: {
        not: null
      }
    },
    _avg: {
      rating: true
    },
    _count: {
      rating: true
    }
  });

  await tx.product.update({
    where: {
      id: productId
    },
    data: {
      rating: aggregate._avg.rating ?? 0,
      reviewCount: aggregate._count.rating ?? 0
    }
  });
}

function getVerifiedRatingKey(userId: string, productId: string): string {
  return userId + ":" + productId;
}

async function resolveDeliveredOrderItemForVerifiedReview(tx: Prisma.TransactionClient, params: {
  userId: string;
  payload: VerifiedRateRequest;
}) {
  // Keep the matched order and payment stable through the rating write.
  await tx.$queryRaw`SELECT o.id FROM "Order" o JOIN "Payment" p ON p."orderId" = o.id
    WHERE o.id = ${params.payload.orderId} AND o."userId" = ${params.userId} FOR SHARE OF o, p`;
  const order = await tx.order.findFirst({
    where: {
      id: params.payload.orderId,
      userId: params.userId,
      status: "delivered"
    },
    select: {
      id: true,
      email: true,
      ...purchaseEvidenceSelect,
      items: {
        where: {
          id: params.payload.orderItemId
        },
        select: {
          id: true,
          productId: true,
          name: true
        }
      }
    }
  });

  if (!order || !hasVerifiedDelivery(order)) {
    throw new HttpError(
      400,
      "Only verified delivered purchases can be rated from this flow.",
      undefined,
      "REVIEW_NOT_ELIGIBLE"
    );
  }

  const orderItem = order.items[0];
  if (!orderItem || orderItem.productId !== params.payload.productId) {
    throw new HttpError(400, "Invalid product rating target", undefined, "REVIEW_NOT_ELIGIBLE");
  }

  return {
    orderId: order.id,
    orderItemId: orderItem.id,
    productId: orderItem.productId,
    productName: orderItem.name,
    email: order.email
  };
}

export async function createReview(params: {
  user: AuthenticatedUser;
  payload: CreateReviewRequest;
}): Promise<CreateReviewResponse> {
  const { user, payload } = params;
  const normalizedProductId = payload.productId?.trim() || null;

  if (normalizedProductId) {
    await ensureValidProductForReview(normalizedProductId);
  }

  await enforceReviewFrequencyLimit({
    userId: user.id,
    productId: normalizedProductId
  });

  const created = await prisma.review.create({
    data: {
      userId: user.id,
      name: snapshotName(user),
      email: user.email.toLowerCase(),
      rating: payload.rating,
      subject: payload.subject.trim(),
      body: payload.body.trim(),
      productId: normalizedProductId,
      isApproved: false,
      textStatus: "PENDING"
    },
    select: {
      id: true
    }
  });

  return {
    data: {
      id: created.id,
      message: "Review submitted for approval"
    }
  };
}

type VerifiedRating = { user: AuthenticatedUser; payload: VerifiedRateRequest };

async function persistVerifiedRating(tx: Prisma.TransactionClient, { user, payload }: VerifiedRating) {
  // Serialize ratings for this product before calculating its shared aggregate.
  await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${payload.productId} FOR UPDATE`;
  const target = await resolveDeliveredOrderItemForVerifiedReview(tx, { userId: user.id, payload });
  const verifiedRatingKey = getVerifiedRatingKey(user.id, target.productId);

  const review = await tx.review.upsert({
    where: {
      verifiedRatingKey
    },
    create: {
      userId: user.id,
      orderId: target.orderId,
      orderItemId: target.orderItemId,
      productId: target.productId,
      name: snapshotName(user),
      email: user.email.toLowerCase(),
      rating: payload.rating,
      subject: null,
      body: "",
      isVerifiedPurchase: true,
      isApproved: false,
      verifiedRatingKey,
      textStatus: "NONE"
    },
    update: {
      orderId: target.orderId,
      orderItemId: target.orderItemId,
      rating: payload.rating,
      name: snapshotName(user),
      email: user.email.toLowerCase(),
      isVerifiedPurchase: true
    },
    select: {
      id: true
    }
  });

  await recomputeProductRating(tx, target.productId);
  return review;
}

export async function createVerifiedReviewRating(params: VerifiedRating): Promise<{ data: { reviewId: string; message: string } }> {
  await ensureValidProductForReview(params.payload.productId);
  const result = await prisma.$transaction(tx => persistVerifiedRating(tx, params));
  invalidateProductsListCache();
  return {
    data: {
      reviewId: result.id,
      message: "Rating saved. Optional written feedback can be submitted for approval."
    }
  };
}

export async function updateVerifiedReviewText(params: {
  user: AuthenticatedUser;
  payload: VerifiedReviewTextRequest;
}): Promise<{ data: { reviewId: string; message: string } }> {
  const review = await prisma.review.findFirst({
    where: {
      id: params.payload.reviewId,
      userId: params.user.id,
      isVerifiedPurchase: true,
      verifiedRatingKey: {
        not: null
      }
    },
    select: {
      id: true
    }
  });

  if (!review) {
    throw new HttpError(404, "Verified rating not found", undefined, "REVIEW_NOT_FOUND");
  }

  const subject = params.payload.subject?.trim();
  const body = params.payload.body?.trim();

  await prisma.review.update({
    where: {
      id: review.id
    },
    data: {
      ...(subject !== undefined && subject.length > 0 ? { subject } : {}),
      ...(body !== undefined && body.length > 0 ? { body } : {}),
      isApproved: false,
      textStatus: "PENDING"
    }
  });

  return {
    data: {
      reviewId: review.id,
      message: "Written review submitted for approval. Your star rating remains live."
    }
  };
}

export async function getVerifiedReviewPrompt(user: AuthenticatedUser): Promise<VerifiedReviewPromptResponse> {
  const deliveredOrders = await prisma.order.findMany({
    where: {
      userId: user.id,
      status: "delivered",
      fulfillmentStage: "delivered",
      payment: { is: { status: { in: ["paid", "refunded"] }, razorpayPaymentId: { not: null }, razorpaySignature: { not: null } } }
    },
    select: {
      id: true,
      createdAt: true,
      ...purchaseEvidenceSelect,
      items: {
        select: {
          id: true,
          productId: true,
          slug: true,
          name: true,
          image: true
        }
      }
    },
    orderBy: {
      createdAt: "desc"
    },
    take: 10
  });

  const candidates: Array<{
    productId: string;
    productName: string;
    productSlug: string;
    productImage: string;
    orderId: string;
    orderItemId: string;
  }> = [];
  const seenProductIds = new Set<string>();

  for (const order of deliveredOrders) {
    if (!hasVerifiedDelivery(order)) continue;
    for (const item of order.items) {
      if (seenProductIds.has(item.productId)) continue;
      seenProductIds.add(item.productId);
      candidates.push({
        productId: item.productId,
        productName: item.name,
        productSlug: item.slug,
        productImage: item.image,
        orderId: order.id,
        orderItemId: item.id
      });
    }
  }

  if (candidates.length === 0) {
    return { data: null };
  }

  const existingRatings = await prisma.review.findMany({
    where: {
      userId: user.id,
      productId: {
        in: candidates.map((item) => item.productId)
      },
      verifiedRatingKey: {
        not: null
      }
    },
    select: {
      productId: true
    }
  });
  const ratedProductIds = new Set(existingRatings.map((item) => item.productId).filter(Boolean) as string[]);
  const prompt = candidates.find((item) => !ratedProductIds.has(item.productId));

  return {
    data: prompt ?? null
  };
}

export async function createVerifiedReviewFromEmailLink(params: {
  token: string;
  rating: number;
}): Promise<{ data: { reviewId: string; message: string; productSlug: string } }> {
  const response = await prisma.$transaction(async tx => {
    const tokenHash = sha256(params.token);
    await tx.$queryRaw`SELECT id FROM "ReviewRequestToken" WHERE "tokenHash" = ${tokenHash} FOR UPDATE`;
    const tokenRecord = await tx.reviewRequestToken.findUnique({
      where: {
        tokenHash
      },
      select: {
        id: true,
        userId: true,
        productId: true,
        orderId: true,
        orderItemId: true,
        usedAt: true,
        expiresAt: true,
        order: { select: purchaseEvidenceSelect },
        product: {
          select: {
            isActive: true,
            slug: true
          }
        }
      }
    });

    if (!tokenRecord || !tokenRecord.product.isActive || tokenRecord.expiresAt < new Date() || !hasVerifiedDelivery(tokenRecord.order)) {
      throw new HttpError(400, "Invalid or expired review link", undefined, "INVALID_REVIEW_LINK");
    }

    if (tokenRecord.usedAt) {
      const existing = await tx.review.findUnique({
        where: {
          verifiedRatingKey: getVerifiedRatingKey(tokenRecord.userId, tokenRecord.productId)
        },
        select: {
          id: true
        }
      });

      if (!existing) {
        throw new HttpError(400, "Review link already used", undefined, "INVALID_REVIEW_LINK");
      }

      return {
        data: {
          reviewId: existing.id,
          message: "Rating already saved for this delivered product.",
          productSlug: tokenRecord.product.slug
        }
      };
    }

    const order = await tx.order.findFirst({
      where: {
        id: tokenRecord.orderId,
        userId: tokenRecord.userId,
        status: "delivered"
      },
      select: {
        id: true,
        email: true,
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            phone: true,
            role: true
          }
        }
      }
    });

    if (!order || !order.user) {
      throw new HttpError(400, "Review link is no longer valid", undefined, "INVALID_REVIEW_LINK");
    }

    const ratingResult = await persistVerifiedRating(tx, {
      user: {
        id: order.user.id,
        email: order.user.email,
        name: order.user.name,
        phone: order.user.phone,
        role: order.user.role
      },
      payload: {
        orderId: tokenRecord.orderId,
        orderItemId: tokenRecord.orderItemId,
        productId: tokenRecord.productId,
        rating: params.rating
      }
    });

    await tx.reviewRequestToken.update({
      where: {
        id: tokenRecord.id
      },
      data: {
        usedAt: new Date(),
        suggestedRating: params.rating
      }
    });

    return {
      data: {
        reviewId: ratingResult.id,
        message: "Rating saved. Optional written feedback can be submitted for approval.",
        productSlug: tokenRecord.product.slug
      }
    };
  });
  invalidateProductsListCache();
  return response;
}

export async function updateVerifiedReviewTextFromEmailLink(params: {
  token: string;
  reviewId: string;
  subject?: string;
  body?: string;
}): Promise<{ data: { reviewId: string; message: string } }> {
  const tokenHash = sha256(params.token);
  const tokenRecord = await prisma.reviewRequestToken.findUnique({
    where: {
      tokenHash
    },
    select: {
      userId: true,
      productId: true,
      usedAt: true,
      expiresAt: true,
      order: { select: purchaseEvidenceSelect }
    }
  });

  if (!tokenRecord || !tokenRecord.usedAt || tokenRecord.expiresAt < new Date() || !hasVerifiedDelivery(tokenRecord.order)) {
    throw new HttpError(400, "Invalid or expired review link", undefined, "INVALID_REVIEW_LINK");
  }

  const review = await prisma.review.findFirst({
    where: {
      id: params.reviewId,
      userId: tokenRecord.userId,
      productId: tokenRecord.productId,
      isVerifiedPurchase: true,
      verifiedRatingKey: {
        not: null
      }
    },
    select: {
      id: true
    }
  });

  if (!review) {
    throw new HttpError(404, "Verified review not found", undefined, "REVIEW_NOT_FOUND");
  }

  const subject = params.subject?.trim();
  const body = params.body?.trim();

  await prisma.review.update({
    where: {
      id: review.id
    },
    data: {
      ...(subject !== undefined && subject.length > 0 ? { subject } : {}),
      ...(body !== undefined && body.length > 0 ? { body } : {}),
      isApproved: false,
      textStatus: "PENDING"
    }
  });

  return {
    data: {
      reviewId: review.id,
      message: "Written review submitted for approval. Your star rating remains live."
    }
  };
}

export async function sendDeliveredOrderReviewRequestEmails(orderId: string): Promise<void> {
  const order = await prisma.order.findUnique({
    where: {
      id: orderId
    },
    select: {
      id: true,
      ...purchaseEvidenceSelect,
      email: true,
      userId: true,
      items: {
        select: {
          id: true,
          productId: true,
          name: true,
          image: true
        }
      }
    }
  });

  if (!order || !hasVerifiedDelivery(order) || order.payment?.status !== "paid" || !order.userId || !isValidEmail(order.email)) {
    return;
  }

  const uniqueItems = order.items.filter(
    (item, index, items) => items.findIndex((candidate) => candidate.productId === item.productId) === index
  );
  const productIds = uniqueItems.map((item) => item.productId);
  const now = new Date();
  const [existingRatings, existingTokens] = await Promise.all([
    prisma.review.findMany({
      where: {
        userId: order.userId,
        productId: {
          in: productIds
        },
        verifiedRatingKey: {
          not: null
        }
      },
      select: {
        productId: true
      }
    }),
    prisma.reviewRequestToken.findMany({
      where: {
        userId: order.userId,
        productId: {
          in: productIds
        },
        usedAt: null,
        expiresAt: {
          gt: now
        }
      },
      select: {
        productId: true
      }
    })
  ]);
  const ratedProductIds = new Set(existingRatings.map((review) => review.productId).filter(Boolean) as string[]);
  const tokenProductIds = new Set(existingTokens.map((token) => token.productId));

  for (const item of uniqueItems) {
    if (ratedProductIds.has(item.productId) || tokenProductIds.has(item.productId)) {
      continue;
    }

    const token = randomBytes(32).toString("base64url");
    const tokenHash = sha256(token);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const createdToken = await prisma.reviewRequestToken.create({
      data: {
        tokenHash,
        userId: order.userId,
        productId: item.productId,
        orderId: order.id,
        orderItemId: item.id,
        email: order.email.toLowerCase(),
        expiresAt
      }
    });

    const links = [1, 2, 3, 4, 5].map((rating) => ({
      rating,
      url: buildReviewLink({
        token,
        rating
      })
    }));

    try {
      await sendReviewRequestEmail({
        email: order.email.toLowerCase(),
        productName: item.name,
        productImage: item.image,
        links
      });
    } catch (error) {
      await prisma.reviewRequestToken.delete({
        where: {
          id: createdToken.id
        }
      }).catch(() => undefined);
      if (env.NODE_ENV !== "test") logFailure("review_delivery_failed", { status: 502 });
    }
  }
}

export async function listApprovedReviews(query: ListReviewsQuery): Promise<ListReviewsResponse> {
  const where = {
    OR: [
      {
        isVerifiedPurchase: false,
        isApproved: true
      },
      {
        verifiedRatingKey: {
          not: null
        },
        textStatus: "APPROVED" as const,
        isApproved: true
      }
    ],
    ...(query.productId ? { productId: query.productId } : {})
  };

  const [total, reviews] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      select: {
        id: true,
        rating: true,
        subject: true,
        body: true,
        productId: true,
        createdAt: true,
        name: true,
        email: true
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit
    })
  ]);

  return {
    data: reviews.map((review) => ({
      id: review.id,
      rating: review.rating,
      subject: review.subject ?? "",
      body: review.body,
      productId: review.productId,
      createdAt: review.createdAt.toISOString(),
      user: {
        name: review.name,
        email: maskEmail(review.email)
      }
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit)
    }
  };
}
