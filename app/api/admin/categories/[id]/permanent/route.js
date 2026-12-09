import { categoryController } from "@/modules/category";
import { audited } from "@/lib/audit";

async function handleDELETE(request, context) {
  return categoryController.permanentDeleteCategory(request, context);
}

export const DELETE = audited(handleDELETE);
