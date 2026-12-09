import { productController } from "@/modules/product";
import { audited } from "@/lib/audit";

export async function GET(request, context) {
  return productController.getAdminProductById(request, context);
}

async function handlePUT(request, context) {
  return productController.updateProduct(request, context);
}

async function handleDELETE(request, context) {
  return productController.deleteProduct(request, context);
}

export const PUT = audited(handlePUT);
export const DELETE = audited(handleDELETE);
