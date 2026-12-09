import { categoryController } from "@/modules/category";
import { audited } from "@/lib/audit";

async function handlePOST(request) {
  return categoryController.reorderCategories(request);
}

export const POST = audited(handlePOST);
