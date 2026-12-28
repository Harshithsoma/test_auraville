const paymentMethodLabels = {
  upi: "UPI",
  card: "Credit/Debit Card",
  netbanking: "Net Banking",
  wallet: "Wallet",
  emi: "EMI",
  paylater: "Pay Later"
} as const;

export function getPaymentMethodDisplay(method: unknown, status?: string | null) {
  const normalized = typeof method === "string" ? method.trim().toLowerCase() : "";
  const hasAttempt = status === "paid" || status === "refunded" || status === "failed";
  const label = hasAttempt && Object.hasOwn(paymentMethodLabels, normalized)
    ? paymentMethodLabels[normalized as keyof typeof paymentMethodLabels]
    : undefined;

  return {
    heading: label && status === "failed" ? "Attempted payment method" : "Payment method",
    label: label ?? "Online payment"
  };
}
