import type { Request, Response } from "express";
import * as clickPaymentsService from "./clickPayments.service";
import type { CreateStorefrontOrderInput } from "../orders/orders.schema";

export async function createCheckout(req: Request, res: Response): Promise<void> {
  const input = req.body as CreateStorefrontOrderInput;
  const returnUrlBase = `${req.protocol}://${req.get("host")}/click-payment`;
  const result = await clickPaymentsService.createClickCheckout(req.tenant!.id, input, returnUrlBase);
  res.status(201).json(result);
}

export async function getPayment(req: Request, res: Response): Promise<void> {
  const payment = await clickPaymentsService.getClickPayment(req.tenant!.id, req.params.id);
  res.json({
    payment: {
      id: payment.id,
      status: payment.status,
      amount: payment.amount,
      orderId: payment.orderId,
      errorMessage: payment.status === "FAILED" ? payment.errorMessage : null,
    },
  });
}

// Click's servers call this directly, not through a shop's subdomain.
export async function webhook(req: Request, res: Response): Promise<void> {
  const result = await clickPaymentsService.handleClickWebhook(req.body);
  res.json(result);
}
