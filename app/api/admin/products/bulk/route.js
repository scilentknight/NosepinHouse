import { productController } from "@/modules/product";
import { audited } from "@/lib/audit";

async function handlePOST(request) {
  return productController.handleBulkAction(request);
}

export const POST = audited(handlePOST);
