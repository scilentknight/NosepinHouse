import { attributeController } from "@/modules/attribute";
import { audited } from "@/lib/audit";

export async function GET() {
  return attributeController.getAll();
}

async function handlePOST(request) {
  return attributeController.create(request);
}

export const POST = audited(handlePOST);
