import { after } from "next/server";
import { auditLogService } from "@/modules/audit";
import { getCurrentUser } from "@/lib/session";
import { clientIp } from "@/lib/security/RateLimiter";
import { describeAdminRequest, summarizeBody } from "./describe";

/**
 * Wraps an admin route handler so every successful change is written to the audit log: who
 * (signed-in admin), what (action derived from method + path), which record, and which fields.
 * Field values are not stored apart from a short allow-list (see summarizeBody), so passwords,
 * SMTP credentials and other secrets never reach the log. The entry is written after the
 * response is sent and never affects it.
 */
export function audited(handler) {
  return async function auditedHandler(request, context) {
    const isJson = (request.headers.get("content-type") || "").includes("application/json");
    const bodyCopy = isJson ? request.clone() : null;

    const response = await handler(request, context);
    if (!response?.ok) return response;

    const description = describeAdminRequest(request.method, new URL(request.url).pathname);
    if (!description) return response;
    const responseCopy = !description.entityId && request.method === "POST" ? response.clone() : null;

    after(async () => {
      const [actor, body, created] = await Promise.all([
        getCurrentUser().catch(() => null),
        bodyCopy ? bodyCopy.json().catch(() => null) : null,
        responseCopy ? responseCopy.json().catch(() => null) : null,
      ]);
      const createdId = created?.data?.id;
      await auditLogService.record({
        actorId: actor?.id ?? null,
        ...description,
        entityId: description.entityId ?? (Number.isInteger(createdId) ? createdId : null),
        metadata: { method: request.method, status: response.status, ...(summarizeBody(body) ?? {}) },
        ip: clientIp(request),
      });
    });
    return response;
  };
}
