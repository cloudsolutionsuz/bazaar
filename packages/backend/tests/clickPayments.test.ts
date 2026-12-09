import crypto from "crypto";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/db/prisma";
import { registerAndLoginSeller, type TestSeller } from "./helpers/registerTenant";
import { deleteTenantCompletely } from "./helpers/cleanupTenant";
import { DEFAULT_ADDRESS, SECOND_PHONE } from "./helpers/orderFixtures";

const describeWithDb = process.env.SKIP_DB_TESTS ? describe.skip : describe;

const SECRET_KEY = "test-click-secret";
const SERVICE_ID = "12345";

function sign(fields: Record<string, string>, action: 0 | 1): string {
  const base =
    action === 0
      ? `${fields.click_trans_id}${fields.service_id}${SECRET_KEY}${fields.merchant_trans_id}${fields.amount}${fields.action}${fields.sign_time}`
      : `${fields.click_trans_id}${fields.service_id}${SECRET_KEY}${fields.merchant_trans_id}${fields.merchant_prepare_id ?? ""}${fields.amount}${fields.action}${fields.sign_time}`;
  return crypto.createHash("md5").update(base).digest("hex");
}

describeWithDb("click payments (integration)", () => {
  const app = createApp();
  let seller: TestSeller;
  let variantId: string;
  let host: string;

  function auth() {
    return { Authorization: `Bearer ${seller.accessToken}` };
  }

  beforeAll(async () => {
    seller = await registerAndLoginSeller(app);
    host = `${seller.subdomain}.localhost`;

    await prisma.tenant.update({
      where: { id: seller.tenantId },
      data: { clickMerchantId: "999", clickServiceId: SERVICE_ID, clickSecretKey: SECRET_KEY },
    });

    const product = await request(app).post("/api/products").set(auth()).send({
      name: "Click Product",
      price: 10000,
      variants: [{ sku: `CLICK-${Date.now()}`, stockQuantity: 10 }],
    });
    variantId = product.body.product.variants[0].id;
  });

  afterAll(async () => {
    await deleteTenantCompletely(seller.tenantId);
    await prisma.$disconnect();
  });

  it("advertises Click as enabled once credentials are configured", async () => {
    const res = await request(app).get("/api/storefront/meta").set("Host", host);
    expect(res.body.clickPaymentEnabled).toBe(true);
  });

  it("creates a pending ClickPayment instead of an order, without touching stock", async () => {
    const before = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });

    const res = await request(app).post("/api/storefront/click/checkout").set("Host", host).send({
      customerName: "Click Buyer",
      customerPhone: "+998901112244",
      ...SECOND_PHONE,
      ...DEFAULT_ADDRESS,
      items: [{ variantId, quantity: 2 }],
    });

    expect(res.status).toBe(201);
    expect(res.body.amount).toBe(20000);
    expect(res.body.checkoutUrl).toContain(`service_id=${SERVICE_ID}`);
    expect(res.body.checkoutUrl).toContain(`transaction_param=${res.body.paymentId}`);

    const payment = await prisma.clickPayment.findUniqueOrThrow({ where: { id: res.body.paymentId } });
    expect(payment.status).toBe("PENDING");
    expect(payment.amount).toBe(20000);

    const after = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });
    expect(after.stockQuantity).toBe(before.stockQuantity);
  });

  it("runs Prepare then Complete and only then creates the real order", async () => {
    const before = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });

    const checkout = await request(app).post("/api/storefront/click/checkout").set("Host", host).send({
      customerName: "Click Buyer 2",
      customerPhone: "+998901112255",
      ...SECOND_PHONE,
      ...DEFAULT_ADDRESS,
      items: [{ variantId, quantity: 1 }],
    });
    const paymentId = checkout.body.paymentId;
    const amount = String(checkout.body.amount);

    const prepareFields = {
      click_trans_id: "1001",
      service_id: SERVICE_ID,
      merchant_trans_id: paymentId,
      amount,
      action: "0",
      sign_time: "2026-12-09 10:00:00",
    };
    const prepare = await request(app)
      .post("/api/click-payments/webhook")
      .type("form")
      .send({ ...prepareFields, sign_string: sign(prepareFields, 0) });

    expect(prepare.body.error).toBe(0);
    expect(prepare.body.merchant_prepare_id).toBe(paymentId);

    const completeFields = {
      click_trans_id: "1001",
      service_id: SERVICE_ID,
      merchant_trans_id: paymentId,
      merchant_prepare_id: paymentId,
      amount,
      action: "1",
      sign_time: "2026-12-09 10:00:05",
      error: "0",
    };
    const complete = await request(app)
      .post("/api/click-payments/webhook")
      .type("form")
      .send({ ...completeFields, sign_string: sign(completeFields, 1) });

    expect(complete.body.error).toBe(0);
    expect(complete.body.merchant_confirm_id).toBe(1);

    const payment = await prisma.clickPayment.findUniqueOrThrow({ where: { id: paymentId } });
    expect(payment.status).toBe("PAID");
    expect(payment.orderId).not.toBeNull();

    const order = await prisma.order.findUniqueOrThrow({ where: { id: payment.orderId! } });
    expect(order.totalAmount).toBe(10000);

    const after = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });
    expect(after.stockQuantity).toBe(before.stockQuantity - 1);

    // Click retries Complete - must stay idempotent, no second order.
    const retry = await request(app)
      .post("/api/click-payments/webhook")
      .type("form")
      .send({ ...completeFields, sign_string: sign(completeFields, 1) });
    expect(retry.body.merchant_confirm_id).toBe(1);
    const paymentAfterRetry = await prisma.clickPayment.findUniqueOrThrow({ where: { id: paymentId } });
    expect(paymentAfterRetry.orderId).toBe(payment.orderId);
  });

  it("rejects a bad signature", async () => {
    const checkout = await request(app).post("/api/storefront/click/checkout").set("Host", host).send({
      customerName: "Click Buyer 3",
      customerPhone: "+998901112266",
      ...SECOND_PHONE,
      ...DEFAULT_ADDRESS,
      items: [{ variantId, quantity: 1 }],
    });
    const paymentId = checkout.body.paymentId;

    const res = await request(app)
      .post("/api/click-payments/webhook")
      .type("form")
      .send({
        click_trans_id: "2001",
        service_id: SERVICE_ID,
        merchant_trans_id: paymentId,
        amount: String(checkout.body.amount),
        action: "0",
        sign_time: "2026-12-09 10:00:00",
        sign_string: "wrong",
      });

    expect(res.body.error).toBe(-1);
  });

  it("rejects an underpaid amount at Prepare", async () => {
    const checkout = await request(app).post("/api/storefront/click/checkout").set("Host", host).send({
      customerName: "Click Buyer 4",
      customerPhone: "+998901112277",
      ...SECOND_PHONE,
      ...DEFAULT_ADDRESS,
      items: [{ variantId, quantity: 1 }],
    });
    const paymentId = checkout.body.paymentId;

    const fields = {
      click_trans_id: "3001",
      service_id: SERVICE_ID,
      merchant_trans_id: paymentId,
      amount: "1",
      action: "0",
      sign_time: "2026-12-09 10:00:00",
    };
    const res = await request(app)
      .post("/api/click-payments/webhook")
      .type("form")
      .send({ ...fields, sign_string: sign(fields, 0) });

    expect(res.body.error).toBe(-2);
  });

  it("errors for an unknown payment id", async () => {
    const fields = {
      click_trans_id: "4001",
      service_id: SERVICE_ID,
      merchant_trans_id: "00000000-0000-0000-0000-000000000000",
      amount: "10000",
      action: "0",
      sign_time: "2026-12-09 10:00:00",
    };
    const res = await request(app)
      .post("/api/click-payments/webhook")
      .type("form")
      .send({ ...fields, sign_string: "irrelevant" });

    expect(res.body.error).toBe(-5);
  });
});
