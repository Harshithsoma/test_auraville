import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { Prisma } from "@prisma/client";
import { env } from "../../config/env";
import { prisma } from "../../prisma/prisma.service";
import { retrySerializable } from "../../prisma/retry-serializable";
import { HttpError } from "../../utils/http-error";
import { projectWebhook, record, type RazorpayWebhookPayload } from "./webhook-evidence";

const batchSize = 20;
const maxAttempts = 5;
const metadataKey = "auravilleRecoveryV1";
const digestPattern = /^[0-9a-f]{64}$/;
const retryCodes = new Set(["ORDER_NOT_FOUND", "PAYMENT_NOT_FOUND", "PAYMENT_CAPTURE_PENDING"]);
const transactionOptions = { isolationLevel: "Serializable" } as const;

type Metadata = {
  signature: string;
  digest: string;
  state: "pending" | "retry" | "manual" | "exhausted" | "completed";
  attempts: number;
  nextAttemptAt?: string;
  code?: string;
};

export type WebhookDelivery = {
  rawBody: Buffer;
  signatureHeader?: string;
  eventIdHeader?: string;
};

export type VerifiedWebhook = { event: RazorpayWebhookPayload; signature: string };

type SignedDelivery = VerifiedWebhook & { id: string; digest: string; legacyPayload: unknown };
type Ledger = { id: string; eventType: string; payload: Prisma.JsonValue; processedAt: Date | null };
type Apply = (tx: Prisma.TransactionClient, delivery: VerifiedWebhook) =>
  Promise<{ stockChanged?: boolean; manualCode?: string }>;

type Result = {
  outcome: "completed" | "manual" | "exhausted" | "deferred" | "legacy";
  idempotent: boolean;
  stockChanged?: boolean;
  error?: HttpError;
};

function readMetadata(payload: unknown): Metadata | undefined {
  const value = record(record(payload)[metadataKey]);
  const { signature, digest, attempts, state } = value;
  if (typeof signature !== "string" || !digestPattern.test(signature) ||
      typeof digest !== "string" || !digestPattern.test(digest) ||
      typeof attempts !== "number" || !Number.isInteger(attempts) || attempts < 0 ||
      !["pending", "retry", "manual", "exhausted", "completed"].includes(String(state))) return;
  return value as Metadata;
}

function ledgerPayload(event: RazorpayWebhookPayload, meta: Metadata): Prisma.InputJsonObject {
  return { ...event, [metadataKey]: meta };
}

function verifyDelivery({ rawBody, signatureHeader, eventIdHeader }: WebhookDelivery): SignedDelivery {
  const expected = createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest();
  if (!signatureHeader || signatureHeader.length !== 64 || !digestPattern.test(signatureHeader) ||
      !timingSafeEqual(expected, Buffer.from(signatureHeader, "hex"))) {
    throw new HttpError(400, "Invalid webhook signature", undefined, "INVALID_WEBHOOK_SIGNATURE");
  }

  let legacyPayload: unknown;
  try {
    legacyPayload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    throw new HttpError(400, "Invalid webhook payload", undefined, "INVALID_WEBHOOK_PAYLOAD");
  }
  const event = projectWebhook(legacyPayload);
  const digest = createHash("sha256").update(rawBody).digest("hex");
  const attemptId = event.payload.payment.entity.id;
  const fallbackId = attemptId
    ? `fallback:${event.event}:${attemptId}:${event.created_at ?? 0}`
    : `fallback:${event.event}:${digest}`;
  const headerId = eventIdHeader?.trim();
  if (headerId && headerId.length > 256) {
    throw new HttpError(400, "Invalid webhook event ID", undefined, "INVALID_WEBHOOK_PAYLOAD");
  }
  return { event, digest, signature: signatureHeader, id: headerId || fallbackId, legacyPayload };
}

export async function ingestWebhook(delivery: WebhookDelivery): Promise<SignedDelivery> {
  const signed = verifyDelivery(delivery);
  await prisma.paymentWebhookEvent.createMany({
    skipDuplicates: true,
    data: { razorpayEventId: signed.id, eventType: signed.event.event, payload: ledgerPayload(signed.event, freshMetadata(signed)) }
  });
  return signed;
}

function freshMetadata({ signature, digest }: SignedDelivery): Metadata {
  return { signature, digest, attempts: 0, state: "pending" };
}

async function lockEvent(tx: Prisma.TransactionClient, id: string) {
  const [row] = await tx.$queryRaw<Ledger[]>`
    SELECT id, "eventType", payload, "processedAt" FROM "PaymentWebhookEvent"
    WHERE "razorpayEventId" = ${id} FOR UPDATE
  `.catch(error => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2010" &&
        (error.meta?.code === "40001" || error.meta?.code === "40P01")) {
      throw new Prisma.PrismaClientKnownRequestError("Webhook lock transaction must retry", {
        code: "P2034", clientVersion: error.clientVersion
      });
    }
    throw error;
  });
  if (!row) throw new HttpError(503, "Webhook is not available for processing", undefined, "WEBHOOK_UNAVAILABLE");
  return row;
}

function verifySameEvent(row: Ledger, meta: Metadata | undefined, incoming?: SignedDelivery) {
  if (!incoming) return;
  if (incoming.event.event !== row.eventType ||
      (meta ? meta.digest !== incoming.digest : !isDeepStrictEqual(row.payload, incoming.legacyPayload))) {
    throw new HttpError(409, "Webhook event ID does not match the recorded event", undefined, "WEBHOOK_EVENT_CONFLICT");
  }
}

function deferred() {
  return new HttpError(503, "Webhook reconciliation is pending", undefined, "WEBHOOK_RETRY_PENDING");
}

function existingResult(row: Ledger, meta: Metadata | undefined): Result | undefined {
  if (row.processedAt) return { outcome: "completed", idempotent: true };
  if (meta?.state === "manual" || meta?.state === "exhausted") return { outcome: meta.state, idempotent: true };
  if (meta?.state === "retry" && meta.nextAttemptAt && meta.nextAttemptAt > new Date().toISOString()) {
    return { outcome: "deferred", idempotent: true, error: deferred() };
  }
}

// A signed redelivery upgrades an exact legacy match, so a crash during replay remains recoverable.
async function upgradeLegacy(id: string, incoming: SignedDelivery) {
  await retrySerializable(() => prisma.$transaction(async tx => {
    const row = await lockEvent(tx, id);
    const meta = readMetadata(row.payload);
    verifySameEvent(row, meta, incoming);
    if (!row.processedAt && !meta) {
      await tx.paymentWebhookEvent.update({ where: { id: row.id }, data: {
        payload: ledgerPayload(incoming.event, freshMetadata(incoming))
      } });
    }
  }, transactionOptions));
}

class WebhookApplicationFailure extends Error {
  constructor(readonly original: unknown) { super("Webhook transaction failed"); }
}

async function processEvent(id: string, apply: Apply, incoming?: SignedDelivery): Promise<Result> {
  let applying = false;
  try {
    return await retrySerializable(() => {
      applying = false;
      return prisma.$transaction(async tx => {
        const row = await lockEvent(tx, id);
        const meta = readMetadata(row.payload);
        verifySameEvent(row, meta, incoming);
        const existing = existingResult(row, meta);
        if (existing) return existing;
        if (!meta) return { outcome: "legacy", idempotent: false };

        applying = true;
        const event = projectWebhook(row.payload);
        const result = await apply(tx, { event, signature: meta.signature });
        if (result.manualCode) {
          await tx.paymentWebhookEvent.update({ where: { id: row.id }, data: {
            payload: ledgerPayload(event, { ...meta, state: "manual", code: result.manualCode, nextAttemptAt: undefined })
          } });
          return { outcome: "manual", idempotent: false };
        }
        await tx.paymentWebhookEvent.update({ where: { id: row.id }, data: {
          payload: ledgerPayload(event, { ...meta, state: "completed", code: undefined, nextAttemptAt: undefined }),
          processedAt: new Date()
        } });
        return { outcome: "completed", idempotent: false, stockChanged: result.stockChanged };
      }, transactionOptions);
    });
  } catch (error) {
    if (applying) throw new WebhookApplicationFailure(error);
    throw error;
  }
}

async function recordFailure(id: string, reason: unknown): Promise<Result> {
  return retrySerializable(() => prisma.$transaction(async tx => {
    const row = await lockEvent(tx, id);
    const meta = readMetadata(row.payload);
    const existing = existingResult(row, meta);
    if (existing) return existing;
    if (!meta) return { outcome: "legacy", idempotent: false, error: deferred() };

    const known = reason instanceof HttpError;
    const code = known ? reason.errorCode : "WEBHOOK_PROCESSING_UNAVAILABLE";
    const retryable = !known || reason.statusCode >= 500 || reason.statusCode === 429 || retryCodes.has(code);
    const attempts = meta.attempts + 1;
    const state = !retryable ? "manual" : attempts >= maxAttempts ? "exhausted" : "retry";
    const status = known ? reason.statusCode : 503;
    await tx.paymentWebhookEvent.update({ where: { id: row.id }, data: {
      payload: ledgerPayload(projectWebhook(row.payload), {
        ...meta, state, code, attempts,
        nextAttemptAt: state === "retry" ? new Date(Date.now() + 15_000 * 2 ** (attempts - 1)).toISOString() : undefined
      })
    } });
    return {
      outcome: state === "retry" ? "deferred" : state,
      idempotent: false,
      error: new HttpError(status, "Webhook requires reconciliation", undefined, code)
    };
  }, transactionOptions));
}

export async function processWebhook(id: string, apply: Apply, incoming?: SignedDelivery): Promise<Result> {
  try {
    let result = await processEvent(id, apply, incoming);
    if (result.outcome === "legacy" && incoming) {
      await upgradeLegacy(id, incoming);
      result = await processEvent(id, apply, incoming);
    }
    return result;
  } catch (error) {
    if (!(error instanceof WebhookApplicationFailure)) throw error;
    const result = await recordFailure(id, error.original);
    // A lost commit response can leave a committed stock change with no local invalidation.
    return result.outcome === "completed" ? { ...result, stockChanged: true } : result;
  }
}

export async function recoverWebhooks(apply: Apply, onStockChange: () => void) {
  const due = await prisma.$queryRaw<{ eventId: string }[]>`
    SELECT "razorpayEventId" AS "eventId" FROM "PaymentWebhookEvent"
    WHERE "processedAt" IS NULL AND (
      payload #>> '{auravilleRecoveryV1,state}' = 'pending'
      OR (payload #>> '{auravilleRecoveryV1,state}' = 'retry'
        AND payload #>> '{auravilleRecoveryV1,nextAttemptAt}' <= ${new Date().toISOString()})
    ) ORDER BY "createdAt", id LIMIT ${batchSize}
  `;
  const results = { selected: due.length, completed: 0, manual: 0, exhausted: 0, deferred: 0, legacy: 0, unavailable: 0 };
  for (const { eventId } of due) {
    try {
      const result = await processWebhook(eventId, apply);
      results[result.outcome]++;
      if (result.stockChanged) onStockChange();
    } catch {
      results.unavailable++;
      break;
    }
  }
  return results;
}

export function getWebhookRecoverySummary() {
  return prisma.$queryRaw<{ state: string; reason: string | null; count: number; oldest: Date }[]>`
    SELECT
      CASE WHEN "processedAt" IS NOT NULL THEN 'completed'
           ELSE COALESCE(payload #>> '{auravilleRecoveryV1,state}', 'legacy') END AS state,
      payload #>> '{auravilleRecoveryV1,code}' AS reason,
      count(*)::integer AS count, min("createdAt") AS oldest
    FROM "PaymentWebhookEvent" GROUP BY 1, 2 ORDER BY 1, 2
  `;
}
