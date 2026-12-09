import { useEffect } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import * as storefrontApi from "../api/storefront";
import { useCart } from "../cart/CartContext";

const POLL_INTERVAL_MS = 2000;

export function ClickPaymentPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { clear } = useCart();

  const query = useQuery({
    queryKey: ["click-payment", id],
    queryFn: () => storefrontApi.getClickPayment(id as string),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data?.payment.status === "PENDING" ? POLL_INTERVAL_MS : false),
  });

  const payment = query.data?.payment;

  useEffect(() => {
    if (payment?.status === "PAID") clear();
    // Only meant to run once, the moment the payment flips to PAID.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payment?.status]);

  if (!id) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="mx-auto max-w-lg rounded-xl border border-clay-200 bg-white p-8 text-center">
      {!payment || payment.status === "PENDING" ? (
        <>
          <h1 className="mb-2 font-display text-2xl font-bold text-clay-700">{t("clickPayment.checkingTitle")}</h1>
          <p className="text-sm text-gray-600">{t("clickPayment.checkingMessage")}</p>
        </>
      ) : payment.status === "PAID" ? (
        <>
          <h1 className="mb-2 font-display text-2xl font-bold text-clay-700">{t("clickPayment.paidTitle")}</h1>
          <p className="mb-6 text-sm text-gray-600">{t("clickPayment.paidMessage")}</p>
          <div className="flex items-center justify-center gap-3">
            <Link to="/" className="inline-block rounded-md bg-clay-600 px-4 py-2 text-sm font-medium text-white hover:bg-clay-700">
              {t("confirmation.backToShop")}
            </Link>
            <Link to="/my-orders" className="inline-block rounded-md border border-clay-200 px-4 py-2 text-sm font-medium text-clay-700 hover:bg-clay-50">
              {t("confirmation.viewMyOrders")}
            </Link>
          </div>
        </>
      ) : (
        <>
          <h1 className="mb-2 font-display text-2xl font-bold text-red-600">{t("clickPayment.failedTitle")}</h1>
          <p className="mb-6 text-sm text-gray-600">{t("clickPayment.failedMessage")}</p>
          <Link to="/checkout" className="inline-block rounded-md bg-clay-600 px-4 py-2 text-sm font-medium text-white hover:bg-clay-700">
            {t("clickPayment.tryAgain")}
          </Link>
        </>
      )}
    </div>
  );
}
