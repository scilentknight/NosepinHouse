import { categoryController } from "@/modules/category";
import { audited } from "@/lib/audit";

async function handlePOST(request) {
  return categoryController.handleBulkAction(request);
}

export const POST = audited(handlePOST);
