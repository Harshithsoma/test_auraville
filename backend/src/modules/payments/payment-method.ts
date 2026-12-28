const methods = ["upi", "card", "netbanking", "wallet", "emi", "paylater"] as const;
export type PaymentMethod = (typeof methods)[number];

export function normalizePaymentMethod(value: unknown): PaymentMethod | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return methods.find((method) => method === normalized) ?? null;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

type PaymentMetadata = {
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  rawPayload: unknown;
};

export function getCaptureMethod(payload: unknown, orderId: string, paymentId: string): PaymentMethod | null {
  return readEventMethod(payload, orderId, paymentId, "captured");
}

function readEventMethod(
  payload: unknown,
  orderId: string,
  paymentId: string | null,
  state: "captured" | "failed"
): PaymentMethod | null {
  const event = record(payload);
  const type = event?.event;
  if (state === "captured" ? type !== "payment.captured" && type !== "order.paid" : type !== "payment.failed") return null;

  const entity = record(record(record(event?.payload)?.payment)?.entity);
  if (!entity || entity.order_id !== orderId || typeof entity.id !== "string" || !entity.id.trim()) return null;
  if (paymentId !== null && entity.id !== paymentId) return null;
  if (entity.status !== undefined && entity.status !== state) return null;
  return normalizePaymentMethod(entity.method);
}

export function getCapturedMethod(payment: PaymentMetadata): PaymentMethod | null {
  const { razorpayPaymentId, razorpayOrderId, rawPayload } = payment;
  if (!razorpayPaymentId) return null;
  const snapshot = record(record(rawPayload)?.auravilleCapturedMethod);
  const saved = snapshot?.paymentId === razorpayPaymentId ? normalizePaymentMethod(snapshot.method) : null;
  return saved ?? getCaptureMethod(rawPayload, razorpayOrderId, razorpayPaymentId);
}

export function captureMethodMetadata(payload: unknown, paymentId: string, method: PaymentMethod) {
  return { ...record(payload), auravilleCapturedMethod: { paymentId, method } };
}

export function getOrderPaymentMethod(payment: (PaymentMetadata & { status: string }) | null): PaymentMethod | null {
  if (!payment) return null;
  if (payment.status === "paid" || payment.status === "refunded") return getCapturedMethod(payment);
  if (payment.status === "failed" && !payment.razorpayPaymentId) {
    return readEventMethod(payment.rawPayload, payment.razorpayOrderId, null, "failed");
  }
  return null;
}
