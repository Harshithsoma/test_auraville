import type { OrderFulfillmentStage, OrderStatus, PaymentStatus } from "@prisma/client";

export const fulfillmentByStatus = {
  confirmed: "order_placed",
  packed: "processing",
  shipped: "shipped",
  out_for_delivery: "out_for_delivery",
  delivered: "delivered"
} as const satisfies Partial<Record<OrderStatus, OrderFulfillmentStage>>;

const fulfillmentOrder = ["confirmed", "packed", "shipped", "out_for_delivery", "delivered"] as const;
type FulfillmentStatus = typeof fulfillmentOrder[number];

export const purchaseEvidenceSelect = {
  status: true,
  fulfillmentStage: true,
  razorpayOrderId: true,
  total: true,
  payment: { select: {
    status: true, razorpayOrderId: true, razorpayPaymentId: true, razorpaySignature: true, amount: true, currency: true
  } }
} as const;

type PurchaseEvidence = {
  status: OrderStatus;
  fulfillmentStage: OrderFulfillmentStage;
  razorpayOrderId: string | null;
  total: number;
  payment: {
    status: PaymentStatus;
    razorpayOrderId: string;
    razorpayPaymentId: string | null;
    razorpaySignature: string | null;
    amount: number;
    currency: string;
  } | null;
};

function hasRecordedPayment(order: PurchaseEvidence): boolean {
  const { payment } = order;
  return Boolean(payment && order.razorpayOrderId && payment.razorpayOrderId === order.razorpayOrderId &&
    payment.razorpayPaymentId?.trim() && payment.razorpaySignature?.trim() &&
    payment.currency === "INR" && payment.amount > 0 && payment.amount === order.total * 100);
}

export function hasVerifiedDelivery(order: PurchaseEvidence): boolean {
  return order.status === "delivered" && order.fulfillmentStage === "delivered" &&
    (order.payment?.status === "paid" || order.payment?.status === "refunded") && hasRecordedPayment(order);
}

export function fulfillmentStageForStatus(status: OrderStatus): OrderFulfillmentStage {
  return fulfillmentByStatus[status as FulfillmentStatus] ?? "order_placed";
}

export function allowedAdminOrderStatuses(order: PurchaseEvidence): OrderStatus[] {
  if (order.status === "delivered" || order.status === "cancelled") return [];
  const stageMatches = order.fulfillmentStage === fulfillmentStageForStatus(order.status);
  const allowed: OrderStatus[] = stageMatches ? ["cancelled"] : [];

  // A provider confirmation, not an admin action, enters the successful lifecycle.
  const current = fulfillmentOrder.indexOf(order.status as FulfillmentStatus);
  if (current < 0 || order.payment?.status !== "paid" || !hasRecordedPayment(order) ||
    !stageMatches) return allowed;
  return [...fulfillmentOrder.slice(current + 1), ...allowed];
}
