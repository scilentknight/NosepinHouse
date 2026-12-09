"use client";

import { useEffect, useState } from "react";
import { SectionHeader } from "@/components/home/SectionHeader";
import { TrackedProductGrid } from "./TrackedProductGrid";
import { getOrCreateSessionId } from "./ProductViewTracker";

/**
 * Personalised hybrid recommendations (per visitor, so fetched client-side and never cached
 * publicly). Shows a skeleton while loading and nothing at all if there is nothing to show.
 */
export function RecommendedForYou({
  title = "Recommended for you",
  subtitle = "Picked from the pieces you've explored and what customers with similar taste love.",
  limit = 8,
  context = "HOME",
}) {
  const [products, setProducts] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const sid = getOrCreateSessionId();
    fetch(`/api/recommendations/personalized?limit=${limit}&context=${context}`, {
      headers: sid ? { "x-session-id": sid } : {},
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((json) => !cancelled && setProducts(Array.isArray(json.data) ? json.data : []))
      .catch(() => !cancelled && setProducts([]));
    return () => {
      cancelled = true;
    };
  }, [limit, context]);

  if (products && products.length === 0) return null;

  return (
    <section aria-labelledby="recommended-heading" aria-busy={products === null} className="w-full border-t border-[#e8ddd2] bg-[#fbf6ee] py-8 sm:py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader id="recommended-heading" eyebrow="For you" title={title} subtitle={subtitle} href="/jewellery" linkLabel="Explore all" />
        {products === null ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4" aria-hidden>
            {Array.from({ length: Math.min(limit, 8) }).map((_, i) => (
              <div key={i} className="animate-pulse rounded-xl border border-[#e8ddd2] bg-white p-3">
                <div className="aspect-square w-full rounded-lg bg-[#efe6da]" />
                <div className="mt-4 h-4 w-3/4 rounded bg-[#efe6da]" />
                <div className="mt-2 h-4 w-1/2 rounded bg-[#efe6da]" />
              </div>
            ))}
          </div>
        ) : (
          <TrackedProductGrid products={products} showReasons />
        )}
      </div>
    </section>
  );
}

export default RecommendedForYou;
