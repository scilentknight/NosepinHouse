"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";

const AUTO_ADVANCE_MS = 6000;

/** "Heirlooms for the big day" → ["Heirlooms for the big", "day"]: the last word is set in gold. */
function splitTitle(title) {
  const words = title.trim().split(/\s+/);
  if (words.length < 2) return [title, ""];
  return [words.slice(0, -1).join(" "), words[words.length - 1]];
}

/**
 * Split hero carousel (Heritage Maroon): copy on a maroon panel, photo beside it.
 * Each slide: { id, eyebrow?, title, subtitle?, image, linkUrl?, buttonText? }.
 * Auto-advances unless the visitor prefers reduced motion, hovers, or focuses inside.
 */
export function HeroCarousel({ slides }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;

  useEffect(() => {
    if (count <= 1 || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), AUTO_ADVANCE_MS);
    return () => clearInterval(timer);
  }, [count, paused]);

  if (count === 0) return null;

  const goTo = (i) => setIndex(((i % count) + count) % count);
  const current = slides[index] ?? slides[0];
  const [lead, accent] = splitTitle(current.title || "Jewellery made to be worn");

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured collections"
      className="bg-primary-500 text-[#fbf6ee]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false);
      }}
    >
      <div className="mx-auto grid max-w-7xl lg:grid-cols-2">
        {/* Photo — first on mobile; on desktop it fills the right half, as in the Heritage design. */}
        <div className="relative h-[340px] overflow-hidden bg-primary-600 sm:h-[460px] lg:order-2 lg:h-[560px]">
          {slides.map((slide, i) => (
            <div
              key={slide.id}
              aria-hidden={i !== index}
              className={`absolute inset-0 transition-opacity duration-700 ease-out ${i === index ? "opacity-100" : "opacity-0"}`}
            >
              <Image
                src={slide.image}
                alt={slide.title || "NOSEPIN jewellery"}
                fill
                preload={i === 0}
                sizes="(min-width: 1280px) 640px, (min-width: 1024px) 50vw, 100vw"
                className="object-cover object-[center_25%]"
              />
            </div>
          ))}
        </div>

        {/* Copy */}
        <div className="flex flex-col justify-center gap-4 px-5 py-8 sm:px-8 lg:order-1 lg:px-12 lg:py-12" aria-live={paused ? "polite" : "off"}>
          <div className="flex flex-col gap-4">
            <p className="text-[11px] font-semibold text-secondary-300">
              {current.eyebrow || "NOSEPIN HOUSE · Kathmandu"}
            </p>
            <h1 className="font-serif text-4xl font-medium leading-[1.05] sm:text-5xl lg:text-6xl">
              {lead}
              {accent && (
                <>
                  {" "}
                  <span className="text-secondary-300">{accent}</span>
                </>
              )}
            </h1>
            {current.subtitle && (
              <p className="max-w-md text-sm leading-relaxed text-secondary-100 sm:text-base">{current.subtitle}</p>
            )}
            <div className="mt-1 flex flex-wrap gap-3">
              <Link
                href={current.linkUrl || "/jewellery"}
                className="bg-secondary-500 px-6 py-3 text-xs font-semibold text-[#2a1a17] transition-colors hover:bg-secondary-400"
              >
                {current.buttonText || "See the pieces"}
              </Link>
              <Link
                href="/jewellery"
                className="border border-secondary-300 px-6 py-3 text-xs font-medium text-[#fbf6ee] transition-colors hover:bg-white/10"
              >
                All jewellery
              </Link>
            </div>
          </div>

          {count > 1 && (
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                onClick={() => goTo(index - 1)}
                aria-label="Previous slide"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-secondary-300/60 text-[#fbf6ee] transition-colors hover:bg-white/10"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-1.5">
                {slides.map((slide, i) => (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => goTo(i)}
                    aria-label={`Go to slide ${i + 1} of ${count}`}
                    aria-current={i === index ? "true" : undefined}
                    className="flex h-6 items-center"
                  >
                    <span className={`block h-0.5 rounded-full w-8 origin-left transition-[transform,background-color] duration-200 ${i === index ? "bg-secondary-300" : "scale-x-50 bg-white/35"}`} />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => goTo(index + 1)}
                aria-label="Next slide"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-secondary-300/60 text-[#fbf6ee] transition-colors hover:bg-white/10"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
