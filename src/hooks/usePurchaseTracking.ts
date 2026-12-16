import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { orderService } from "@/services/orderService";
import { ANALYTICS_ENABLED, trackPurchase } from "@/lib/analytics";
import { isFirstOrder } from "@/lib/purchaseEvent";

/**
 * On the order-success screen, report each order to Firebase Analytics and
 * Meta once (see lib/analytics). Does nothing — not even a network call —
 * while analytics is switched off. Silent on any failure.
 */
export function usePurchaseTracking(orderIds: number[]) {
  const { dbUser } = useAuth();
  const customerId = (dbUser?.id as number | undefined) ?? null;
  const key = orderIds.join(",");

  useEffect(() => {
    if (!ANALYTICS_ENABLED || customerId == null || !key) return;
    const ids = key.split(",").map(Number);
    let cancelled = false;
    orderService
      .getCustomerOrders(customerId, 0, 50)
      .then(async (page) => {
        for (const id of ids) {
          if (cancelled) return;
          const order = page.items.find((o) => o.id === id);
          if (order) await trackPurchase(order, { newCustomer: isFirstOrder(order, page.items) });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [customerId, key]);
}
