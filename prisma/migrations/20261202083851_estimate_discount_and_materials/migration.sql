-- AlterTable
ALTER TABLE "estimates" ADD COLUMN     "discount_kind" VARCHAR(16),
ADD COLUMN     "discount_value" DECIMAL(14,2);
