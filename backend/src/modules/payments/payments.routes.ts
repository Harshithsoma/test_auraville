import { Router } from "express";
import { paymentRateLimiter, paymentWebhookRateLimiter } from "../../middleware/rate-limit.middleware";
import { attachOptionalAuth } from "../../middleware/auth.middleware";
import { validateRequest } from "../../middleware/validate.middleware";
import { razorpayWebhookController, verifyPaymentController } from "./payments.controller";
import { paymentVerifySchema } from "./payments.validation";

export const paymentsRouter = Router();

paymentsRouter.post(
  "/payments/verify",
  paymentRateLimiter,
  attachOptionalAuth,
  validateRequest(paymentVerifySchema),
  verifyPaymentController
);

paymentsRouter.post("/payments/webhook/razorpay", paymentWebhookRateLimiter, razorpayWebhookController);
