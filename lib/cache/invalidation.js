import { revalidateTag } from "next/cache";
import { recommendationService } from "@/modules/recommendation";

/** Cache tags used by cached storefront reads ("use cache" + cacheTag). */
export const CACHE_TAGS = Object.freeze({
  products: "products",
  categories: "categories",
  homepage: "homepage",
});

function safeRevalidate(tag) {
  try {
    revalidateTag(tag, "max");
  } catch {
    // Outside a request (scripts, jobs) there is no cache to revalidate.
  }
}

/** Products, prices, stock or categories changed: refresh storefront caches and the recommender. */
export function onCatalogueChanged() {
  recommendationService.invalidate();
  safeRevalidate(CACHE_TAGS.products);
  safeRevalidate(CACHE_TAGS.homepage);
}

export function onCategoriesChanged() {
  safeRevalidate(CACHE_TAGS.categories);
  onCatalogueChanged();
}

/**
 * Wraps the given async methods of a service instance so a successful call triggers `after`.
 * Keeps cache invalidation out of the business logic and impossible to forget per method.
 */
export function invalidateAfter(service, methods, after) {
  for (const name of methods) {
    const original = service[name];
    if (typeof original !== "function") throw new Error(`invalidateAfter: ${name} is not a method`);
    service[name] = async function wrapped(...args) {
      const result = await original.apply(this, args);
      after();
      return result;
    };
  }
  return service;
}
