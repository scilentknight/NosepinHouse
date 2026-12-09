import { productController } from "@/modules/product";
import { audited } from "@/lib/audit";

export async function GET(request) {
  return productController.getAdminProducts(request);
}

async function handlePOST(request) {
  return productController.createProduct(request);
}

export const POST = audited(handlePOST);
