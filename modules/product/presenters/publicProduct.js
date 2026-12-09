/**
 * What the public storefront API may reveal about a product. Cost prices and markup settings
 * would let anyone work out the store's margins, and stock-alert thresholds are internal, so
 * they are removed here. Labour, making and other charges stay: the product page shows them
 * to customers as part of the price breakdown. Pure (unit-tested).
 */
const INTERNAL_PRODUCT_FIELDS = ["costPrice", "markupType", "markupValue", "lowStockAlert", "deletedAt"];
const INTERNAL_VARIANT_FIELDS = ["costPrice", "lowStockAlert", "deletedAt"];

function omit(object, keys) {
  const copy = { ...object };
  for (const key of keys) delete copy[key];
  return copy;
}

const slimCategory = (c) =>
  c ? { id: c.id, name: c.name, slug: c.slug, parentCategoryId: c.parentCategoryId ?? null, image: c.image ?? null } : c;
const slimBrand = (b) => (b ? { id: b.id, name: b.name, slug: b.slug, logo: b.logo ?? null } : b);

/** Full public view (product detail). */
export function toPublicProduct(product) {
  if (!product) return product;
  const out = omit(product, INTERNAL_PRODUCT_FIELDS);
  if ("category" in out) out.category = slimCategory(out.category);
  if ("brand" in out) out.brand = slimBrand(out.brand);
  if (Array.isArray(out.variants)) out.variants = out.variants.map((v) => omit(v, INTERNAL_VARIANT_FIELDS));
  return out;
}

/** Listing view: as above, minus the long description that list screens never show. */
export function toPublicProductSummary(product) {
  if (!product) return product;
  const { fullDescription: _fullDescription, ...rest } = toPublicProduct(product);
  return rest;
}

export const INTERNAL_FIELDS = { product: INTERNAL_PRODUCT_FIELDS, variant: INTERNAL_VARIANT_FIELDS };
