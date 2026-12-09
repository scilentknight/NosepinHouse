import { productVariantController } from "@/modules/product";
import { audited } from "@/lib/audit";

async function handlePUT(request, context) {
  return productVariantController.updateVariant(request, context);
}

async function handleDELETE(request, context) {
  return productVariantController.deleteVariant(request, context);
}

export const PUT = audited(handlePUT);
export const DELETE = audited(handleDELETE);
