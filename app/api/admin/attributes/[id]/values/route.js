import { attributeController } from "@/modules/attribute";
import { audited } from "@/lib/audit";

async function handlePOST(request, context) {
  return attributeController.createValue(request, context);
}

export const POST = audited(handlePOST);
