import { brandController } from "@/modules/brand";
import { audited } from "@/lib/audit";

async function handlePOST(request) {
  return brandController.handleBulkAction(request);
}

export const POST = audited(handlePOST);
