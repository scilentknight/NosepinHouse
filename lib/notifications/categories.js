/**
 * Notification types grouped into the categories shown as tabs in the admin notification center.
 * Pure data, safe to import from client components.
 */
export const NOTIFICATION_TYPES = [
  "ORDER_NEW", "ORDER_STATUS", "ORDER_PENDING", "PAYMENT_RECEIVED", "PAYMENT_FAILED", "CUSTOMER_NEW",
  "PRODUCT_NEW", "STOCK_LOW", "STOCK_OUT", "RETURN_REQUEST", "REVIEW_NEW", "SYSTEM", "GENERAL",
];

export const NOTIFICATION_CATEGORIES = {
  orders: { label: "Orders", types: ["ORDER_NEW", "ORDER_STATUS", "ORDER_PENDING", "RETURN_REQUEST"] },
  payments: { label: "Payments", types: ["PAYMENT_RECEIVED", "PAYMENT_FAILED"] },
  inventory: { label: "Inventory", types: ["STOCK_LOW", "STOCK_OUT", "PRODUCT_NEW"] },
  customers: { label: "Customers", types: ["CUSTOMER_NEW", "REVIEW_NEW"] },
  system: { label: "System", types: ["SYSTEM", "GENERAL"] },
};

const CATEGORY_BY_TYPE = Object.fromEntries(
  Object.entries(NOTIFICATION_CATEGORIES).flatMap(([key, { types }]) => types.map((t) => [t, key])),
);

export function categoryOf(type) {
  return CATEGORY_BY_TYPE[type] ?? "system";
}

/** How often clients check for new notifications. Polling, not push: the UI says so. */
export const POLL_INTERVAL_MS = { admin: 15000, customer: 60000 };
