import { productVariantController } from "@/modules/product";
import { audited } from "@/lib/audit";

async function handlePOST(request, context) {
  return productVariantController.restoreVariant(request, context);
}

export const POST = audited(handlePOST);
