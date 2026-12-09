import { categoryController } from "@/modules/category";
import { audited } from "@/lib/audit";

export async function GET(request, context) {
  return categoryController.getAdminCategoryById(request, context);
}

async function handlePUT(request, context) {
  return categoryController.updateCategory(request, context);
}

async function handleDELETE(request, context) {
  return categoryController.deleteCategory(request, context);
}

export const PUT = audited(handlePUT);
export const DELETE = audited(handleDELETE);
