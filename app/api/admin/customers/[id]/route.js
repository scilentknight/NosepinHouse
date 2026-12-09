import { userController } from "@/modules/user";
import { audited } from "@/lib/audit";

export async function GET(request, context) {
  return userController.getCustomerById(request, context);
}

async function handlePUT(request, context) {
  return userController.updateCustomer(request, context);
}

async function handlePATCH(request, context) {
  return userController.patchCustomer(request, context);
}

export const PUT = audited(handlePUT);
export const PATCH = audited(handlePATCH);
