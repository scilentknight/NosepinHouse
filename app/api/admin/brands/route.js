import { brandController } from "@/modules/brand";
import { audited } from "@/lib/audit";

export async function GET(request) {
  return brandController.getAdminBrands(request);
}

async function handlePOST(request) {
  return brandController.createBrand(request);
}

export const POST = audited(handlePOST);
