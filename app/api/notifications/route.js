import { notificationController } from "@/modules/notification";

export const dynamic = "force-dynamic";

export async function GET(request) {
  return notificationController.list(request);
}

export async function PATCH(request) {
  return notificationController.markAsRead(request);
}
