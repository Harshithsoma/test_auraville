import jwt from "jsonwebtoken";
import { env } from "../../config/env";

const audience = "auraville:guest-payment-verification";

export function issueGuestCheckoutToken(orderId: string, razorpayOrderId: string): string {
  return jwt.sign({ type: "guest-checkout", razorpayOrderId }, env.JWT_ACCESS_SECRET, {
    algorithm: "HS256", audience, subject: orderId, expiresIn: "24h"
  });
}

export function matchesGuestCheckoutToken(token: string | undefined, orderId: string, razorpayOrderId: string): boolean {
  if (!token) return false;
  try {
    const claims = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"], audience, subject: orderId });
    return typeof claims === "object" && claims.type === "guest-checkout" && claims.razorpayOrderId === razorpayOrderId;
  } catch {
    return false;
  }
}
