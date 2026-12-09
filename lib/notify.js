import { notificationService } from "@/modules/notification/service";

/**
 * Customer-facing in-app notification about one of their orders (every current call site is an
 * order update), linking to their order history. Pass `extra` to override type, title or link.
 */
export async function notify(userId, message, extra = {}) {
  return notificationService.notifyUser(userId, {
    type: "ORDER_STATUS",
    title: "Order update",
    link: "/account/orders",
    message,
    ...extra,
  });
}

export { notificationService };
