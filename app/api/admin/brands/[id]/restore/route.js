import { brandController } from "@/modules/brand";
import { audited } from "@/lib/audit";

async function handlePOST(request, context) {
  return brandController.restoreBrand(request, context);
}

export const POST = audited(handlePOST);
