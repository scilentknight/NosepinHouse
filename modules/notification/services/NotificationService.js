// Relative imports keep this service loadable by the node:test runner (no path aliases there).
import AppError from "../../../core/errors/AppError.js";
import { NOTIFICATION_TYPES, NOTIFICATION_CATEGORIES, categoryOf } from "../../../lib/notifications/categories.js";

const TYPES = new Set(NOTIFICATION_TYPES);
const MAX_IDS = 100;

export { NOTIFICATION_CATEGORIES };

/** Internal links only: a notification can never send someone to another site. */
function safeLink(link) {
  if (typeof link !== "string") return null;
  return link.startsWith("/") && !link.startsWith("//") ? link.slice(0, 255) : null;
}

function positiveInt(value, field) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new AppError(`Invalid ${field}.`, 400);
  return n;
}

export default class NotificationService {
  constructor(notificationRepository) {
    this.repo = notificationRepository;
  }

  normalize(payload) {
    const type = TYPES.has(payload.type) ? payload.type : "GENERAL";
    return {
      type,
      title: String(payload.title ?? "").slice(0, 150),
      message: String(payload.message ?? "").slice(0, 500),
      link: safeLink(payload.link),
      entityType: payload.entityType ?? null,
      entityId: payload.entityId != null ? String(payload.entityId) : null,
      dedupeKey: payload.dedupeKey ? String(payload.dedupeKey).slice(0, 150) : null,
    };
  }

  /** Notify a single customer/admin. Never throws: notifications must not break business flows. */
  async notifyUser(userId, payload) {
    try {
      return await this.repo.createForUsers([Number(userId)], this.normalize(payload));
    } catch (error) {
      console.error("[notification] notifyUser failed:", error?.message);
      return 0;
    }
  }

  /** Fan out to every active admin. Same dedupeKey => at most one notification per admin. */
  async notifyAdmins(payload) {
    try {
      const adminIds = await this.repo.findAdminIds();
      return await this.repo.createForUsers(adminIds, this.normalize(payload));
    } catch (error) {
      console.error("[notification] notifyAdmins failed:", error?.message);
      return 0;
    }
  }

  categoryTypes(category) {
    if (!category || category === "all") return null;
    const entry = NOTIFICATION_CATEGORIES[category];
    if (!entry) throw new AppError("Unknown notification category.", 400);
    return entry.types;
  }

  present(n) {
    return { ...n, category: categoryOf(n.type) };
  }

  /** Unread totals overall and per category (tab badges). */
  async unreadSummary(userId) {
    const rows = await this.repo.unreadByType(userId);
    const byCategory = Object.fromEntries(Object.keys(NOTIFICATION_CATEGORIES).map((k) => [k, 0]));
    let total = 0;
    for (const { type, count } of rows) {
      byCategory[categoryOf(type)] += count;
      total += count;
    }
    return { unread: total, unreadByCategory: byCategory };
  }

  async list(userId, { cursor, limit, unreadOnly = false, category } = {}) {
    const take = Math.min(50, Math.max(1, Number(limit) || 20));
    const types = this.categoryTypes(category);
    const [items, summary, latestId] = await Promise.all([
      this.repo.list(userId, { cursor: positiveInt(cursor, "cursor"), take, unreadOnly, types }),
      this.unreadSummary(userId),
      this.repo.latestId(userId),
    ]);
    return {
      items: items.map((n) => this.present(n)),
      ...summary,
      latestId,
      nextCursor: items.length === take ? items[items.length - 1].id : null,
    };
  }

  /** Cheap poll: unread counts + anything newer than the client's last seen id. */
  async poll(userId, after) {
    const afterId = positiveInt(after, "after") ?? 0;
    const [summary, items] = await Promise.all([
      this.unreadSummary(userId),
      afterId > 0 ? this.repo.findNewerThan(userId, afterId) : Promise.resolve([]),
    ]);
    const latestId = items[0]?.id ?? (await this.repo.latestId(userId));
    return { ...summary, items: items.map((n) => this.present(n)), latestId };
  }

  /** Mark the given ids, or everything (optionally one category) when ids is omitted. */
  async markRead(userId, { ids = null, category = null } = {}) {
    let list = null;
    if (ids != null) {
      if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_IDS) {
        throw new AppError(`Send between 1 and ${MAX_IDS} notification ids.`, 400);
      }
      list = ids.map((id) => positiveInt(id, "notification id"));
    }
    const { count } = await this.repo.markRead(userId, { ids: list, types: list ? null : this.categoryTypes(category) });
    return { updated: count, ...(await this.unreadSummary(userId)) };
  }
}
