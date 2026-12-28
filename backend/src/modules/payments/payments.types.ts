export type PaymentVerifyRequest = {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  guestCheckoutToken?: string;
};

export type PaymentVerifyResponse = {
  data: {
    orderId: string;
    status: "confirmed" | "packed" | "shipped" | "out_for_delivery" | "delivered";
    paymentStatus: "paid";
    cartReconciled: boolean;
  };
};

export type RazorpayWebhookResponse = {
  data: {
    received: true;
    event: string;
    idempotent: boolean;
  };
};
