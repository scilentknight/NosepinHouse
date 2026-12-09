import { orderController } from "@/modules/order";
import { audited } from "@/lib/audit";

async function handlePATCH(request, { params }) {
  const { id: rawId } = await params;
  return orderController.adminProcessReturn(request, Number(rawId));
}

export const PATCH = audited(handlePATCH);
