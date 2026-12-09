import { materialController } from "@/modules/material";
import { audited } from "@/lib/audit";

export async function GET(request) {
  return materialController.getMaterialRates(request);
}

async function handlePOST(request) {
  return materialController.createBaseRate(request);
}

export const POST = audited(handlePOST);
