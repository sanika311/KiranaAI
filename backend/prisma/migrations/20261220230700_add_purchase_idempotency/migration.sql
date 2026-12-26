-- Add idempotency metadata without changing existing purchase records.
ALTER TABLE "Purchase"
ADD COLUMN "idempotencyKey" UUID,
ADD COLUMN "requestHash" VARCHAR(64);

CREATE UNIQUE INDEX "Purchase_idempotencyKey_key"
ON "Purchase"("idempotencyKey");
