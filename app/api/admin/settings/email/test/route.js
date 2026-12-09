import { settingsController } from "@/modules/settings";
import { audited } from "@/lib/audit";

async function handlePOST(request) {
  return settingsController.sendTestEmail(request);
}

export const POST = audited(handlePOST);
