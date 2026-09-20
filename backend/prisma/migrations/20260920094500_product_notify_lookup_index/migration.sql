-- Match the existing Prisma lookup index without changing notification records.
CREATE INDEX "ProductNotifyRequest_productId_userId_isActive_idx"
ON "ProductNotifyRequest"("productId", "userId", "isActive");
