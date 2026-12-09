import { settingsController } from "@/modules/settings";
import { audited } from "@/lib/audit";

export async function GET() {
  return settingsController.getShippingZones();
}

async function handlePOST(request) {
  return settingsController.createShippingZone(request);
}

export const POST = audited(handlePOST);
