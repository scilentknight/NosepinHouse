import { settingsController } from "@/modules/settings";
import { audited } from "@/lib/audit";

export async function GET() {
  return settingsController.getPaymentSettings();
}

async function handlePUT(request) {
  return settingsController.updatePaymentSettings(request);
}

export const PUT = audited(handlePUT);
