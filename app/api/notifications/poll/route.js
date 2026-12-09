import { notificationController } from "@/modules/notification";

export const dynamic = "force-dynamic";

export async function GET(request) {
  return notificationController.poll(request);
}
