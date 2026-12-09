import { brandController } from "@/modules/brand";
import { audited } from "@/lib/audit";

async function handleDELETE(request, context) {
  return brandController.permanentDeleteBrand(request, context);
}

export const DELETE = audited(handleDELETE);
