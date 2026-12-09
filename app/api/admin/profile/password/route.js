import { userController } from "@/modules/user";
import { audited } from "@/lib/audit";

async function handlePOST(request) {
  return userController.changeAdminPassword(request);
}

export const POST = audited(handlePOST);
