import { productController } from "@/modules/product";
import { audited } from "@/lib/audit";

async function handlePOST(request, context) {
  return productController.duplicateProduct(request, context);
}

export const POST = audited(handlePOST);
