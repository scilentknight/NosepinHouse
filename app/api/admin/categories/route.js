import { categoryController } from "@/modules/category";
import { audited } from "@/lib/audit";

export async function GET(request) {
  return categoryController.getAdminCategories(request);
}

async function handlePOST(request) {
  return categoryController.createCategory(request);
}

export const POST = audited(handlePOST);
