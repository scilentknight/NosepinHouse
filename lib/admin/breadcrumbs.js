/**
 * Breadcrumb trail for an admin path, e.g. /admin/orders/12 → Dashboard › Orders › Order #12.
 * Pure (unit-tested); labels for top-level sections come from the sidebar's own list.
 */
const SECTION_LABELS = {
  activity: "Activity Log",
  attributes: "Attributes",
  banners: "Home Banners",
  brands: "Brands",
  categories: "Categories",
  coupons: "Coupons",
  customers: "Customers",
  inqueries: "Inquiries",
  "material-rates": "Material Rates",
  materials: "Materials",
  notifications: "Notifications",
  orders: "Orders",
  products: "Products",
  profile: "Your Profile",
  reviews: "Reviews",
  settings: "Settings",
};

const SUB_LABELS = {
  new: "New",
  trash: "Trash",
  email: "Email",
  invoice: "Invoice",
  payment: "Payment",
  shipping: "Shipping",
};

/** "orders" → "Order" for "Order #12"; falls back to the section label. */
const SINGULAR = {
  brands: "Brand",
  categories: "Category",
  coupons: "Coupon",
  customers: "Customer",
  materials: "Material",
  orders: "Order",
  products: "Product",
};

function titleCase(segment) {
  return decodeURIComponent(segment)
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function adminBreadcrumbs(pathname) {
  const segments = String(pathname || "")
    .split("?")[0]
    .split("/")
    .filter(Boolean);
  if (segments[0] !== "admin") return [];

  const crumbs = [{ label: "Dashboard", href: "/admin" }];
  let href = "/admin";
  const [section, ...rest] = segments.slice(1);
  if (!section) return crumbs;

  href += `/${section}`;
  crumbs.push({ label: SECTION_LABELS[section] ?? titleCase(section), href });

  for (const segment of rest) {
    href += `/${segment}`;
    let label;
    if (SUB_LABELS[segment]) label = SUB_LABELS[segment];
    else if (/^\d+$/.test(segment)) label = `${SINGULAR[section] ?? "Item"} #${segment}`;
    else label = titleCase(segment);
    crumbs.push({ label, href });
  }
  return crumbs;
}
