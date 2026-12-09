"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { ProductCard } from "@/components/product/ProductCard";
import { SectionHeader } from "./SectionHeader";

const PAGE_SIZE = 8;

/**
 * Homepage "Discover" grid: the first 20 products are rendered on the server; "Load more" adds 8
 * at a time from /api/products/feed with the same session seed, so the order is random per
 * session but stable while browsing, with no duplicates. The button disappears at the end.
 */
export function DiscoverFeed({ seed, initialItems, initialHasMore, initialOffset, total }) {
  const [items, setItems] = useState(initialItems);
  const [offset, setOffset] = useState(initialOffset);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [status, setStatus] = useState("idle");
  const firstNewRef = useRef(null);
  const pendingFocus = useRef(false);

  // Keep the same order for the rest of this browser session (session cookie, no expiry).
  useEffect(() => {
    if (!document.cookie.split("; ").some((c) => c === `nh_feed_seed=${seed}`)) {
      document.cookie = `nh_feed_seed=${seed}; path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    }
  }, [seed]);

  useEffect(() => {
    if (pendingFocus.current && firstNewRef.current) {
      pendingFocus.current = false;
      firstNewRef.current.querySelector("a")?.focus({ preventScroll: true });
    }
  }, [items]);

  async function loadMore() {
    if (status === "loading") return;
    setStatus("loading");
    try {
      const res = await fetch(`/api/products/feed?seed=${seed}&offset=${offset}&limit=${PAGE_SIZE}`);
      if (!res.ok) throw new Error(String(res.status));
      const { data } = await res.json();
      const known = new Set(items.map((p) => p.id));
      pendingFocus.current = true;
      setItems((prev) => [...prev, ...data.items.filter((p) => !known.has(p.id))]);
      setOffset(data.nextOffset);
      setHasMore(data.hasMore);
      setStatus("idle");
    } catch {
      setStatus("error");
    }
  }

  if (!items.length) return null;
  const firstNewIndex = items.length - PAGE_SIZE;

  return (
    <section aria-labelledby="discover-heading" className="w-full border-t border-[#e8ddd2] bg-[#f4eee4] py-8 sm:py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          id="discover-heading"
          eyebrow="All products"
          title="You may also like"
          subtitle="A fresh mix from the whole collection on every visit."
          href="/jewellery"
          linkLabel="Shop with filters"
        />

        <ul className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
          {items.map((product, index) => (
            <li key={product.id} ref={index === firstNewIndex && items.length > initialItems.length ? firstNewRef : undefined} className="flex">
              <ProductCard product={product} className="h-full w-full rounded-xl border border-[#e8ddd2] bg-white transition-shadow duration-300 hover:shadow-md" />
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-col items-center gap-3">
          <p className="text-xs text-[#6b5a55]" aria-live="polite">
            Showing {items.length} of {total} pieces
          </p>
          {status === "error" && (
            <p role="alert" className="text-sm text-rose-700">
              Couldn&apos;t load more pieces. Please try again.
            </p>
          )}
          {hasMore && (
            <button
              type="button"
              onClick={loadMore}
              disabled={status === "loading"}
              className="inline-flex min-h-11 items-center gap-2 border border-[#5b1a23] px-8 py-3 text-xs font-medium text-[#5b1a23] transition-colors hover:bg-[#5b1a23] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5b1a23] disabled:cursor-wait disabled:opacity-70"
            >
              {status === "loading" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {status === "loading" ? "Loading" : "Load more"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export default DiscoverFeed;
