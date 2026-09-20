-- Keep written-review moderation independent from the verified star rating.
CREATE TYPE "ReviewTextStatus" AS ENUM ('NONE', 'PENDING', 'APPROVED', 'REJECTED');

ALTER TABLE "Review"
ADD COLUMN "verifiedRatingKey" TEXT,
ADD COLUMN "textStatus" "ReviewTextStatus" NOT NULL DEFAULT 'NONE';

-- Preserve all legacy rows. The newest verified row becomes the one current
-- rating for each user/product; older duplicates remain as historical records.
WITH ranked_verified AS (
  SELECT
    "id",
    "userId",
    "productId",
    ROW_NUMBER() OVER (
      PARTITION BY "userId", "productId"
      ORDER BY "updatedAt" DESC, "createdAt" DESC, "id" DESC
    ) AS row_number
  FROM "Review"
  WHERE "isVerifiedPurchase" = true
    AND "userId" IS NOT NULL
    AND "productId" IS NOT NULL
)
UPDATE "Review" AS review
SET "verifiedRatingKey" = ranked."userId" || ':' || ranked."productId"
FROM ranked_verified AS ranked
WHERE review."id" = ranked."id"
  AND ranked.row_number = 1;

UPDATE "Review"
SET "textStatus" = CASE
  WHEN "isVerifiedPurchase" = false AND "isApproved" = true THEN 'APPROVED'::"ReviewTextStatus"
  WHEN "isVerifiedPurchase" = false THEN 'PENDING'::"ReviewTextStatus"
  WHEN "subject" = 'Verified purchase rating'
    AND "body" LIKE 'Rated % from delivered order.' THEN 'NONE'::"ReviewTextStatus"
  WHEN "isApproved" = true THEN 'APPROVED'::"ReviewTextStatus"
  ELSE 'PENDING'::"ReviewTextStatus"
END;

DROP INDEX "Review_orderItemId_key";

CREATE UNIQUE INDEX "Review_verifiedRatingKey_key" ON "Review"("verifiedRatingKey");
CREATE INDEX "Review_textStatus_idx" ON "Review"("textStatus");

-- Product rating fields remain a denormalized storefront cache, now rebuilt
-- exclusively from canonical verified-purchase ratings.
UPDATE "Product"
SET "rating" = 0,
    "reviewCount" = 0;

UPDATE "Product" AS product
SET "rating" = aggregate.average_rating,
    "reviewCount" = aggregate.rating_count
FROM (
  SELECT
    "productId",
    AVG("rating") AS average_rating,
    COUNT(*)::INTEGER AS rating_count
  FROM "Review"
  WHERE "verifiedRatingKey" IS NOT NULL
    AND "productId" IS NOT NULL
  GROUP BY "productId"
) AS aggregate
WHERE product."id" = aggregate."productId";
