import { categoryController } from "@/modules/category";
import { audited } from "@/lib/audit";

async function handlePOST(request, context) {
  return categoryController.restoreCategory(request, context);
}

export const POST = audited(handlePOST);
