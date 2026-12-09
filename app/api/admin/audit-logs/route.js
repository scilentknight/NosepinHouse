import { auditLogController } from "@/modules/audit";

export const dynamic = "force-dynamic";

export async function GET(request) {
  return auditLogController.list(request);
}
