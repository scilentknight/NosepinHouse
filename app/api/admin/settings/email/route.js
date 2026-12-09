import { settingsController } from "@/modules/settings";
import { audited } from "@/lib/audit";

export async function GET() {
  return settingsController.getEmailSettings();
}

async function handlePUT(request) {
  return settingsController.updateEmailSettings(request);
}

export const PUT = audited(handlePUT);
