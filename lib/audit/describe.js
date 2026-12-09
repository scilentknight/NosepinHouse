/**
 * Turns an admin API request into an audit entry description. Pure (unit-tested).
 *
 *   POST   /api/admin/products               → product.create
 *   PUT    /api/admin/products/12            → product.update   (entityId 12)
 *   DELETE /api/admin/products/12/permanent  → product.permanent (entityId 12)
 *   PATCH  /api/admin/orders/5/status        → order.status
 *   POST   /api/admin/settings/tax-rates     → setting.tax-rates.create
 */
const METHOD_VERBS = { POST: "create", PUT: "update", PATCH: "update", DELETE: "delete" };

const SINGULAR = {
  "attribute-values": "attribute-value",
  attributes: "attribute",
  banners: "banner",
  brands: "brand",
  categories: "category",
  coupons: "coupon",
  customers: "customer",
  "material-rates": "material-rate",
  materials: "material",
  orders: "order",
  products: "product",
  reviews: "review",
  settings: "setting",
  variants: "variant",
};

/** Body keys whose values are safe and useful to keep; every other key is recorded by name only. */
const VALUE_KEYS = new Set(["status", "isActive", "action", "approved", "isApproved"]);
const MAX_IDS = 50;

const isId = (segment) => /^\d+$/.test(segment);

export function describeAdminRequest(method, pathname) {
  const segments = String(pathname).split("?")[0].split("/").filter(Boolean);
  const start = segments.indexOf("admin");
  const rest = start === -1 ? [] : segments.slice(start + 1);
  if (!rest.length) return null;

  const [section, ...tail] = rest;
  const entityType = SINGULAR[section] ?? section;
  const entityId = tail.find(isId) ?? null;
  const words = tail.filter((s) => !isId(s));
  // Settings are grouped by their sub-section: setting.tax-rates.create, setting.email.update.
  const parts = [entityType, ...words];
  const verb = METHOD_VERBS[method] ?? method.toLowerCase();
  const needsVerb = words.length === 0 || (section === "settings" && words.length === 1);
  const action = (needsVerb ? [...parts, verb] : parts).join(".").slice(0, 80);
  return { action, entityType: entityType.slice(0, 40), entityId };
}

/** Field names from a JSON body, plus the few values in VALUE_KEYS and any bulk `ids`. */
export function summarizeBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const summary = { fields: Object.keys(body).slice(0, 40) };
  for (const key of VALUE_KEYS) {
    const value = body[key];
    if (["string", "number", "boolean"].includes(typeof value)) summary[key] = typeof value === "string" ? value.slice(0, 40) : value;
  }
  if (Array.isArray(body.ids)) {
    summary.ids = body.ids.filter((id) => Number.isInteger(Number(id))).slice(0, MAX_IDS).map(Number);
    if (body.ids.length > MAX_IDS) summary.idCount = body.ids.length;
  }
  return summary;
}
