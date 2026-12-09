import { materialController } from "@/modules/material";
import { audited } from "@/lib/audit";

export async function GET(request, context) {
  return materialController.getMaterialById(request, context);
}

async function handlePUT(request, context) {
  return materialController.updateMaterial(request, context);
}

async function handleDELETE(request, context) {
  return materialController.deleteMaterial(request, context);
}

export const PUT = audited(handlePUT);
export const DELETE = audited(handleDELETE);
