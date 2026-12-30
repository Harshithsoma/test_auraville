import rateLimit, { MemoryStore } from "express-rate-limit";
import type { Request } from "express";

const defaultMessage = {
  error: {
    code: "RATE_LIMITED",
    message: "Too many requests, please try again later"
  }
};

// Preserve known budgets under high key cardinality without evicting active clients.
export class BoundedRateStore extends MemoryStore {
  private readonly overflowKey = "auraville:capacity";
  constructor(private readonly maxKeys = 10_000) { super(); }

  override increment(key: string) {
    const size = this.current.size + this.previous.size;
    if (size >= this.maxKeys && !this.current.has(key) && !this.previous.has(key)) {
      return super.increment(this.overflowKey);
    }
    return super.increment(key);
  }
}

function perAction(windowMs: number, max: number, account = false) {
  return rateLimit({
    windowMs, max, standardHeaders: true, legacyHeaders: false, message: defaultMessage,
    store: new BoundedRateStore(),
    ...(account ? { keyGenerator: (request: Request) => request.authUser?.id ?? request.ip ?? "local" } : {})
  });
}

export const cartPriceRateLimiter = perAction(60_000, 80);
export const passwordChangeRateLimiter = perAction(15 * 60_000, 5, true);
export const reviewWriteRateLimiter = perAction(10 * 60_000, 20);
export const catalogListRateLimiter = perAction(60_000, 120);

function isWebhookPath(request: Request): boolean {
  return request.path === "/payments/webhook/razorpay";
}

export const globalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  store: new BoundedRateStore(),
  message: defaultMessage,
  skip: isWebhookPath
});

export const authRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage,
  // Mounted at /auth: session traffic has separate refresh/logout and global limits.
  skip: (request) => ["/me", "/csrf", "/refresh", "/logout"].includes(request.path)
});

export const otpSendRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const otpVerifyRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const signupOtpSendRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const signupOtpVerifyRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const loginOtpSendRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 15 * 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const loginOtpVerifyRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 15 * 60 * 1000,
  max: 24,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const passwordLoginRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const adminRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const refreshRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const logoutRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const couponRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 10 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const checkoutRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 10 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const paymentRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 10 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const paymentWebhookRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 10 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});

export const catalogSearchRateLimiter = rateLimit({
  store: new BoundedRateStore(),
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: defaultMessage
});
