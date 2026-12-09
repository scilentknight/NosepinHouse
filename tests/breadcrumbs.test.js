import { test } from "node:test";
import assert from "node:assert/strict";
import { adminBreadcrumbs } from "../lib/admin/breadcrumbs.js";

const labels = (path) => adminBreadcrumbs(path).map((c) => c.label);

test("dashboard root", () => {
  assert.deepEqual(adminBreadcrumbs("/admin"), [{ label: "Dashboard", href: "/admin" }]);
});

test("sections, detail ids and sub pages", () => {
  assert.deepEqual(labels("/admin/orders"), ["Dashboard", "Orders"]);
  assert.deepEqual(labels("/admin/orders/12"), ["Dashboard", "Orders", "Order #12"]);
  assert.deepEqual(labels("/admin/products/new"), ["Dashboard", "Products", "New"]);
  assert.deepEqual(labels("/admin/categories/trash"), ["Dashboard", "Categories", "Trash"]);
  assert.deepEqual(labels("/admin/settings/email"), ["Dashboard", "Settings", "Email"]);
  assert.deepEqual(labels("/admin/inqueries"), ["Dashboard", "Inquiries"]);
  assert.deepEqual(labels("/admin/material-rates"), ["Dashboard", "Material Rates"]);
});

test("hrefs build up cumulatively and query strings are ignored", () => {
  assert.deepEqual(
    adminBreadcrumbs("/admin/customers/7?tab=orders").map((c) => c.href),
    ["/admin", "/admin/customers", "/admin/customers/7"],
  );
});

test("unknown segments are title-cased; non-admin paths give nothing", () => {
  assert.deepEqual(labels("/admin/some-new_page"), ["Dashboard", "Some New Page"]);
  assert.deepEqual(adminBreadcrumbs("/account/orders"), []);
  assert.deepEqual(adminBreadcrumbs(undefined), []);
});
