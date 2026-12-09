import { settingsController } from "@/modules/settings";
import { audited } from "@/lib/audit";

export async function GET() {
  return settingsController.getTaxRates();
}

async function handlePOST(request) {
  return settingsController.createTaxRate(request);
}

export const POST = audited(handlePOST);
