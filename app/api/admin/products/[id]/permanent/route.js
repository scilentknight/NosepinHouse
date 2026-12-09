import { productController } from "@/modules/product";
import { audited } from "@/lib/audit";

async function handleDELETE(request, context) {
  return productController.permanentDeleteProduct(request, context);
}

export const DELETE = audited(handleDELETE);
