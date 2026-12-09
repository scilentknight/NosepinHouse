import { settingsController } from "@/modules/settings";
import { audited } from "@/lib/audit";

export async function GET() {
  return settingsController.getMunicipalityRates();
}

async function handlePOST(request) {
  return settingsController.createMunicipalityRate(request);
}

export const POST = audited(handlePOST);
