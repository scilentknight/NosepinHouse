import { materialController } from "@/modules/material";
import { audited } from "@/lib/audit";

export async function GET() {
  return materialController.getMaterials();
}

async function handlePOST(request) {
  return materialController.createMaterial(request);
}

export const POST = audited(handlePOST);
