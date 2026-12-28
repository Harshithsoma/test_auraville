export type OrderFulfillmentStage =
  | "order_placed"
  | "processing"
  | "shipped"
  | "out_for_delivery"
  | "delivered";

export type OrderPaymentStatus = "created" | "paid" | "failed" | "refunded";

export const ORDER_FULFILLMENT_STAGES: Array<{
  key: OrderFulfillmentStage;
  label: string;
}> = [
  { key: "order_placed", label: "Order Placed" },
  { key: "processing", label: "Processing" },
  { key: "shipped", label: "Shipped" },
  { key: "out_for_delivery", label: "Out for Delivery" },
  { key: "delivered", label: "Delivered" }
];

export type OrderDisplayState = {
  stage: OrderFulfillmentStage;
  label: string;
  isFailed: boolean;
  isStopped: boolean;
};

type OrderDisplayInput = {
  orderStatus: string;
  paymentStatus?: OrderPaymentStatus | null;
  fulfillmentStage?: OrderFulfillmentStage | null;
  pendingExpired?: boolean;
};

const fulfillmentStageByOrderStatus: Partial<Record<string, OrderFulfillmentStage>> = {
  confirmed: "order_placed",
  packed: "processing",
  shipped: "shipped",
  out_for_delivery: "out_for_delivery",
  delivered: "delivered"
};

function stoppedState(label: string, isFailed = false): OrderDisplayState {
  return {
    stage: "order_placed",
    label,
    isFailed,
    isStopped: true
  };
}

export function deriveOrderDisplayState({
  orderStatus,
  paymentStatus,
  fulfillmentStage,
  pendingExpired = false
}: OrderDisplayInput): OrderDisplayState {
  if (paymentStatus === "refunded") return stoppedState("Refunded");
  if (orderStatus === "cancelled") return stoppedState("Cancelled");

  if (paymentStatus === "failed" || orderStatus === "payment_failed" || pendingExpired) {
    return stoppedState("Payment Failed", true);
  }

  if (paymentStatus === "created" || orderStatus === "pending") {
    return stoppedState("Payment Pending");
  }

  if (paymentStatus !== "paid") return stoppedState("Payment not recorded");

  const stage = fulfillmentStageByOrderStatus[orderStatus] ?? fulfillmentStage ?? "order_placed";
  const label = ORDER_FULFILLMENT_STAGES.find((item) => item.key === stage)?.label ?? "Order Placed";

  return {
    stage,
    label,
    isFailed: false,
    isStopped: false
  };
}

export function getPaymentStatusLabel(
  paymentStatus: OrderPaymentStatus | null | undefined,
  orderStatus: string
): string {
  if (paymentStatus === "paid") return "Paid";
  if (paymentStatus === "failed") return "Payment Failed";
  if (paymentStatus === "refunded") return "Refunded";
  if (paymentStatus === "created") return "Payment Pending";
  if (orderStatus === "payment_failed") return "Payment Failed";
  if (orderStatus === "pending") return "Payment Pending";
  if (orderStatus === "cancelled") return "Cancelled";
  return "Payment not recorded";
}
