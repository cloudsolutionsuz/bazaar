-- CreateEnum
CREATE TYPE "ClickPaymentStatus" AS ENUM ('PENDING', 'PAID', 'FAILED');

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "clickMerchantId" TEXT,
ADD COLUMN     "clickSecretKey" TEXT,
ADD COLUMN     "clickServiceId" TEXT;

-- CreateTable
CREATE TABLE "click_payments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "orderInput" JSONB NOT NULL,
    "agentRef" TEXT,
    "amount" INTEGER NOT NULL,
    "status" "ClickPaymentStatus" NOT NULL DEFAULT 'PENDING',
    "clickTransId" TEXT,
    "orderId" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),

    CONSTRAINT "click_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "click_payments_orderId_key" ON "click_payments"("orderId");

-- AddForeignKey
ALTER TABLE "click_payments" ADD CONSTRAINT "click_payments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "click_payments" ADD CONSTRAINT "click_payments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
