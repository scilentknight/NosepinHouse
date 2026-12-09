import { prisma } from "@/lib/prisma";
import { invalidateAfter, onCatalogueChanged } from "@/lib/cache/invalidation";
import ProductRepository from "./repositories/ProductRepository";
import ProductVariantRepository from "./repositories/ProductVariantRepository";
import ProductService from "./services/ProductService";
import ProductVariantService from "./services/ProductVariantService";
import ProductController from "./controllers/ProductController";
import DiscoveryFeedService from "./services/DiscoveryFeedService";
import ProductVariantController from "./controllers/ProductVariantController";

// Repository Layer
export const productRepository = new ProductRepository(prisma);
export const productVariantRepository = new ProductVariantRepository(prisma);

// Service Layer
export const productService = new ProductService(productRepository);
export const productVariantService = new ProductVariantService(
  productVariantRepository,
  productRepository
);

export const discoveryFeedService = new DiscoveryFeedService(prisma);
export { FEED_INITIAL_SIZE, FEED_PAGE_SIZE } from "./services/DiscoveryFeedService";

// Any catalogue mutation refreshes storefront caches and the recommendation model.
const onProductsChanged = () => {
  discoveryFeedService.invalidate();
  onCatalogueChanged();
};
invalidateAfter(productService, ["createProduct", "updateProduct", "deleteProduct", "duplicateProduct", "restoreProduct", "handleBulkAction"], onProductsChanged);

invalidateAfter(productVariantService, ["createVariant", "generateVariants", "bulkUpdateOrAction", "updateVariant", "deleteVariant", "restoreVariant"], onProductsChanged);

// Controller Layer
export const productController = new ProductController(productService);
export const productVariantController = new ProductVariantController(productVariantService);

// Class Exports
export {
  ProductRepository,
  ProductVariantRepository,
  ProductService,
  ProductVariantService,
  ProductController,
  ProductVariantController,
};
