import { materialController } from "@/modules/material";
import { audited } from "@/lib/audit";

/** Today's FENEGOSIDA gold and silver rates, converted to each material's unit (admin only). */
export async function GET() {
  return materialController.getMarketRates();
}

async function handlePOST() {
  return materialController.applyMarketRates();
}

export const POST = audited(handlePOST);
