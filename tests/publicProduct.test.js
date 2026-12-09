import { test } from "node:test";
import assert from "node:assert/strict";
import { toPublicProduct, toPublicProductSummary } from "../modules/product/presenters/publicProduct.js";

const product = {
  id: 1,
  name: "Paisley Bangle Set",
  price: 33850,
  costPrice: 21960,
  markupType: "PERCENT",
  markupValue: 30,
  lowStockAlert: 5,
  labourCharge: 1200,
  makingCharge: 800,
  otherCharge: 0,
  stock: 18,
  fullDescription: "Long text",
  category: { id: 2, name: "Bangles", slug: "bangles", parentCategoryId: null, image: "/c.jpg", createdAt: "x", metaKeywords: "k" },
  brand: { id: 1, name: "Nosepin House", slug: "nosepin-house", logo: null, createdAt: "x" },
  variants: [{ id: 9, price: 100, costPrice: 60, lowStockAlert: 2, stock: 3 }],
};

test("confidential cost and markup fields never leave the API", () => {
  const out = toPublicProduct(product);
  for (const key of ["costPrice", "markupType", "markupValue", "lowStockAlert"]) assert.ok(!(key in out), key);
  assert.ok(!("costPrice" in out.variants[0]));
  assert.ok(!("lowStockAlert" in out.variants[0]));
  assert.ok(!JSON.stringify(out).includes("21960"));
});

test("customer-facing price breakdown and stock stay", () => {
  const out = toPublicProduct(product);
  assert.equal(out.price, 33850);
  assert.equal(out.labourCharge, 1200);
  assert.equal(out.makingCharge, 800);
  assert.equal(out.stock, 18);
  assert.equal(out.variants[0].stock, 3);
});

test("nested category and brand are trimmed; summaries drop the long description", () => {
  const out = toPublicProductSummary(product);
  assert.deepEqual(out.category, { id: 2, name: "Bangles", slug: "bangles", parentCategoryId: null, image: "/c.jpg" });
  assert.deepEqual(out.brand, { id: 1, name: "Nosepin House", slug: "nosepin-house", logo: null });
  assert.ok(!("fullDescription" in out));
  assert.equal(toPublicProduct(product).fullDescription, "Long text");
  assert.equal(toPublicProduct(null), null);
  assert.equal(product.costPrice, 21960, "input is not mutated");
});
