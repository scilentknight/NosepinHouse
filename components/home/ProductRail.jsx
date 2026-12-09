import { SectionHeader } from "./SectionHeader";
import { TrackedProductGrid } from "@/components/recommendation/TrackedProductGrid";

/** Server-rendered homepage row. Renders nothing when there is no real data for it. */
export function ProductRail({ products, tone = "light", showReasons = false, ...header }) {
  if (!products?.length) return null;
  const headingId = `rail-${header.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <section aria-labelledby={headingId} className={`w-full border-t border-[#e8ddd2] py-8 sm:py-12 ${tone === "light" ? "bg-[#fbf6ee]" : "bg-[#f4eee4]"}`}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader id={headingId} {...header} />
        <TrackedProductGrid products={products} showReasons={showReasons} />
      </div>
    </section>
  );
}

export default ProductRail;
