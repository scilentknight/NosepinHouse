import { attributeController } from "@/modules/attribute";
import { audited } from "@/lib/audit";

async function handlePUT(request, context) {
  return attributeController.update(request, context);
}

async function handleDELETE(request, context) {
  return attributeController.delete(request, context);
}

export const PUT = audited(handlePUT);
export const DELETE = audited(handleDELETE);
