import { createHmac, timingSafeEqual } from "crypto";
import { Prisma } from "@prisma/client";
import { env } from "../../config/env";
import { fetchRazorpayPayment } from "../../config/razorpay";
import { matchesGuestCheckoutToken } from "./guest-checkout";
import { retrySerializable } from "../../prisma/retry-serializable";
import { invalidateProductsListCache } from "../products/products.service";
import { prisma } from "../../prisma/prisma.service";
import { HttpError } from "../../utils/http-error";
import { captureMethodMetadata, getCapturedMethod, getCaptureMethod } from "./payment-method";
import { ingestWebhook, processWebhook, recoverWebhooks, type VerifiedWebhook, type WebhookDelivery } from "./webhook-ledger";
import { hasRefundNotice, isRefundNotice, type RazorpayWebhookPayload } from "./webhook-evidence";
import type {
  PaymentVerifyRequest,
  PaymentVerifyResponse,
  RazorpayWebhookResponse
} from "./payments.types";

type ConfirmOrderPaymentParams = {
  orderId?: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature?: string;
  rawPayload?: unknown;
  browser?: { userId?: string; guestCheckoutToken?: string };
  captureEvidence?: unknown;
};

type ConfirmOrderPaymentResult = {
  orderId: string;
  status: PaymentVerifyResponse["data"]["status"] | null;
  needsCaptureEvidence?: true;
  stockChanged?: boolean;
  cartReconciled?: boolean;
};

function paidOrderStatus(status: string): status is NonNullable<ConfirmOrderPaymentResult["status"]> {
  return ["confirmed", "packed", "shipped", "out_for_delivery", "delivered"].includes(status);
}

function requireCapturedPayment(value: unknown, payment: { razorpayOrderId: string; amount: number; currency: string }, paymentId: string) {
  const entity = value as { id?: unknown; order_id?: unknown; status?: unknown; captured?: unknown; amount?: unknown; currency?: unknown; amount_refunded?: unknown } | null;
  if (entity?.id !== paymentId || entity.order_id !== payment.razorpayOrderId || entity.amount !== payment.amount || entity.currency !== payment.currency) {
    throw new HttpError(409, "Payment evidence does not match this order", undefined, "PAYMENT_MISMATCH");
  }
  if (entity.status === "refunded" || (entity.amount_refunded !== undefined && entity.amount_refunded !== 0)) {
    throw new HttpError(409, "This payment has a refund", undefined, "PAYMENT_STATE_CONFLICT");
  }
  if (entity.status === "failed") {
    throw new HttpError(409, "The provider reports that this payment failed", undefined, "PAYMENT_FAILED");
  }
  if (entity.status !== "captured" || entity.captured === false) {
    throw new HttpError(409, "Payment capture is not confirmed yet", undefined, "PAYMENT_CAPTURE_PENDING");
  }
}

function buildHexHmacSha256(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

function signaturesMatch(expected: string, provided: string): boolean {
  const expectedBuffer = Buffer.from(expected, "utf8");
  const providedBuffer = Buffer.from(provided, "utf8");

  if (expectedBuffer.length !== providedBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, providedBuffer);
}

function ensureValidPaymentSignature(input: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): void {
  const signedPayload = `${input.razorpayOrderId}|${input.razorpayPaymentId}`;
  const expectedSignature = buildHexHmacSha256(signedPayload, env.RAZORPAY_KEY_SECRET);

  if (!signaturesMatch(expectedSignature, input.razorpaySignature)) {
    throw new HttpError(400, "Invalid payment signature", undefined, "INVALID_PAYMENT_SIGNATURE");
  }
}

async function reconcilePurchasedAccountCart(tx: Prisma.TransactionClient, order: {
  userId: string | null;
  createdAt: Date;
  items: { productId: string; variantId: string; quantity: number }[];
}) {
  if (!order.userId) return;
  // A replay cannot delete rows created or updated after this checkout began.
  await tx.userCartItem.deleteMany({
    where: {
      userId: order.userId,
      updatedAt: { lt: order.createdAt },
      OR: order.items.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity }))
    }
  });
}

async function confirmOrderPaymentInTransaction(
  tx: Prisma.TransactionClient,
  params: ConfirmOrderPaymentParams
): Promise<ConfirmOrderPaymentResult> {
  const order = params.orderId
    ? await tx.order.findUnique({
        where: { id: params.orderId },
        include: {
          payment: true,
          items: {
            select: {
              id: true,
              variantDbId: true,
              productId: true,
              variantId: true,
              quantity: true
            }
          }
        }
      })
    : await tx.order.findUnique({
        where: { razorpayOrderId: params.razorpayOrderId },
        include: {
          payment: true,
          items: {
            select: {
              id: true,
              variantDbId: true,
              productId: true,
              variantId: true,
              quantity: true
            }
          }
        }
      });

  if (!order || (params.browser && (order.userId !== null
    ? order.userId !== params.browser.userId
    : !matchesGuestCheckoutToken(params.browser.guestCheckoutToken, order.id, order.razorpayOrderId ?? "")))) {
    throw new HttpError(404, "Order not found", undefined, "ORDER_NOT_FOUND");
  }

  if (!order.payment) {
    throw new HttpError(400, "Payment not initialized for order", undefined, "PAYMENT_NOT_FOUND");
  }

  if (order.razorpayOrderId !== params.razorpayOrderId) {
    throw new HttpError(
      400,
      "Razorpay order mismatch",
      undefined,
      "PAYMENT_MISMATCH"
    );
  }

  if (order.payment.razorpayOrderId !== params.razorpayOrderId) {
    throw new HttpError(
      400,
      "Razorpay payment mismatch",
      undefined,
      "PAYMENT_MISMATCH"
    );
  }

  const payment = order.payment;
  const webhookReplay = !params.browser && (payment.status === "paid" || payment.status === "refunded");
  if (webhookReplay && !payment.razorpayPaymentId) {
    // Old rows without a recorded winner may not be reconciled or rewritten.
    throw new HttpError(409, "No winning payment is recorded", undefined, "PAYMENT_STATE_CONFLICT");
  }
  if (payment.amount !== order.total * 100 || payment.currency !== "INR") {
    throw new HttpError(409, "Stored payment does not match this order", undefined, "PAYMENT_STATE_CONFLICT");
  }

  if (!params.browser) requireCapturedPayment(params.captureEvidence, payment, params.razorpayPaymentId);
  if (payment.razorpayPaymentId && payment.razorpayPaymentId !== params.razorpayPaymentId) {
    throw new HttpError(409, "A different payment is already recorded for this order", undefined, "PAYMENT_ATTEMPT_CONFLICT");
  }

  if (payment.status === "paid" || payment.status === "refunded") {
    if (params.browser && (payment.status !== "paid" || !payment.razorpayPaymentId ||
      !payment.razorpaySignature || !paidOrderStatus(order.status))) {
      throw new HttpError(409, "Payment cannot be reconciled with the current order state", undefined, "PAYMENT_STATE_CONFLICT");
    }

    if (params.browser) {
      const persisted = payment.rawPayload as RazorpayWebhookPayload & { captureConfirmed?: boolean } | null;
      const signedCapture = persisted && (persisted.event === "payment.captured" || persisted.event === "order.paid")
        ? persisted.payload?.payment?.entity : undefined;
      if (signedCapture) {
        requireCapturedPayment(signedCapture, payment, params.razorpayPaymentId);
      } else if (persisted?.captureConfirmed !== true) {
        if (params.captureEvidence === undefined) return { orderId: order.id, status: null, needsCaptureEvidence: true };
        requireCapturedPayment(params.captureEvidence, payment, params.razorpayPaymentId);
      }
      await reconcilePurchasedAccountCart(tx, order);
    }

    const method = getCaptureMethod(params.rawPayload, params.razorpayOrderId, params.razorpayPaymentId);
    if (method && !getCapturedMethod(payment)) {
      requireCapturedPayment(params.captureEvidence, payment, params.razorpayPaymentId);
      await tx.payment.update({
        where: { id: payment.id },
        data: { rawPayload: captureMethodMetadata(payment.rawPayload, params.razorpayPaymentId, method) }
      });
    }
    return { orderId: order.id, status: paidOrderStatus(order.status) ? order.status : null, cartReconciled: Boolean(params.browser && order.userId) };
  }

  if ((order.status !== "pending" && order.status !== "payment_failed") ||
    order.fulfillmentStage !== "order_placed" || payment.razorpayPaymentId) {
    throw new HttpError(409, "Order is not eligible for payment confirmation", undefined, "PAYMENT_STATE_CONFLICT");
  }

  const otherPayment = await tx.payment.findUnique({ where: { razorpayPaymentId: params.razorpayPaymentId }, select: { id: true } });
  if (otherPayment && otherPayment.id !== payment.id) {
    throw new HttpError(409, "Payment is associated with another order", undefined, "PAYMENT_ATTEMPT_CONFLICT");
  }
  if (params.browser && params.captureEvidence === undefined) {
    return { orderId: order.id, status: null, needsCaptureEvidence: true };
  }
  if (params.browser) requireCapturedPayment(params.captureEvidence, payment, params.razorpayPaymentId);
  if (await hasRefundNotice(tx, params.razorpayPaymentId)) {
    throw new HttpError(409, "Payment requires refund reconciliation", undefined, "PAYMENT_REFUND_REVIEW");
  }

  await recordCouponUsageForPaidOrder({
    tx,
    order
  });

  for (const item of order.items) {
    const updated = await tx.productVariant.updateMany({
      where: {
        id: item.variantDbId,
        stock: {
          gte: item.quantity
        }
      },
      data: {
        stock: {
          decrement: item.quantity
        }
      }
    });

    if (updated.count !== 1) {
      throw new HttpError(
        409,
        "Insufficient stock during payment verification",
        undefined,
        "INSUFFICIENT_STOCK"
      );
    }
  }

  const paymentUpdateData: Prisma.PaymentUpdateInput = {
    status: "paid",
    razorpayPaymentId: params.razorpayPaymentId,
    razorpaySignature: params.razorpaySignature
  };

  if (params.rawPayload !== undefined) {
    paymentUpdateData.rawPayload = params.browser ? { source: "verify", captureConfirmed: true } : params.rawPayload as Prisma.InputJsonValue;
  }

  await tx.payment.update({
    where: { id: order.payment.id },
    data: paymentUpdateData
  });

  await tx.order.update({
    where: { id: order.id },
    data: { status: "confirmed" }
  });

  if (params.browser) await reconcilePurchasedAccountCart(tx, order);

  return {
    orderId: order.id,
    status: "confirmed",
    stockChanged: order.items.length > 0,
    cartReconciled: Boolean(params.browser && order.userId)
  };
}

async function confirmOrderPayment(params: ConfirmOrderPaymentParams): Promise<ConfirmOrderPaymentResult> {
  const result = await prisma.$transaction(tx => confirmOrderPaymentInTransaction(tx, params), {
    isolationLevel: "Serializable"
  });
  if (result.stockChanged) invalidateProductsListCache();
  return result;
}

async function markPaymentFailedInTransaction(tx: Prisma.TransactionClient, params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  rawPayload: RazorpayWebhookPayload;
}): Promise<void> {
  const order = await tx.order.findUnique({
    where: { razorpayOrderId: params.razorpayOrderId },
    include: {
      payment: {
        select: { id: true, status: true, razorpayOrderId: true, razorpayPaymentId: true }
      }
    }
  });

  if (!order?.payment) {
    throw new HttpError(404, "Order not found", undefined, "ORDER_NOT_FOUND");
  }

  const { payment } = order;
  const orderHint = params.rawPayload.payload?.order?.entity?.notes?.orderId;
  const attemptHint = params.rawPayload.payload?.payment?.entity?.notes?.orderId;
  if (
    payment.razorpayOrderId !== params.razorpayOrderId ||
    [orderHint, attemptHint].some(hint => typeof hint === "string" && hint.trim() && hint.trim() !== order.id)
  ) {
    throw new HttpError(400, "Razorpay order/payment mismatch", undefined, "PAYMENT_MISMATCH");
  }

  const recordedAttempt = await tx.payment.findUnique({
    where: { razorpayPaymentId: params.razorpayPaymentId },
    select: { id: true }
  });
  if (recordedAttempt && recordedAttempt.id !== payment.id) {
    throw new HttpError(400, "Razorpay order/payment mismatch", undefined, "PAYMENT_MISMATCH");
  }

  // Only an unpaid, unfulfilled order can be failed by an individual attempt.
  if (
    (payment.status !== "created" && payment.status !== "failed") ||
    payment.razorpayPaymentId !== null ||
    (order.status !== "pending" && order.status !== "payment_failed") ||
    order.fulfillmentStage !== "order_placed"
  ) {
    return;
  }

  await tx.payment.update({
    where: { id: payment.id },
    data: { status: "failed", rawPayload: params.rawPayload }
  });

  if (order.status !== "payment_failed") {
    await tx.order.update({ where: { id: order.id }, data: { status: "payment_failed" } });
  }
}

function parseOrderIdHint(payload: RazorpayWebhookPayload): string | undefined {
  const orderNotesValue = payload.payload?.order?.entity?.notes?.orderId;
  if (typeof orderNotesValue === "string" && orderNotesValue.trim().length > 0) {
    return orderNotesValue.trim();
  }

  const paymentNotesValue = payload.payload?.payment?.entity?.notes?.orderId;
  if (typeof paymentNotesValue === "string" && paymentNotesValue.trim().length > 0) {
    return paymentNotesValue.trim();
  }

  return undefined;
}

async function recordCouponUsageForPaidOrder(params: {
  tx: any;
  order: {
    id: string;
    couponCode: string | null;
    userId: string | null;
    email: string;
  };
}): Promise<void> {
  const couponCode = params.order.couponCode?.trim();

  if (!couponCode) {
    return;
  }

  const coupon = await params.tx.coupon.findUnique({
    where: { code: couponCode },
    select: {
      id: true,
      code: true,
      usageLimit: true,
      usageLimitPerUser: true
    }
  });

  if (!coupon) {
    throw new HttpError(
      409,
      "Applied coupon is no longer available",
      { orderId: params.order.id, couponCode },
      "COUPON_NOT_FOUND"
    );
  }

  const existingUsage = await params.tx.couponUsage.findFirst({
    where: {
      couponId: coupon.id,
      orderId: params.order.id
    },
    select: { id: true }
  });

  if (existingUsage) {
    return;
  }

  if (coupon.usageLimitPerUser !== null) {
    if (params.order.userId) {
      const usageCount = await params.tx.couponUsage.count({
        where: {
          couponId: coupon.id,
          userId: params.order.userId
        }
      });

      if (usageCount >= coupon.usageLimitPerUser) {
        throw new HttpError(
          409,
          "Coupon usage limit exceeded",
          {
            orderId: params.order.id,
            couponCode: coupon.code
          },
          "COUPON_USAGE_LIMIT_EXCEEDED"
        );
      }
    } else {
      const usageCount = await params.tx.couponUsage.count({
        where: {
          couponId: coupon.id,
          email: params.order.email.toLowerCase()
        }
      });

      if (usageCount >= coupon.usageLimitPerUser) {
        throw new HttpError(
          409,
          "Coupon usage limit exceeded",
          {
            orderId: params.order.id,
            couponCode: coupon.code
          },
          "COUPON_USAGE_LIMIT_EXCEEDED"
        );
      }
    }
  }

  if (coupon.usageLimit !== null) {
    const updated = await params.tx.coupon.updateMany({
      where: {
        id: coupon.id,
        usedCount: {
          lt: coupon.usageLimit
        }
      },
      data: {
        usedCount: {
          increment: 1
        }
      }
    });

    if (updated.count !== 1) {
      throw new HttpError(
        409,
        "Coupon usage limit exceeded",
        {
          orderId: params.order.id,
          couponCode: coupon.code
        },
        "COUPON_USAGE_LIMIT_EXCEEDED"
      );
    }
  } else {
    await params.tx.coupon.update({
      where: { id: coupon.id },
      data: {
        usedCount: {
          increment: 1
        }
      }
    });
  }

  await params.tx.couponUsage.create({
    data: {
      couponId: coupon.id,
      userId: params.order.userId,
      email: params.order.email.toLowerCase(),
      orderId: params.order.id
    }
  });
}

export async function verifyPayment(input: PaymentVerifyRequest, userId?: string): Promise<PaymentVerifyResponse> {
  ensureValidPaymentSignature({
    razorpayOrderId: input.razorpayOrderId,
    razorpayPaymentId: input.razorpayPaymentId,
    razorpaySignature: input.razorpaySignature
  });

  const confirmation: ConfirmOrderPaymentParams = {
    orderId: input.orderId,
    razorpayOrderId: input.razorpayOrderId,
    razorpayPaymentId: input.razorpayPaymentId,
    razorpaySignature: input.razorpaySignature,
    rawPayload: {
      source: "verify",
      verifiedAt: new Date().toISOString(),
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId
    },
    browser: { userId, guestCheckoutToken: input.guestCheckoutToken }
  };
  let result = await retrySerializable(() => confirmOrderPayment(confirmation));
  if (result.needsCaptureEvidence) {
    const captureEvidence = await fetchRazorpayPayment(input.razorpayPaymentId);
    result = await retrySerializable(() => confirmOrderPayment({ ...confirmation, captureEvidence }));
  }
  if (!result.status) throw new HttpError(409, "Payment confirmation is incomplete", undefined, "PAYMENT_STATE_CONFLICT");

  return {
    data: {
      orderId: result.orderId,
      status: result.status,
      paymentStatus: "paid",
      cartReconciled: result.cartReconciled ?? false
    }
  };
}

async function applyWebhook(tx: Prisma.TransactionClient, { event: payload, signature }: VerifiedWebhook) {
  const eventType = payload.event;
  if (isRefundNotice(eventType)) return { manualCode: "PAYMENT_REFUND_REVIEW" };

  if (eventType === "payment.captured" || eventType === "order.paid" || eventType === "payment.failed") {
    const attempt = payload.payload.payment.entity;
    if (!attempt?.id || !attempt.order_id) {
      throw new HttpError(400, "Webhook missing payment/order identifiers", undefined, "INVALID_WEBHOOK_PAYLOAD");
    }
    if (eventType === "payment.failed") {
      await markPaymentFailedInTransaction(tx, {
        razorpayOrderId: attempt.order_id,
        razorpayPaymentId: attempt.id,
        rawPayload: payload
      });
      return {};
    }

    return confirmOrderPaymentInTransaction(tx, {
      orderId: parseOrderIdHint(payload),
      razorpayOrderId: attempt.order_id,
      razorpayPaymentId: attempt.id,
      razorpaySignature: signature,
      rawPayload: payload,
      captureEvidence: attempt
    });
  }
  return {};
}

export async function processRazorpayWebhook(delivery: WebhookDelivery): Promise<RazorpayWebhookResponse> {
  const verified = await ingestWebhook(delivery);
  const result = await processWebhook(verified.id, applyWebhook, verified);
  if (result.stockChanged) invalidateProductsListCache();
  if (result.error) throw result.error;
  return { data: { received: true, event: verified.event.event, idempotent: result.idempotent } };
}

export function recoverPaymentWebhooks() {
  return recoverWebhooks(applyWebhook, invalidateProductsListCache);
}
