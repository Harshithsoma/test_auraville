import type { Prisma } from "@prisma/client";
import { HttpError } from "../../utils/http-error";
import { normalizePaymentMethod } from "./payment-method";

type PaymentEvidence = {
  id?: string;
  order_id?: string;
  notes?: { orderId: string };
  amount?: number;
  currency?: string;
  status?: string;
  captured?: boolean;
  amount_refunded?: number;
  method?: string;
};

export type RazorpayWebhookPayload = {
  event: string;
  created_at?: number;
  payload: {
    payment: { entity: PaymentEvidence };
    order: { entity: { id?: string; notes?: { orderId: string } } };
    refund: { entity: { id?: string; payment_id?: string; amount?: number; status?: string } };
  };
};

export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

const shortText = (value: unknown) => typeof value === "string" && value.trim() && value.length <= 256 ? value : undefined;
const integer = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) ? value : undefined;

function orderNotes(value: unknown) {
  const orderId = shortText(record(value).orderId);
  return orderId ? { orderId } : undefined;
}

function safeEntity(value: unknown, names: readonly string[]) {
  const entity = record(value);
  for (const name of names) {
    if (Object.hasOwn(entity, name) && entity[name] !== undefined && !shortText(entity[name])) {
      throw new HttpError(400, "Invalid webhook identifier", undefined, "INVALID_WEBHOOK_PAYLOAD");
    }
  }
  return entity;
}

export function isRefundNotice(event: string) {
  return event === "payment.refunded" || event.startsWith("refund.");
}

// Keep only the evidence used for identity, capture, methods and manual refund reconciliation.
export function projectWebhook(value: unknown): RazorpayWebhookPayload {
  const input = record(value);
  const event = shortText(input.event);
  if (!event) throw new HttpError(400, "Missing webhook event type", undefined, "INVALID_WEBHOOK_PAYLOAD");
  const payload = record(input.payload);
  const financial = event === "payment.failed" || event === "payment.captured" || event === "order.paid";
  const payment = safeEntity(record(payload.payment).entity, financial ? ["id", "order_id"] : []);
  const order = safeEntity(record(payload.order).entity, financial ? ["id"] : []);
  const refund = record(record(payload.refund).entity);

  if (financial && (!shortText(payment.id) || !shortText(payment.order_id))) {
    throw new HttpError(400, "Webhook missing payment/order identifiers", undefined, "INVALID_WEBHOOK_PAYLOAD");
  }
  if (financial && order.id !== undefined && order.id !== payment.order_id) {
    throw new HttpError(400, "Razorpay order/payment mismatch", undefined, "PAYMENT_MISMATCH");
  }
  for (const entity of [payment, order]) {
    const hint = record(entity.notes).orderId;
    if (financial && typeof hint === "string" && hint.trim() && !shortText(hint)) {
      throw new HttpError(400, "Invalid webhook order reference", undefined, "INVALID_WEBHOOK_PAYLOAD");
    }
  }
  if (event === "payment.captured" || event === "order.paid") {
    if ((payment.amount_refunded !== undefined && integer(payment.amount_refunded) === undefined) ||
        (payment.captured !== undefined && typeof payment.captured !== "boolean")) {
      throw new HttpError(400, "Invalid webhook capture evidence", undefined, "INVALID_WEBHOOK_PAYLOAD");
    }
  }
  return {
    event,
    created_at: integer(input.created_at),
    payload: {
      payment: { entity: {
        id: shortText(payment.id), order_id: shortText(payment.order_id), notes: orderNotes(payment.notes),
        amount: integer(payment.amount), currency: shortText(payment.currency), status: shortText(payment.status),
        captured: typeof payment.captured === "boolean" ? payment.captured : undefined,
        amount_refunded: integer(payment.amount_refunded), method: normalizePaymentMethod(payment.method) ?? undefined
      } },
      order: { entity: { id: shortText(order.id), notes: orderNotes(order.notes) } },
      refund: { entity: {
        id: shortText(refund.id), payment_id: shortText(refund.payment_id),
        amount: integer(refund.amount), status: shortText(refund.status)
      } }
    }
  };
}

export async function hasRefundNotice(tx: Prisma.TransactionClient, paymentId: string) {
  const [row] = await tx.$queryRaw<{ found: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM "PaymentWebhookEvent"
      WHERE (
        "eventType" = 'payment.refunded'
        AND payload #>> '{payload,payment,entity,id}' = ${paymentId}
      ) OR (
        "eventType" IN ('refund.created', 'refund.processed')
        AND payload #>> '{payload,refund,entity,payment_id}' = ${paymentId}
      )
    ) AS found
  `;
  return row?.found === true;
}
