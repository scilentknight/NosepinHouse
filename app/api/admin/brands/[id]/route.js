import { brandController } from "@/modules/brand";
import { audited } from "@/lib/audit";

export async function GET(request, context) {
  return brandController.getAdminBrandById(request, context);
}

async function handlePUT(request, context) {
  return brandController.updateBrand(request, context);
}

async function handleDELETE(request, context) {
  return brandController.deleteBrand(request, context);
}

export const PUT = audited(handlePUT);
export const DELETE = audited(handleDELETE);
