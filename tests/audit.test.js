import { test } from "node:test";
import assert from "node:assert/strict";
import { describeAdminRequest, summarizeBody } from "../lib/audit/describe.js";
import AuditLogService from "../modules/audit/services/AuditLogService.js";

const d = (method, path) => describeAdminRequest(method, path);

test("actions derive from method and path", () => {
  assert.deepEqual(d("POST", "/api/admin/products"), { action: "product.create", entityType: "product", entityId: null });
  assert.deepEqual(d("PUT", "/api/admin/products/12"), { action: "product.update", entityType: "product", entityId: "12" });
  assert.deepEqual(d("DELETE", "/api/admin/products/12"), { action: "product.delete", entityType: "product", entityId: "12" });
  assert.equal(d("DELETE", "/api/admin/products/12/permanent").action, "product.permanent");
  assert.equal(d("POST", "/api/admin/categories/4/restore").action, "category.restore");
  assert.equal(d("PATCH", "/api/admin/orders/5/status").action, "order.status");
  assert.equal(d("POST", "/api/admin/brands/bulk").action, "brand.bulk");
  assert.equal(d("PATCH", "/api/admin/customers/9").action, "customer.update");
});

test("settings are grouped by sub-section", () => {
  assert.equal(d("POST", "/api/admin/settings/tax-rates").action, "setting.tax-rates.create");
  assert.equal(d("PUT", "/api/admin/settings/tax-rates/3").action, "setting.tax-rates.update");
  assert.equal(d("PUT", "/api/admin/settings/email").action, "setting.email.update");
  assert.equal(d("POST", "/api/admin/settings/email/test").action, "setting.email.test");
});

test("non-admin paths are ignored", () => {
  assert.equal(d("POST", "/api/cart"), null);
  assert.equal(d("POST", "/api/admin"), null);
});

test("bodies keep field names, never secret values", () => {
  const summary = summarizeBody({ host: "smtp.gmail.com", password: "app-password-123", status: "SHIPPED", isActive: false });
  assert.deepEqual(summary.fields, ["host", "password", "status", "isActive"]);
  assert.equal(summary.status, "SHIPPED");
  assert.equal(summary.isActive, false);
  assert.ok(!JSON.stringify(summary).includes("app-password-123"));
  assert.ok(!JSON.stringify(summary).includes("smtp.gmail.com"));
});

test("bulk ids are kept, capped and counted", () => {
  const ids = Array.from({ length: 60 }, (_, i) => i + 1);
  const summary = summarizeBody({ action: "delete", ids });
  assert.equal(summary.action, "delete");
  assert.equal(summary.ids.length, 50);
  assert.equal(summary.idCount, 60);
  assert.equal(summarizeBody(null), null);
  assert.equal(summarizeBody([1, 2]), null);
});

test("record never throws; list validates filters", async () => {
  const original = console.error;
  console.error = () => {};
  const failing = new AuditLogService({ create: async () => { throw new Error("db down"); } });
  assert.equal(await failing.record({ action: "x", entityType: "y" }), false);
  console.error = original;

  const svc = new AuditLogService({ list: async () => [], entityTypes: async () => [] });
  await assert.rejects(svc.list({ entityType: "DROP TABLE" }), { statusCode: 400 });
  await assert.rejects(svc.list({ cursor: "0" }), { statusCode: 400 });
  assert.deepEqual(await svc.list({ entityType: "product" }), { items: [], entityTypes: [], nextCursor: null });
});
