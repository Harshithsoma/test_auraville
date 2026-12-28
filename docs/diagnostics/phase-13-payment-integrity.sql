-- Run only on explicitly authorized read-only replica or isolated data.
-- Aggregate triage counts. A flagged record is not proof of financial loss.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '10s';

WITH payment_evidence AS (
  SELECT o.id, o.status, o."fulfillmentStage", o."razorpayOrderId", o."couponCode",
         o."couponDiscount", p.status AS payment_status, p."razorpayPaymentId",
         COALESCE(p."razorpayOrderId" = o."razorpayOrderId"
           AND nullif(btrim(p."razorpayPaymentId"), '') IS NOT NULL
           AND nullif(btrim(p."razorpaySignature"), '') IS NOT NULL
           AND p.amount::bigint = o.total::bigint * 100 AND p.amount > 0
           AND p.currency = 'INR', FALSE) AS matched
  FROM "Order" o LEFT JOIN "Payment" p ON p."orderId" = o.id
),
captures AS (
  SELECT DISTINCT payload #>> '{payload,payment,entity,order_id}' AS provider_order,
                  payload #>> '{payload,payment,entity,id}' AS provider_payment
  FROM "PaymentWebhookEvent"
  WHERE "eventType" IN ('payment.captured', 'order.paid') AND "processedAt" IS NOT NULL
    AND payload #>> '{payload,payment,entity,status}' = 'captured'
    AND payload #>> '{payload,payment,entity,order_id}' IS NOT NULL
    AND payload #>> '{payload,payment,entity,id}' IS NOT NULL
)
SELECT 'active fulfillment without recorded paid evidence' AS diagnostic, count(*) AS candidates
FROM payment_evidence WHERE status IN ('confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered')
  AND NOT (COALESCE(payment_status = 'paid', FALSE) AND matched)
  AND NOT (status = 'delivered' AND "fulfillmentStage" = 'delivered' AND COALESCE(payment_status = 'refunded', FALSE) AND matched)
UNION ALL
SELECT 'refund with open or inconsistent fulfillment', count(*) FROM payment_evidence
WHERE payment_status = 'refunded' AND NOT (status = 'cancelled' OR (status = 'delivered' AND "fulfillmentStage" = 'delivered' AND matched))
UNION ALL
SELECT 'possible historical failure overwrite', count(*) FROM payment_evidence e
WHERE (e.payment_status = 'failed' OR e.status = 'payment_failed')
  AND EXISTS (SELECT 1 FROM captures c WHERE c.provider_order = e."razorpayOrderId")
UNION ALL
SELECT 'verified rating without complete linked order evidence', count(*)
FROM "Review" r LEFT JOIN payment_evidence e ON e.id = r."orderId"
LEFT JOIN "OrderItem" i ON i.id = r."orderItemId"
LEFT JOIN "Order" o ON o.id = r."orderId"
WHERE r."verifiedRatingKey" IS NOT NULL AND NOT COALESCE(
  e.status = 'delivered' AND e."fulfillmentStage" = 'delivered' AND e.payment_status IN ('paid', 'refunded')
  AND e.matched AND i."orderId" = e.id AND i."productId" = r."productId" AND o."userId" = r."userId", FALSE)
UNION ALL
SELECT 'multiple distinct signed capture IDs for provider order', count(*) FROM (
  SELECT provider_order FROM captures GROUP BY provider_order HAVING count(*) > 1
) conflicts
UNION ALL
SELECT 'paid or refunded order missing expected coupon usage', count(*) FROM payment_evidence e
WHERE e.payment_status IN ('paid', 'refunded') AND e.matched
  AND e."couponCode" IS NOT NULL AND e."couponDiscount" > 0
  AND NOT EXISTS (SELECT 1 FROM "CouponUsage" u WHERE u."orderId" = e.id)
UNION ALL
SELECT 'coupon usage while currently unpaid or missing payment', count(*) FROM "CouponUsage" u
JOIN payment_evidence e ON e.id = u."orderId"
WHERE e.payment_status IS NULL OR e.payment_status NOT IN ('paid', 'refunded');

ROLLBACK;
