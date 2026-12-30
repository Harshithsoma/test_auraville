import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

export const requestCorrelation: RequestHandler = (_req, res, next) => {
  const requestId = randomUUID();
  res.locals.requestId = requestId;
  res.set("X-Request-Id", requestId);
  next();
};

type OperationalEvent =
  | "request_failed"
  | "checkout_provider_failed"
  | "review_delivery_failed"
  | "otp_delivery_failed"
  | "webhook_recovery_unavailable";

export function logFailure(event: OperationalEvent, context: { status?: number; requestId?: string } = {}): void {
  // Only server-generated correlation IDs and numeric status belong in this log.
  const status = Number.isInteger(context.status) && context.status! >= 400 && context.status! <= 599 ? context.status : undefined;
  const requestId = context.requestId && /^[0-9a-f-]{36}$/.test(context.requestId) ? context.requestId : undefined;
  console.error(event, { status, requestId });
}
