import { productVariantController } from "@/modules/product";
import { audited } from "@/lib/audit";

export async function GET(request, context) {
  return productVariantController.getVariants(request, context);
}

async function handlePOST(request, context) {
  return productVariantController.createVariant(request, context);
}

export const POST = audited(handlePOST);
