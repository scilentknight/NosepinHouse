import { ok, handleApiError } from "@/lib/api";
import { requireAdmin } from "@/lib/session";

export default class AuditLogController {
  constructor(auditLogService) {
    this.auditLogService = auditLogService;
  }

  /** GET /api/admin/audit-logs?cursor=&limit=&entityType=&actorId=&entityId= (admins only). */
  async list(request) {
    try {
      await requireAdmin();
      const p = new URL(request.url).searchParams;
      const data = await this.auditLogService.list({
        cursor: p.get("cursor"),
        limit: p.get("limit"),
        entityType: p.get("entityType"),
        actorId: p.get("actorId"),
        entityId: p.get("entityId"),
      });
      const response = ok(data);
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    } catch (error) {
      return handleApiError(error);
    }
  }
}
