import { randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { Flame, Eye, ShoppingBag, Clock } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { parseSeed, MAX_SEED } from "@/lib/shuffle";
import { HeroCarousel } from "@/components/home/HeroCarousel";
import { CategoryCircles, HeritageProductGrid, TrustStrip } from "@/components/home/HeritageSections";
import WhyNosepin from "@/components/home/WhyNosepin";
import StatsSection from "@/components/home/StatsSection";
import MarqueeBar from "@/components/home/MarqueeBar";
import { GoogleReviews } from "@/components/home/GoogleReviews";
import { ProductRail } from "@/components/home/ProductRail";
import { DiscoverFeed } from "@/components/home/DiscoverFeed";
import { RecommendedForYou } from "@/components/recommendation/RecommendedForYou";
import { recommendationService } from "@/modules/recommendation";
import { discoveryFeedService, FEED_INITIAL_SIZE } from "@/modules/product";

const HERO_BANNER_IMAGE = "/images/hero-banner-img.jpeg";
const RAIL_SIZE = 8;

/**
 * Hero slides: the admin's banner slides when there are any; otherwise one slide per
 * category that has its own photo, so the carousel always shows real collections.
 */
function heroSlides(banners, categories) {
  if (banners.length > 0) return banners;
  const fromCategories = categories
    .filter((c) => c.image)
    .map((c) => ({
      id: `category-${c.id}`,
      eyebrow: "Categories",
      title: c.name,
      subtitle: c.description,
      image: c.image,
      linkUrl: `/jewellery?category=${c.slug}`,
      buttonText: `Shop ${c.name}`,
    }));
  if (fromCategories.length > 0) return fromCategories;
  return [{
    id: "default",
    title: "Jewellery made to be worn",
    subtitle: "Nosepins, earrings, sets and gold from the counter — for everyday, weddings, and the pieces that stay in the family.",
    image: HERO_BANNER_IMAGE,
    linkUrl: "/jewellery",
    buttonText: "See the pieces",
  }];
}

async function getHomeData(seed) {
  const [categories, banners, bridalEdit, feed, newArrivals, trending, mostViewed, bestsellers] = await Promise.all([
    prisma.category.findMany({
      where: {
        status: "ACTIVE",
        deletedAt: null,
        parentCategoryId: null,
        products: { some: { status: "PUBLISHED", deletedAt: null } },
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.homeBannerSlide.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, title: true, subtitle: true, image: true, linkUrl: true, buttonText: true },
    }),
    // "The bridal edit": the latest published pieces from the Bridal Sets category.
    prisma.product.findMany({
      where: { status: "PUBLISHED", deletedAt: null, category: { slug: "bridal-sets" } },
      orderBy: { createdAt: "desc" },
      take: 4,
      select: { id: true, name: true, slug: true, price: true, featuredImage: true },
    }),
    discoveryFeedService.page({ seed, offset: 0, limit: FEED_INITIAL_SIZE }),
    // Algorithmic rows come from the cached recommendation snapshot (no extra queries per row).
    recommendationService.getNewArrivals({ limit: RAIL_SIZE }),
    recommendationService.getTrending({ limit: RAIL_SIZE }),
    recommendationService.getMostViewed({ limit: RAIL_SIZE }),
    recommendationService.getBestsellers({ limit: RAIL_SIZE }),
  ]);
  return { categories, banners, bridalEdit, feed, newArrivals, trending, mostViewed, bestsellers };
}

export default async function HomePage() {
  // Per-session shuffle seed for the Discover grid (cookie is set client-side on first visit).
  const seed = parseSeed((await cookies()).get("nh_feed_seed")?.value) ?? randomInt(1, MAX_SEED);
  const { categories, banners, bridalEdit, feed, newArrivals, trending, mostViewed, bestsellers } = await getHomeData(seed);

  return (<div className="bg-[#f4eee4]">
      <HeroCarousel slides={heroSlides(banners, categories)}/>

      <div className="border-b border-[#e8ddd2] bg-[#fbf6ee]">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-px sm:grid-cols-4">
          {[
            ["Certified", "SGL diamonds, BIS gold"],
            ["Across Nepal", "COD and doorstep delivery"],
            ["The counter", "01-5331582 for sales"],
            ["Returns", "Handled in the shop"],
          ].map(([label, detail]) => (
            <div key={label} className="px-4 py-4 sm:px-6">
              <p className="font-serif text-[#3e1017]">{label}</p>
              <p className="mt-0.5 text-xs text-[#6b5a55]">{detail}</p>
            </div>
          ))}
        </div>
      </div>

      <CategoryCircles categories={categories}/>

      <HeritageProductGrid
        eyebrow="Products"
        title="Bridal sets"
        href="/jewellery?category=bridal-sets"
        products={bridalEdit.map((p) => ({ ...p, price: Number(p.price) }))}
      />

      <TrustStrip />


      <RecommendedForYou />

      <ProductRail
        eyebrow="New products"
        icon={Clock}
        title="New arrivals"
        subtitle="The latest pieces to reach our counter."
        href="/jewellery?sort=newest"
        products={newArrivals}
      />

      <ProductRail
        tone="dark"
        eyebrow="Trending"
        icon={Flame}
        title="Trending now"
        subtitle="Pieces customers are viewing, saving and buying the most right now."
        products={trending}
      />

      <MarqueeBar />

      <ProductRail
        eyebrow="Popular"
        icon={Eye}
        title="Most viewed"
        subtitle="The designs our visitors look at most this month."
        products={mostViewed}
      />

      <ProductRail
        tone="dark"
        eyebrow="Best sellers"
        icon={ShoppingBag}
        title="Most bought"
        subtitle="Our best sellers, ranked by pieces sold."
        products={bestsellers}
      />

      <DiscoverFeed
        seed={seed}
        initialItems={feed.items}
        initialOffset={feed.nextOffset}
        initialHasMore={feed.hasMore}
        total={feed.total}
      />

      <GoogleReviews />
      <WhyNosepin />
      <StatsSection />
    </div>);
}
