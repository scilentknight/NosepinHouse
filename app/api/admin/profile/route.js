import { userController } from "@/modules/user";
import { audited } from "@/lib/audit";

export async function GET() {
  return userController.getAdminProfile();
}

async function handlePUT(request) {
  return userController.updateAdminProfile(request);
}

export const PUT = audited(handlePUT);
