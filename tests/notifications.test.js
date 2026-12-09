import { test } from "node:test";
import assert from "node:assert/strict";
import NotificationService from "../modules/notification/services/NotificationService.js";
import { categoryOf, NOTIFICATION_CATEGORIES, NOTIFICATION_TYPES } from "../lib/notifications/categories.js";
import { timeAgo } from "../lib/format.js";

/** In-memory stand-in for NotificationRepository (same method contract, userId-scoped). */
class FakeRepo {
  constructor(rows = []) {
    this.rows = rows;
    this.nextId = rows.length + 1;
  }
  async findAdminIds() {
    return [1, 2];
  }
  async createForUsers(userIds, payload) {
    let count = 0;
    for (const userId of userIds) {
      if (payload.dedupeKey && this.rows.some((r) => r.userId === userId && r.dedupeKey === payload.dedupeKey)) continue;
      this.rows.push({ id: this.nextId++, userId, read: false, createdAt: new Date(), ...payload });
      count += 1;
    }
    return count;
  }
  async list(userId, { cursor, take, unreadOnly, types }) {
    return this.rows
      .filter((r) => r.userId === userId && (!unreadOnly || !r.read) && (!types || types.includes(r.type)) && (!cursor || r.id < cursor))
      .sort((a, b) => b.id - a.id)
      .slice(0, take);
  }
  async unreadByType(userId) {
    const counts = {};
    for (const r of this.rows) if (r.userId === userId && !r.read) counts[r.type] = (counts[r.type] ?? 0) + 1;
    return Object.entries(counts).map(([type, count]) => ({ type, count }));
  }
  async latestId(userId) {
    return Math.max(0, ...this.rows.filter((r) => r.userId === userId).map((r) => r.id));
  }
  async findNewerThan(userId, afterId) {
    return this.rows.filter((r) => r.userId === userId && r.id > afterId).sort((a, b) => b.id - a.id);
  }
  async markRead(userId, { ids, types }) {
    let count = 0;
    for (const r of this.rows) {
      if (r.userId === userId && !r.read && (!ids || ids.includes(r.id)) && (!types || types.includes(r.type))) {
        r.read = true;
        count += 1;
      }
    }
    return { count };
  }
}

const quiet = () => {
  const original = console.error;
  console.error = () => {};
  return () => (console.error = original);
};

test("every notification type belongs to exactly one category", () => {
  const all = Object.values(NOTIFICATION_CATEGORIES).flatMap((c) => c.types);
  assert.deepEqual([...all].sort(), [...NOTIFICATION_TYPES].sort());
  assert.equal(new Set(all).size, all.length);
  assert.equal(categoryOf("PAYMENT_FAILED"), "payments");
  assert.equal(categoryOf("NOT_A_TYPE"), "system");
});

test("normalize keeps internal links only and falls back to GENERAL", () => {
  const svc = new NotificationService(new FakeRepo());
  assert.equal(svc.normalize({ link: "/admin/orders/5" }).link, "/admin/orders/5");
  assert.equal(svc.normalize({ link: "https://evil.example" }).link, null);
  assert.equal(svc.normalize({ link: "//evil.example" }).link, null);
  assert.equal(svc.normalize({ type: "BOGUS" }).type, "GENERAL");
});

test("notifyAdmins fans out once per admin and dedupes repeats", async () => {
  const repo = new FakeRepo();
  const svc = new NotificationService(repo);
  assert.equal(await svc.notifyAdmins({ type: "ORDER_NEW", message: "x", dedupeKey: "order-new:1" }), 2);
  assert.equal(await svc.notifyAdmins({ type: "ORDER_NEW", message: "x", dedupeKey: "order-new:1" }), 0);
  assert.equal(repo.rows.length, 2);
});

test("notify never throws when the repository fails", async () => {
  const restore = quiet();
  const svc = new NotificationService({ findAdminIds: async () => { throw new Error("db down"); } });
  assert.equal(await svc.notifyAdmins({ message: "x" }), 0);
  restore();
});

test("list reports unread per category and paginates by cursor", async () => {
  const repo = new FakeRepo();
  const svc = new NotificationService(repo);
  for (const type of ["ORDER_NEW", "ORDER_NEW", "STOCK_LOW", "PAYMENT_RECEIVED"]) await svc.notifyUser(1, { type, message: type });
  await svc.notifyUser(2, { type: "ORDER_NEW", message: "someone else" });

  const first = await svc.list(1, { limit: 3 });
  assert.equal(first.items.length, 3);
  assert.equal(first.unread, 4);
  assert.deepEqual(first.unreadByCategory, { orders: 2, payments: 1, inventory: 1, customers: 0, system: 0 });
  assert.equal(first.items[0].category, "payments");
  const second = await svc.list(1, { limit: 3, cursor: first.nextCursor });
  assert.equal(second.items.length, 1);
  assert.equal(second.nextCursor, null);

  const orders = await svc.list(1, { category: "orders" });
  assert.ok(orders.items.every((n) => n.category === "orders"));
});

test("list and poll reject bad input", async () => {
  const svc = new NotificationService(new FakeRepo());
  await assert.rejects(svc.list(1, { category: "nope" }), { statusCode: 400 });
  await assert.rejects(svc.list(1, { cursor: "abc" }), { statusCode: 400 });
  await assert.rejects(svc.poll(1, "-4"), { statusCode: 400 });
});

test("poll returns only newer items", async () => {
  const repo = new FakeRepo();
  const svc = new NotificationService(repo);
  await svc.notifyUser(1, { message: "a" });
  const { latestId } = await svc.poll(1, null);
  await svc.notifyUser(1, { message: "b" });
  const next = await svc.poll(1, String(latestId));
  assert.deepEqual(next.items.map((n) => n.message), ["b"]);
  assert.equal(next.unread, 2);
});

test("markRead by ids, by category and all; never touches other users", async () => {
  const repo = new FakeRepo();
  const svc = new NotificationService(repo);
  for (const type of ["ORDER_NEW", "STOCK_LOW", "STOCK_OUT"]) await svc.notifyUser(1, { type, message: type });
  await svc.notifyUser(2, { type: "ORDER_NEW", message: "other" });

  let res = await svc.markRead(1, { ids: [1] });
  assert.equal(res.updated, 1);
  res = await svc.markRead(1, { ids: [4] }); // belongs to user 2
  assert.equal(res.updated, 0);
  res = await svc.markRead(1, { category: "inventory" });
  assert.equal(res.updated, 2);
  assert.equal(res.unread, 0);
  assert.equal(repo.rows.find((r) => r.userId === 2).read, false);

  await assert.rejects(svc.markRead(1, { ids: [] }), { statusCode: 400 });
  await assert.rejects(svc.markRead(1, { ids: ["x"] }), { statusCode: 400 });
  await assert.rejects(svc.markRead(1, { ids: Array.from({ length: 101 }, (_, i) => i + 1) }), { statusCode: 400 });
});

test("timeAgo buckets", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  assert.equal(timeAgo(new Date(now - 10_000), now), "just now");
  assert.equal(timeAgo(new Date(now - 3_570_000), now), "59m ago");
  assert.equal(timeAgo(new Date(now - 2 * 3600_000), now), "2h ago");
  assert.equal(timeAgo(new Date(now - 3 * 86400_000), now), "3d ago");
  assert.match(timeAgo(new Date(now - 30 * 86400_000), now), /2026/);
});
