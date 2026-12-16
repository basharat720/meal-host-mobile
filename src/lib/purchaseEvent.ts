/**
 * The GA4 `purchase` payload for a placed order (issue #26). Kept in step with
 * meal-host-frontend/src/lib/purchaseTracking.ts so the website and the app
 * report the same fields. Never includes a name, phone, email or address.
 */
import type { Order } from "@/services/types";

export type PurchaseItem = { item_id: string; item_name: string; price: number; quantity: number };

export interface PurchaseEvent {
  transaction_id: string;
  value: number;
  currency: "PKR";
  shipping?: number;
  coupon?: string;
  order_type: "menu" | "custom";
  payment_type: "payfast" | "cash";
  new_customer: boolean;
  items: PurchaseItem[];
}

const round = (n: number) => Math.round(n * 100) / 100;

export function buildPurchaseEvent(order: Order, opts: { newCustomer: boolean }): PurchaseEvent {
  const isCustom = order.food_request_id != null && order.items.length === 0;
  const items: PurchaseItem[] = isCustom
    ? [
        {
          item_id: `request-${order.food_request_id}`,
          item_name: order.listing_title_snapshot || "Custom request",
          price: round(order.total_amount / Math.max(order.quantity, 1)),
          quantity: Math.max(order.quantity, 1),
        },
      ]
    : order.items.map((line) => ({
        item_id: `dish-${line.food_listing_id}`,
        item_name: line.variant_name ? `${line.item_title} (${line.variant_name})` : line.item_title,
        price: line.unit_price,
        quantity: line.quantity,
      }));

  const shipping = order.delivery_fee_charged && order.delivery_fee ? order.delivery_fee : 0;
  const event: PurchaseEvent = {
    transaction_id: `FP-${order.id}`,
    value: round(order.amount_due ?? order.total_amount),
    currency: "PKR",
    order_type: isCustom ? "custom" : "menu",
    payment_type: order.payment_method === "cash" ? "cash" : "payfast",
    new_customer: opts.newCustomer,
    items,
  };
  if (shipping > 0) event.shipping = round(shipping);
  if (order.voucher_code) event.coupon = order.voucher_code;
  return event;
}

/** First order = no earlier order from this customer that wasn't cancelled. */
export function isFirstOrder(order: Order, customerOrders: Order[]): boolean {
  return !customerOrders.some((o) => o.id !== order.id && o.id < order.id && o.status !== "CANCELLED");
}
