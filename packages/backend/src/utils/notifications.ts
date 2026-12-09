import { sendTelegramMessage } from "./telegram";

export async function notifyNewOrder(chatId: string | null, customerName: string, totalAmount: number): Promise<void> {
  if (!chatId) return;
  await sendTelegramMessage(chatId, `Новый заказ от ${customerName} на сумму ${totalAmount.toLocaleString("ru-RU")} сум`);
}

export async function notifyLowStock(chatId: string | null, sku: string, stockQuantity: number): Promise<void> {
  if (!chatId) return;
  await sendTelegramMessage(chatId, `Низкий остаток: ${sku} — осталось ${stockQuantity} шт.`);
}

export async function notifyNewChatMessage(chatId: string | null, customerName: string, text: string): Promise<void> {
  if (!chatId) return;
  await sendTelegramMessage(chatId, `Новое сообщение от ${customerName}: "${text}"`);
}

export async function notifyPaymentExpiringSoon(chatId: string | null, amount: number, dueDate: Date): Promise<void> {
  if (!chatId) return;
  const dateStr = dueDate.toLocaleDateString("ru-RU");
  await sendTelegramMessage(chatId, `Напоминание: счёт на ${amount.toLocaleString("ru-RU")} сум нужно оплатить до ${dateStr}, иначе магазин будет заблокирован.`);
}

// Click already took the customer's money at this point - this just flags
// that the order itself couldn't be created (e.g. stock ran out while they
// were paying), so staff can follow up and refund/fulfil manually.
export async function notifyClickOrderCreationFailed(chatId: string | null, paymentId: string, amount: number, reason: string): Promise<void> {
  if (!chatId) return;
  await sendTelegramMessage(
    chatId,
    `⚠️ Click to'lovi (${amount.toLocaleString("ru-RU")} сум) qabul qilindi, lekin buyurtma yaratilmadi: ${reason}. To'lov ID: ${paymentId}`,
  );
}
