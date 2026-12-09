import { settingsController } from "@/modules/settings";
import { audited } from "@/lib/audit";

export async function GET() {
  return settingsController.getInvoiceSettings();
}

async function handlePUT(request) {
  return settingsController.updateInvoiceSettings(request);
}

export const PUT = audited(handlePUT);
