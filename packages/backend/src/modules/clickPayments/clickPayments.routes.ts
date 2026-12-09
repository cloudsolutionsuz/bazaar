import { Router } from "express";
import { asyncHandler } from "../../utils/asyncHandler";
import * as clickPaymentsController from "./clickPayments.controller";

// Click's servers call this directly (not through a shop's subdomain), so it
// is mounted standalone in app.ts rather than inside the tenant-scoped
// storefront router.
export const clickPaymentsRouter = Router();
clickPaymentsRouter.post("/webhook", asyncHandler(clickPaymentsController.webhook));
