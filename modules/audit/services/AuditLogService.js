// Relative imports keep this service loadable by the node:test runner (no path aliases there).
import AppError from "../../../core/errors/AppError.js";

function positiveInt(value, field) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new AppError(`Invalid ${field}.`, 400);
  return n;
}

/** Who changed what in the admin panel. Writing never throws: auditing must not break the action. */
export default class AuditLogService {
  constructor(auditLogRepository) {
    this.repo = auditLogRepository;
  }

  async record({ actorId = null, action, entityType, entityId = null, metadata = null, ip = null }) {
    try {
      await this.repo.create({
        actorId: actorId ? Number(actorId) : null,
        action: String(action).slice(0, 80),
        entityType: String(entityType).slice(0, 40),
        entityId: entityId != null ? String(entityId).slice(0, 64) : null,
        metadata: metadata ?? undefined,
        ip: ip ? String(ip).slice(0, 64) : null,
      });
      return true;
    } catch (error) {
      console.error("[audit] could not record", action, error?.message);
      return false;
    }
  }

  async list({ cursor, limit, entityType, actorId, entityId } = {}) {
    const take = Math.min(100, Math.max(1, Number(limit) || 30));
    if (entityType && !/^[a-z-]{1,40}$/.test(entityType)) throw new AppError("Invalid entity type.", 400);
    const [items, entityTypes] = await Promise.all([
      this.repo.list({
        cursor: positiveInt(cursor, "cursor"),
        take,
        entityType: entityType || null,
        actorId: positiveInt(actorId, "actor"),
        entityId: entityId ? String(entityId).slice(0, 64) : null,
      }),
      this.repo.entityTypes(),
    ]);
    return { items, entityTypes, nextCursor: items.length === take ? items[items.length - 1].id : null };
  }

  purgeOlderThan(days) {
    return this.repo.purgeOlderThan(days);
  }
}
