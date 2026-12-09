"use client";

import { ProductCard } from "@/components/product/ProductCard";
import { trackRecommendationClick } from "./ProductViewTracker";

/**
 * Product grid for algorithm-driven rows. A click on a card is recorded as a
 * RECOMMENDATION_CLICK (with the strategy that produced it) for CTR / conversion analytics.
 */
export function TrackedProductGrid({ products, showReasons = false, priorityCount = 0 }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
      {products.map((product, index) => (
        <div
          key={product.id}
          className="flex flex-col"
          onClickCapture={() => product.strategy && trackRecommendationClick(product.id, product.strategy)}
        >
          {showReasons && product.reason && (
            <p className="mb-1.5 truncate rounded bg-[#5b1a23]/5 px-2 py-0.5 text-[11px] font-medium text-[#5b1a23]" title={product.reason}>
              {product.reason}
            </p>
          )}
          <ProductCard
            product={product}
            priority={index < priorityCount}
            className="h-full rounded-xl border border-[#e8ddd2] bg-white transition-shadow duration-300 hover:shadow-md"
          />
        </div>
      ))}
    </div>
  );
}

export default TrackedProductGrid;
