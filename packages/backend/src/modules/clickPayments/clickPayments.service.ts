import crypto from "crypto";
import { prisma } from "../../db/prisma";
import { AppError } from "../../middleware/errorHandler";
import { notifyClickOrderCreationFailed } from "../../utils/notifications";
import * as ordersService from "../orders/orders.service";
import type { CreateStorefrontOrderInput } from "../orders/orders.schema";

interface ClickCredentials {
  clickMerchantId: string | null;
  clickServiceId: string | null;
  clickSecretKey: string | null;
}

export function isClickConfigured(tenant: ClickCredentials): boolean {
  return Boolean(tenant.clickMerchantId && tenant.clickServiceId && tenant.clickSecretKey);
}

export async function createClickCheckout(tenantId: string, input: CreateStorefrontOrderInput, returnUrlBase: string) {
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
  if (!isClickConfigured(tenant)) {
    throw new AppError(400, "CLICK_NOT_CONFIGURED", "Click payment is not configured for this shop");
  }

  const { agentRef, ...orderInput } = input;
  const amount = await ordersService.previewOrderAmount(tenantId, orderInput);

  if (tenant.minOrderAmount > 0 && amount < tenant.minOrderAmount) {
    throw new AppError(400, "MIN_ORDER_AMOUNT", `Minimum order amount is ${tenant.minOrderAmount}`);
  }

  const payment = await prisma.clickPayment.create({
    data: { tenantId, orderInput: orderInput as object, agentRef, amount },
  });

  const returnUrl = `${returnUrlBase.replace(/\/$/, "")}/${payment.id}`;
  const checkoutUrl =
    `https://my.click.uz/services/pay` +
    `?service_id=${tenant.clickServiceId}` +
    `&merchant_id=${tenant.clickMerchantId}` +
    `&amount=${amount}` +
    `&transaction_param=${payment.id}` +
    `&return_url=${encodeURIComponent(returnUrl)}`;

  return { checkoutUrl, paymentId: payment.id, amount };
}

export async function getClickPayment(tenantId: string, paymentId: string) {
  const payment = await prisma.clickPayment.findFirst({ where: { id: paymentId, tenantId } });
  if (!payment) {
    throw new AppError(404, "NOT_FOUND", "Payment not found");
  }
  return payment;
}

// --- Webhook: Click's servers call this directly (not scoped to a shop's
// subdomain), so the tenant is looked up from the ClickPayment row itself. ---

interface ClickWebhookBody {
  click_trans_id: string;
  service_id: string;
  merchant_trans_id: string;
  amount: string;
  action: string;
  sign_time: string;
  sign_string: string;
  error: string;
  merchant_prepare_id?: string;
}

function verifySign(body: ClickWebhookBody, secretKey: string, action: number): boolean {
  const signBase =
    action === 0
      ? `${body.click_trans_id}${body.service_id}${secretKey}${body.merchant_trans_id}${body.amount}${body.action}${body.sign_time}`
      : `${body.click_trans_id}${body.service_id}${secretKey}${body.merchant_trans_id}${body.merchant_prepare_id ?? ""}${body.amount}${body.action}${body.sign_time}`;
  return crypto.createHash("md5").update(signBase).digest("hex") === body.sign_string;
}

export async function handleClickWebhook(body: ClickWebhookBody) {
  const clickTransId = body.click_trans_id;
  const paymentId = body.merchant_trans_id;
  const action = Number(body.action);

  const payment = paymentId
    ? await prisma.clickPayment.findUnique({ where: { id: paymentId }, include: { tenant: true } })
    : null;
  if (!payment || !payment.tenant.clickSecretKey) {
    return { click_trans_id: clickTransId, merchant_trans_id: paymentId, error: -5, error_note: "Payment not found" };
  }

  if (action !== 0 && action !== 1) {
    return { click_trans_id: clickTransId, merchant_trans_id: paymentId, error: -3, error_note: "Action not found" };
  }

  if (!verifySign(body, payment.tenant.clickSecretKey, action)) {
    return { click_trans_id: clickTransId, merchant_trans_id: paymentId, error: -1, error_note: "SIGN CHECK FAILED!" };
  }

  if (Number(body.amount) < payment.amount) {
    return { click_trans_id: clickTransId, merchant_trans_id: paymentId, error: -2, error_note: "Incorrect amount" };
  }

  if (action === 0) {
    if (payment.status !== "PENDING") {
      return {
        click_trans_id: clickTransId,
        merchant_trans_id: paymentId,
        merchant_prepare_id: -1,
        error: -4,
        error_note: payment.status === "PAID" ? "Already paid" : "Payment already finalized",
      };
    }
    return { click_trans_id: clickTransId, merchant_trans_id: paymentId, merchant_prepare_id: payment.id, error: 0, error_note: "Success" };
  }

  // action === 1 (Complete)
  if (Number(body.error) < 0) {
    if (payment.status === "PENDING") {
      await prisma.clickPayment.update({ where: { id: payment.id }, data: { status: "FAILED", errorMessage: "Cancelled by Click" } });
    }
    return { click_trans_id: clickTransId, merchant_trans_id: paymentId, merchant_confirm_id: 0, error: 0, error_note: "Success" };
  }

  if (payment.status === "PAID") {
    // Idempotent - Click may retry Complete.
    return { click_trans_id: clickTransId, merchant_trans_id: paymentId, merchant_confirm_id: 1, error: 0, error_note: "Success" };
  }

  try {
    const orderInput = payment.orderInput as unknown as CreateStorefrontOrderInput;
    const order = await ordersService.createOrder(payment.tenantId, null, orderInput, {
      agentRef: payment.agentRef ?? undefined,
    });
    await prisma.clickPayment.update({
      where: { id: payment.id },
      data: { status: "PAID", paidAt: new Date(), clickTransId, orderId: order.id },
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    await prisma.clickPayment.update({
      where: { id: payment.id },
      data: { status: "FAILED", clickTransId, errorMessage: reason },
    });
    // The charge already succeeded on Click's side - there's no "reject this
    // payment" response for Complete, so staff must follow up manually.
    await notifyClickOrderCreationFailed(payment.tenant.telegramChatId, payment.id, payment.amount, reason).catch(() => {});
  }

  return { click_trans_id: clickTransId, merchant_trans_id: paymentId, merchant_confirm_id: 1, error: 0, error_note: "Success" };
}
