-- DropForeignKey
ALTER TABLE "magic_box_items" DROP CONSTRAINT "magic_box_items_magicBoxId_fkey";

-- DropForeignKey
ALTER TABLE "magic_box_items" DROP CONSTRAINT "magic_box_items_variantId_fkey";

-- DropForeignKey
ALTER TABLE "magic_boxes" DROP CONSTRAINT "magic_boxes_tenantId_fkey";

-- DropIndex
DROP INDEX "magic_boxes_giftVariantId_idx";

-- AlterTable
ALTER TABLE "magic_boxes" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "themeColorSecondary" TEXT;

-- AddForeignKey
ALTER TABLE "magic_boxes" ADD CONSTRAINT "magic_boxes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "magic_box_items" ADD CONSTRAINT "magic_box_items_magicBoxId_fkey" FOREIGN KEY ("magicBoxId") REFERENCES "magic_boxes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "magic_box_items" ADD CONSTRAINT "magic_box_items_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
