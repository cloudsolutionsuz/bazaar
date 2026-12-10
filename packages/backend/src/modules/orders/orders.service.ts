import ExcelJS from "exceljs";
import { Prisma, type OrderStatus } from "@prisma/client";
import { prisma } from "../../db/prisma";
import { validateMagicBoxes } from "../magicBoxes/magicBoxes.service";
import { AppError } from "../../middleware/errorHandler";
import { assertWithinPlanLimit } from "../plans/limits";
import { notifyLowStock, notifyNewOrder } from "../../utils/notifications";
import { pushToCustomer } from "../storefront/storefront.service";
import { validatePromoCode } from "../promo-codes/promo-codes.service";
import { getShippingCost } from "../delivery/delivery.service";
import { accrueAgentBonus, findActiveAgentByRefCode } from "../agents/agents.bonus";
import type { CreateOrderInput, ListOrdersQuery } from "./orders.schema";

const orderInclude = {
  items: { include: { variant: { include: { product: true } } } },
  statusHistory: { orderBy: { createdAt: "asc" as const } },
};

// Admin can archive any order at any stage (organizational cleanup). For active
// orders the business flow still shows only the forward transitions, but the
// admin list page lets staff archive test/junk orders without stepping through
// every intermediate status.
const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  NEW: ["SHIPPED", "CANCELLED", "ARCHIVED"],
  PROCESSING: ["SHIPPED", "CANCELLED", "ARCHIVED"],
  SHIPPED: ["DELIVERED", "REFUNDED", "ARCHIVED"],
  DELIVERED: ["REFUNDED", "ARCHIVED"],
  CANCELLED: ["ARCHIVED"],
  REFUNDED: ["ARCHIVED"],
  ARCHIVED: [],
};

const RESTOCKING_STATUSES = new Set<OrderStatus>(["CANCELLED", "REFUNDED"]);
// Leaves headroom under the INT4 ceiling (2 147 483 647) for delivery cost.
const MAX_ORDER_AMOUNT = 2_000_000_000;

export async function getOrder(tenantId: string, orderId: string) {
  const order = await prisma.order.findFirst({ where: { id: orderId, tenantId }, include: orderInclude });
  if (!order) {
    throw new AppError(404, "NOT_FOUND", "Order not found");
  }
  return order;
}

export async function listOrders(tenantId: string, query: ListOrdersQuery) {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;

  const where: Prisma.OrderWhereInput = {
    tenantId,
    ...(query.status ? { status: query.status } : query.includeArchived ? {} : { status: { not: "ARCHIVED" } }),
    ...(query.from || query.to
      ? { createdAt: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lte: query.to } : {}) } }
      : {}),
    ...(query.minAmount !== undefined || query.maxAmount !== undefined
      ? {
          totalAmount: {
            ...(query.minAmount !== undefined ? { gte: query.minAmount } : {}),
            ...(query.maxAmount !== undefined ? { lte: query.maxAmount } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: { items: { include: { variant: { include: { product: { select: { name: true } } } } } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.order.count({ where }),
  ]);

  return { items, total, page, pageSize };
}

// userId is null for storefront-originated orders (no staff member involved) -
// propagated to OrderStatusHistory/InventoryMovement, both of which allow null.
// minOrderAmount enforces a cart floor for storefront orders (0 = no limit);
// agentRef attributes the order to the agent whose referral link was used.
interface CreateOrderOptions {
  minOrderAmount?: number;
  agentRef?: string;
}

// Read-only pricing pass used to quote the amount a Click payment must
// collect before the real order exists (see clickPayments.service.ts).
// Mirrors createOrder's pricing math up to totalAmount - createOrder itself
// remains the source of truth and recomputes everything fresh once payment
// is confirmed, so any drift (stock, promo, loyalty) is caught there.
export async function previewOrderAmount(tenantId: string, input: CreateOrderInput): Promise<number> {
  const variantIds = input.items.map((i) => i.variantId);
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds }, tenantId },
    include: { product: true },
  });
  const variantById = new Map(variants.map((v) => [v.id, v]));

  const itemTotals = input.items.map((item) => {
    const variant = variantById.get(item.variantId);
    if (!variant) {
      throw new AppError(400, "INVALID_VARIANT", `Variant ${item.variantId} not found`);
    }
    const basePrice = variant.priceOverride ?? variant.product.price;
    const unitPrice = variant.product.discountPercent
      ? Math.round(basePrice * (1 - variant.product.discountPercent / 100))
      : basePrice;
    const unit = item.unit ?? "PIECE";
    const unitSize =
      unit === "BOX" ? variant.product.piecesPerBox : unit === "BLOCK" ? variant.product.piecesPerBlock : 1;
    if (!unitSize) {
      throw new AppError(400, "INVALID_UNIT", `"${variant.product.name}" is not sold by ${unit.toLowerCase()}`);
    }
    const quantity = item.quantity * unitSize;
    if (variant.product.minOrderQuantity && quantity < variant.product.minOrderQuantity) {
      throw new AppError(
        400,
        "MIN_QUANTITY",
        `"${variant.product.name}" must be ordered in quantities of at least ${variant.product.minOrderQuantity}`,
      );
    }
    return unitPrice * quantity;
  });

  const subtotal = itemTotals.reduce((sum, t) => sum + t, 0);

  let discountAmount = 0;
  if (input.promoCode) {
    const promo = await validatePromoCode(tenantId, input.promoCode, subtotal);
    discountAmount = promo.discountAmount;
  }

  const preLoyaltyTotal = subtotal - discountAmount;
  const shippingCost = await getShippingCost(tenantId, input.addressRegion, preLoyaltyTotal);

  let loyaltyPointsRedeemed = 0;
  if ((input.loyaltyPointsToRedeem ?? 0) > 0) {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { loyaltyEnabled: true, loyaltyMinRedeem: true },
    });
    if (tenant?.loyaltyEnabled) {
      const existingCustomer = await prisma.customer.findUnique({
        where: { tenantId_phone: { tenantId, phone: input.customerPhone } },
        select: { loyaltyPoints: true },
      });
      if (existingCustomer) {
        const available = existingCustomer.loyaltyPoints;
        const minRedeem = tenant.loyaltyMinRedeem ?? 0;
        if (available >= minRedeem && available > 0) {
          loyaltyPointsRedeemed = Math.min(input.loyaltyPointsToRedeem!, available, preLoyaltyTotal + shippingCost);
        }
      }
    }
  }

  return preLoyaltyTotal + shippingCost - loyaltyPointsRedeemed;
}

export async function createOrder(tenantId: string, userId: string | null, input: CreateOrderInput, options: CreateOrderOptions = {}) {
  const minOrderAmount = options.minOrderAmount ?? 0;
  await assertWithinPlanLimit(tenantId, "orders");

  const variantIds = input.items.map((i) => i.variantId);
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds }, tenantId },
    include: { product: true },
  });
  const variantById = new Map(variants.map((v) => [v.id, v]));

  for (const item of input.items) {
    if (!variantById.has(item.variantId)) {
      throw new AppError(400, "INVALID_VARIANT", `Variant ${item.variantId} not found`);
    }
  }

  const orderItemsData = input.items.map((item) => {
    const variant = variantById.get(item.variantId)!;
    const basePrice = variant.priceOverride ?? variant.product.price;
    // discountPercent is shown to shoppers on the storefront, so the charged
    // price must match it rather than billing the pre-discount price.
    const unitPrice = variant.product.discountPercent
      ? Math.round(basePrice * (1 - variant.product.discountPercent / 100))
      : basePrice;
    // A box/block is just N pieces at the per-piece price: everything from
    // here on (stock, inventory log, totals) works in pieces.
    const unit = item.unit ?? "PIECE";
    const unitSize =
      unit === "BOX" ? variant.product.piecesPerBox : unit === "BLOCK" ? variant.product.piecesPerBlock : 1;
    if (!unitSize) {
      throw new AppError(400, "INVALID_UNIT", `"${variant.product.name}" is not sold by ${unit.toLowerCase()}`);
    }
    // The shop changed the pack size while this was sitting in a cart:
    // "2 boxes" no longer means the number of pieces the buyer agreed to.
    if (item.unitSize !== undefined && item.unitSize !== unitSize) {
      throw new AppError(409, "UNIT_SIZE_CHANGED", `The pack size of "${variant.product.name}" has changed`);
    }
    const quantity = item.quantity * unitSize;
    if (variant.product.minOrderQuantity && quantity < variant.product.minOrderQuantity) {
      throw new AppError(
        400,
        "MIN_QUANTITY",
        `"${variant.product.name}" must be ordered in quantities of at least ${variant.product.minOrderQuantity}`,
      );
    }
    return { variantId: item.variantId, quantity, unitPrice, totalPrice: unitPrice * quantity, unit, unitSize };
  });

  const subtotal = orderItemsData.reduce((sum, i) => sum + i.totalPrice, 0);

  // Quantities and money are 32-bit integer columns - turn an absurdly large
  // box order into a clear refusal rather than a database error.
  if (subtotal > MAX_ORDER_AMOUNT || orderItemsData.some((i) => i.quantity > MAX_ORDER_AMOUNT)) {
    throw new AppError(400, "ORDER_TOO_LARGE", "This order is too large to be placed at once");
  }

  if (minOrderAmount > 0 && subtotal < minOrderAmount) {
    throw new AppError(400, "MIN_ORDER_AMOUNT", `Minimum order amount is ${minOrderAmount}`);
  }

  const validatedBoxes = await validateMagicBoxes(
    tenantId,
    input.magicBoxIds ?? [],
    orderItemsData,
  );

  // Load gift variants to check stock and build order items
  const giftVariantIds = validatedBoxes.map((b) => b.giftVariantId).filter(Boolean) as string[];
  const giftVariants = giftVariantIds.length > 0
    ? await prisma.productVariant.findMany({ where: { id: { in: giftVariantIds }, tenantId }, include: { product: true } })
    : [];
  const giftVariantById = new Map(giftVariants.map((v) => [v.id, v]));

  const giftItemsData = giftVariants.map((v) => ({
    variantId: v.id,
    quantity: 1,
    unitPrice: 0,
    totalPrice: 0,
    unit: "PIECE" as const,
    unitSize: 1,
  }));

  let promoCodeId: string | undefined;
  let discountAmount = 0;
  if (input.promoCode) {
    const promo = await validatePromoCode(tenantId, input.promoCode, subtotal);
    promoCodeId = promo.promoCodeId;
    discountAmount = promo.discountAmount;
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { telegramChatId: true, loyaltyEnabled: true, loyaltyPointsRate: true, loyaltyMinRedeem: true },
  });

  let loyaltyPointsRedeemed = 0;
  let customerId: string | null = null;

  const preLoyaltyTotal = subtotal - discountAmount;
  const shippingCost = await getShippingCost(tenantId, input.addressRegion, preLoyaltyTotal);

  if (tenant?.loyaltyEnabled && (input.loyaltyPointsToRedeem ?? 0) > 0) {
    const existingCustomer = await prisma.customer.findUnique({
      where: { tenantId_phone: { tenantId, phone: input.customerPhone } },
      select: { id: true, loyaltyPoints: true },
    });
    if (existingCustomer) {
      customerId = existingCustomer.id;
      const requested = input.loyaltyPointsToRedeem!;
      const available = existingCustomer.loyaltyPoints;
      const minRedeem = tenant.loyaltyMinRedeem ?? 0;
      if (available >= minRedeem && available > 0) {
        loyaltyPointsRedeemed = Math.min(requested, available, preLoyaltyTotal + shippingCost);
      }
    }
  }

  const loyaltyPointsEarned = tenant?.loyaltyEnabled
    ? Math.round(preLoyaltyTotal * (tenant.loyaltyPointsRate ?? 1) / 100)
    : 0;
  const totalAmount = preLoyaltyTotal + shippingCost - loyaltyPointsRedeemed;

  const agent = options.agentRef ? await findActiveAgentByRefCode(tenantId, options.agentRef) : null;

  const orderId = await prisma.$transaction(async (tx) => {
    // Atomic, race-safe stock guard: only decrements if enough stock is
    // still available at the moment of the update, so concurrent orders
    // can't oversell the same variant.
    for (const item of [...orderItemsData, ...giftItemsData]) {
      const updated = await tx.productVariant.updateMany({
        where: { id: item.variantId, tenantId, stockQuantity: { gte: item.quantity } },
        data: { stockQuantity: { decrement: item.quantity } },
      });
      if (updated.count === 0) {
        const variant = variantById.get(item.variantId) ?? giftVariantById.get(item.variantId)!;
        throw new AppError(409, "INSUFFICIENT_STOCK", `Not enough stock for SKU "${variant.sku}"`);
      }
    }

    // Customer is the buyer's "mini-account" - no OTP, just a phone-number
    // identity so they can later look up their own order history. Reused by
    // both storefront checkout and staff-created orders, so any order with
    // this phone gets attributed to the same customer regardless of channel.
    const customer = await tx.customer.upsert({
      where: { tenantId_phone: { tenantId, phone: input.customerPhone } },
      update: {
        name: input.customerName,
        addressRegion: input.addressRegion,
        addressDistrict: input.addressDistrict,
        addressMahalla: input.addressMahalla,
      },
      create: {
        tenantId,
        phone: input.customerPhone,
        name: input.customerName,
        addressRegion: input.addressRegion,
        addressDistrict: input.addressDistrict,
        addressMahalla: input.addressMahalla,
      },
    });

    const order = await tx.order.create({
      data: {
        tenantId,
        customerId: customer.id,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        additionalPhones: input.additionalPhones ?? [],
        addressRegion: input.addressRegion,
        addressDistrict: input.addressDistrict,
        addressMahalla: input.addressMahalla,
        addressNote: input.addressNote,
        paymentMethod: input.paymentMethod,
        promoCodeId,
        discountAmount,
        shippingCost,
        loyaltyPointsEarned,
        loyaltyPointsRedeemed,
        totalAmount,
        agentId: agent?.id,
        items: { create: [...orderItemsData, ...giftItemsData] },
      },
    });

    if (promoCodeId) {
      await tx.promoCode.update({
        where: { id: promoCodeId },
        data: { usedCount: { increment: 1 } },
      });
    }

    if (loyaltyPointsRedeemed > 0 || loyaltyPointsEarned > 0) {
      await tx.customer.update({
        where: { id: customer.id },
        data: {
          loyaltyPoints: {
            decrement: loyaltyPointsRedeemed,
          },
        },
      });
      if (loyaltyPointsEarned > 0) {
        await tx.customer.update({
          where: { id: customer.id },
          data: { loyaltyPoints: { increment: loyaltyPointsEarned } },
        });
      }
    }

    await tx.orderStatusHistory.create({ data: { orderId: order.id, toStatus: "NEW", changedByUserId: userId } });

    for (const item of [...orderItemsData, ...giftItemsData]) {
      await tx.inventoryMovement.create({
        data: {
          tenantId,
          variantId: item.variantId,
          type: "SALE",
          quantity: -item.quantity,
          orderId: order.id,
          createdByUserId: userId,
        },
      });
    }

    // Starts PENDING, not CONFIRMED: money from a sale doesn't count toward
    // the real Kassa balance until a cashier actively confirms it by looking
    // the buyer up (see finance.service.ts's confirmTransaction) - a manual
    // Kassa entry is its own confirmation and stays CONFIRMED by default.
    await tx.transaction.create({
      data: {
        tenantId,
        type: "INCOME",
        status: "PENDING",
        category: "Продажа",
        amount: totalAmount,
        orderId: order.id,
        customerId: customer.id,
        createdByUserId: userId,
      },
    });

    return order.id;
  });

  const chatId = tenant?.telegramChatId ?? null;

  await notifyNewOrder(chatId, input.customerName, totalAmount);

  for (const item of orderItemsData) {
    const variant = variantById.get(item.variantId)!;
    const stockBefore = variant.stockQuantity;
    const stockAfter = stockBefore - item.quantity;
    const threshold = variant.lowStockThreshold;
    if (threshold !== null && stockBefore > threshold && stockAfter <= threshold) {
      await notifyLowStock(chatId, variant.sku, stockAfter);
    }
  }

  return getOrder(tenantId, orderId);
}

export async function updateOrderStatus(
  tenantId: string,
  userId: string,
  orderId: string,
  nextStatus: OrderStatus,
  courierName?: string,
) {
  const order = await getOrder(tenantId, orderId);

  if (order.status === nextStatus) {
    throw new AppError(400, "INVALID_TRANSITION", `Order is already ${nextStatus}`);
  }
  if (!ALLOWED_TRANSITIONS[order.status].includes(nextStatus)) {
    throw new AppError(400, "INVALID_TRANSITION", `Cannot transition from ${order.status} to ${nextStatus}`);
  }

  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: orderId },
      data: { status: nextStatus, ...(courierName !== undefined ? { courierName } : {}) },
    });
    await tx.orderStatusHistory.create({
      data: { orderId, fromStatus: order.status, toStatus: nextStatus, changedByUserId: userId },
    });

    if (RESTOCKING_STATUSES.has(nextStatus)) {
      for (const item of order.items) {
        await tx.productVariant.update({
          where: { id: item.variantId },
          data: { stockQuantity: { increment: item.quantity } },
        });
        await tx.inventoryMovement.create({
          data: {
            tenantId,
            variantId: item.variantId,
            type: "RETURN",
            quantity: item.quantity,
            orderId,
            createdByUserId: userId,
          },
        });
      }

      // Reverses the order's INCOME - but only the part that was actually
      // CONFIRMED (real money the balance already counted), out of the
      // register it went into. An order can have several income rows once
      // it's been paid in parts (see paymentsImport.service.ts). Whatever
      // is still pending was never in the balance, so reversing it would
      // subtract money that was never added - it's just deleted instead.
      const incomeTransactions = await tx.transaction.findMany({ where: { orderId, type: "INCOME" } });
      const confirmedByRegister = new Map<string | null, number>();
      for (const income of incomeTransactions) {
        if (income.status !== "CONFIRMED") continue;
        confirmedByRegister.set(income.cashRegisterId, (confirmedByRegister.get(income.cashRegisterId) ?? 0) + income.amount);
      }
      for (const [cashRegisterId, amount] of confirmedByRegister) {
        await tx.transaction.create({
          data: { tenantId, type: "EXPENSE", category: "Возврат", amount, orderId, cashRegisterId, createdByUserId: userId },
        });
      }
      await tx.transaction.deleteMany({ where: { orderId, type: "INCOME", status: "PENDING" } });

      if (order.customerId && (order.loyaltyPointsEarned > 0 || order.loyaltyPointsRedeemed > 0)) {
        await tx.customer.update({
          where: { id: order.customerId },
          data: {
            loyaltyPoints: {
              decrement: order.loyaltyPointsEarned,
              increment: order.loyaltyPointsRedeemed,
            },
          },
        });
      }
    }

    // An agent earns their bonus the moment a referred order is archived,
    // whichever status it is archived from - staff shouldn't have to step
    // through "delivered" first for the agent to be paid. The one exception
    // is an order that was CANCELLED/REFUNDED: that is no sale at all.
    if (nextStatus === "ARCHIVED" && order.agentId && !RESTOCKING_STATUSES.has(order.status)) {
      await accrueAgentBonus(tx, order);
    }
  });

  const ORDER_PUSH_MESSAGES: Partial<Record<OrderStatus, { title: string; body: string }>> = {
    SHIPPED: { title: "Buyurtmangiz yo'lga chiqdi", body: "Buyurtma kuryerga topshirildi va tez orada yetib boradi." },
    DELIVERED: { title: "Buyurtma yetkazildi", body: "Buyurtmangiz muvaffaqiyatli yetkazildi. Xaridingiz uchun rahmat!" },
    CANCELLED: { title: "Buyurtma bekor qilindi", body: "Afsuski, buyurtmangiz bekor qilindi." },
    REFUNDED: { title: "Qaytarish rasmiylashtirildi", body: "Buyurtmangiz bo'yicha qaytarish rasmiylashtirildi." },
  };

  const pushMsg = ORDER_PUSH_MESSAGES[nextStatus];
  if (pushMsg) {
    await pushToCustomer(tenantId, order.customerPhone, pushMsg.title, pushMsg.body).catch(() => {});
  }

  return getOrder(tenantId, orderId);
}

const STATUS_LABELS: Record<string, string> = {
  NEW: "Новый",
  PROCESSING: "В обработке", // legacy — kept for historical orders
  SHIPPED: "В доставке",
  DELIVERED: "Доставлен",
  CANCELLED: "Отменён",
  REFUNDED: "Возврат",
  ARCHIVED: "Архив",
};

export async function exportOrdersToExcel(tenantId: string): Promise<Buffer> {
  const orders = await prisma.order.findMany({
    where: { tenantId },
    include: { items: { include: { variant: { include: { product: { select: { name: true } } } } } } },
    orderBy: { createdAt: "desc" },
  });

  // Lazy-load address maps only when exporting (not in the hot path)
  const { UZBEKISTAN_REGIONS } = await import("../../data/uzbekistanRegions");
  function regionName(code: string | null): string {
    if (!code) return "";
    return UZBEKISTAN_REGIONS.find((r) => r.code === code)?.name ?? code;
  }
  function districtName(regionCode: string | null, districtCode: string | null): string {
    if (!regionCode || !districtCode) return "";
    const region = UZBEKISTAN_REGIONS.find((r) => r.code === regionCode);
    return region?.districts.find((d) => d.code === districtCode)?.name ?? districtCode;
  }

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Заказы");

  // Column headers match the table in the admin list page
  const headerRow = sheet.addRow([
    "ПОКУПАТЕЛЬ",
    "ТЕЛЕФОН",
    "ДОП. ТЕЛЕФОНЫ",
    "РЕГИОН",
    "ГОРОД/РАЙОН",
    "МАХАЛЛЯ",
    "НАЗВАНИЕ",
    "ДАТА",
    "ВРЕМЯ",
    "СТАТУС",
    "СОСТАВ ЗАКАЗА",
    "СПОСОБ ОПЛАТЫ",
    "СУММА",
  ]);
  headerRow.font = { bold: true };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F5E9" } };

  for (const order of orders) {
    const created = order.createdAt;
    const productNames = [...new Set(order.items.map((i) => i.variant.product.name).filter(Boolean))].join(", ");
    const itemsCount = order.items.reduce((sum, i) => sum + i.quantity, 0);
    sheet.addRow([
      order.customerName,
      order.customerPhone,
      order.additionalPhones.join(", "),
      regionName(order.addressRegion),
      districtName(order.addressRegion, order.addressDistrict),
      order.addressMahalla ?? "",
      productNames,
      created.toLocaleDateString("ru-RU"),
      created.toLocaleTimeString("ru-RU"),
      STATUS_LABELS[order.status] ?? order.status,
      itemsCount,
      order.paymentMethod ?? "",
      order.totalAmount,
    ]);
  }

  // Auto-fit column widths
  sheet.columns.forEach((col) => {
    let max = 10;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const len = String(cell.value ?? "").length;
      if (len > max) max = len;
    });
    col.width = Math.min(max + 2, 50);
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
