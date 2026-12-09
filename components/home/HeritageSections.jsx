import Link from "next/link";
import Image from "next/image";
import { formatPrice } from "@/lib/format";

/* Homepage sections from the Heritage Maroon design (Option A). Server components. */

function CenteredHeading({ eyebrow, title, id }) {
  return (
    <div className="mb-6 text-center sm:mb-8">
      <p className="text-xs font-semibold text-secondary-600">{eyebrow}</p>
      <h2 id={id} className="mt-1 font-serif text-3xl font-semibold text-primary-500 sm:text-4xl">{title}</h2>
    </div>
  );
}

/** Round category images with a sand ring, as in the design. */
export function CategoryCircles({ categories }) {
  const items = categories.filter((c) => c.image);
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="occasion-heading" className="bg-[#fbf6ee] py-8 sm:py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <CenteredHeading id="occasion-heading" eyebrow="Categories" title="Shop by category" />
        <div className="grid grid-cols-3 gap-4 sm:gap-6 md:grid-cols-6">
          {items.map((c) => (
            <Link key={c.id} href={`/jewellery?category=${c.slug}`} className="group text-center">
              <span className="relative block aspect-square overflow-hidden rounded-full border-[3px] border-secondary-100 transition-colors group-hover:border-secondary-400">
                <Image src={c.image} alt="" fill sizes="(min-width: 768px) 180px, 30vw" className="object-cover transition-transform duration-500" />
              </span>
              <span className="mt-2 block text-sm font-medium text-[#2a1a17] sm:text-base">{c.name}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Four-up product grid: white cards, serif names, maroon prices. */
export function HeritageProductGrid({ eyebrow, title, href, products }) {
  if (!products?.length) return null;
  return (
    <section aria-labelledby="heritage-grid-heading" className="bg-[#fbf6ee] py-8 sm:py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-6">
          <div>
            {eyebrow && <p className="text-xs font-semibold text-secondary-600">{eyebrow}</p>}
            <h2 id="heritage-grid-heading" className="mt-1 font-serif text-3xl font-semibold text-primary-500 sm:text-4xl">{title}</h2>
          </div>
          {href && (
            <Link href={href} className="border-b border-primary-500 text-xs font-semibold text-primary-500 hover:text-primary-700">
              View all
            </Link>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
          {products.map((p) => {
            const image = p.featuredImage ?? p.image;
            return (
              <Link key={p.id} href={`/product/${p.slug}`} className="group flex flex-col border border-[#eadfd0] bg-white">
                <span className="relative block aspect-[4/5] overflow-hidden bg-secondary-100">
                  {image && (
                    <Image src={image} alt={p.name} fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover transition-transform duration-500" />
                  )}
                </span>
                <span className="flex flex-1 flex-col px-3 pb-4 pt-3 sm:px-4">
                  <span className="line-clamp-2 font-serif text-lg font-semibold leading-snug text-[#2a1a17] sm:text-[22px]">{p.name}</span>
                  <span className="mt-1 font-semibold text-primary-500">{formatPrice(p.price)}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}

const PROMISES = [
  ["SGL certified", "Natural diamonds, tested and certified."],
  ["Free shipping", "Delivered all over Nepal."],
  ["Pay your way", "Cash on delivery or eSewa."],
];

/** Sand band with three store promises. */
export function TrustStrip() {
  return (
    <section aria-label="Our promise" className="bg-secondary-100 py-8 sm:py-10">
      <div className="mx-auto grid max-w-7xl gap-6 px-4 text-center sm:grid-cols-3 sm:px-6 lg:px-8">
        {PROMISES.map(([title, text]) => (
          <div key={title}>
            <p className="font-serif text-2xl font-semibold text-primary-500">{title}</p>
            <p className="mt-1 text-sm text-[#6b5a55]">{text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
