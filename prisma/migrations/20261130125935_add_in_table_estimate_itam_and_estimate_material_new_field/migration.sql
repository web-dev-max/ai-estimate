-- AlterTable
ALTER TABLE "estimate_items" ADD COLUMN     "coefficient" DECIMAL(6,3) NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "estimate_materials" ADD COLUMN     "coefficient" DECIMAL(6,3) NOT NULL DEFAULT 1;
