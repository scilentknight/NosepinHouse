import { prisma } from "@/lib/prisma";

const LIST_SELECT = {
  id: true,
  type: true,
  title: true,
  message: true,
  link: true,
  entityType: true,
  entityId: true,
  read: true,
  readAt: true,
  createdAt: true,
};

/** Every query is scoped by userId: a user can only ever see or change their own notifications. */
export default class NotificationRepository {
  constructor(db = prisma) {
    this.db = db;
  }

  async findAdminIds() {
    const admins = await this.db.user.findMany({
      where: { role: "ADMIN", isActive: true },
      select: { id: true },
    });
    return admins.map((a) => a.id);
  }

  /**
   * Inserts one row per recipient. skipDuplicates + the (userId, dedupeKey) unique index make
   * repeated triggers (job re-runs, retried requests) idempotent.
   */
  async createForUsers(userIds, payload) {
    if (!userIds.length) return 0;
    const { count } = await this.db.notification.createMany({
      data: userIds.map((userId) => ({ userId, ...payload })),
      skipDuplicates: true,
    });
    return count;
  }

  /** Newest first, keyset-paginated by id (stable while new rows arrive). */
  list(userId, { cursor = null, take = 20, unreadOnly = false, types = null } = {}) {
    return this.db.notification.findMany({
      where: {
        userId,
        ...(unreadOnly ? { read: false } : {}),
        ...(types ? { type: { in: types } } : {}),
        ...(cursor ? { id: { lt: cursor } } : {}),
      },
      orderBy: { id: "desc" },
      take,
      select: LIST_SELECT,
    });
  }

  countUnread(userId) {
    return this.db.notification.count({ where: { userId, read: false } });
  }

  /** Unread count per notification type, for the category tab badges. */
  async unreadByType(userId) {
    const rows = await this.db.notification.groupBy({
      by: ["type"],
      where: { userId, read: false },
      _count: { _all: true },
    });
    return rows.map((r) => ({ type: r.type, count: r._count._all }));
  }

  latestId(userId) {
    return this.db.notification
      .findFirst({ where: { userId }, orderBy: { id: "desc" }, select: { id: true } })
      .then((n) => n?.id ?? 0);
  }

  findNewerThan(userId, afterId, take = 20) {
    return this.db.notification.findMany({
      where: { userId, id: { gt: afterId } },
      orderBy: { id: "desc" },
      take,
      select: LIST_SELECT,
    });
  }

  /** ids = null marks everything (optionally only within `types`). */
  markRead(userId, { ids = null, types = null } = {}) {
    return this.db.notification.updateMany({
      where: {
        userId,
        read: false,
        ...(ids ? { id: { in: ids } } : {}),
        ...(types ? { type: { in: types } } : {}),
      },
      data: { read: true, readAt: new Date() },
    });
  }

  purgeOld(days) {
    const cutoff = new Date(Date.now() - days * 86400 * 1000);
    return this.db.notification.deleteMany({ where: { read: true, createdAt: { lt: cutoff } } });
  }
}
