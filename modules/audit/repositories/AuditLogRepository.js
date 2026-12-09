import { prisma } from "@/lib/prisma";

export default class AuditLogRepository {
  constructor(db = prisma) {
    this.db = db;
  }

  create(entry) {
    return this.db.auditLog.create({ data: entry, select: { id: true } });
  }

  /** Newest first, keyset-paginated by id. */
  list({ cursor = null, take = 30, entityType = null, actorId = null, entityId = null } = {}) {
    return this.db.auditLog.findMany({
      where: {
        ...(entityType ? { entityType } : {}),
        ...(actorId ? { actorId } : {}),
        ...(entityId ? { entityId } : {}),
        ...(cursor ? { id: { lt: cursor } } : {}),
      },
      orderBy: { id: "desc" },
      take,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        metadata: true,
        ip: true,
        createdAt: true,
        actor: { select: { id: true, name: true, email: true } },
      },
    });
  }

  async entityTypes() {
    const rows = await this.db.auditLog.groupBy({ by: ["entityType"], _count: { _all: true }, orderBy: { entityType: "asc" } });
    return rows.map((r) => ({ entityType: r.entityType, count: r._count._all }));
  }

  purgeOlderThan(days) {
    const cutoff = new Date(Date.now() - days * 86400000);
    return this.db.auditLog.deleteMany({ where: { createdAt: { lt: cutoff } } });
  }
}
