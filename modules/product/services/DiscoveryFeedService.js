import { prisma } from "@/lib/prisma";
import { seededShuffle } from "@/lib/shuffle";

export const FEED_INITIAL_SIZE = 20;
export const FEED_PAGE_SIZE = 8;
const ID_LIST_TTL_MS = 60 * 1000;

const CARD_SELECT = {
  id: true,
  name: true,
  slug: true,
  price: true,
  compareAtPrice: true,
  discountPercent: true,
  featuredImage: true,
  colorway: true,
  stock: true,
  category: { select: { id: true, name: true, slug: true } },
};

/**
 * Homepage "Discover" feed: every published product exactly once, in a per-session random order.
 *
 * Only the id list (two small columns) is read and cached; it is shuffled in memory with the
 * session seed (Fisher–Yates + mulberry32), then just the requested page of products is loaded
 * by primary key. In-stock pieces come first, sold-out ones after them.
 */
export default class DiscoveryFeedService {
  constructor(db = prisma) {
    this.db = db;
    this.idCache = null;
  }

  invalidate() {
    this.idCache = null;
  }

  async orderedIds() {
    if (this.idCache && this.idCache.expiresAt > Date.now()) return this.idCache.value;
    const rows = await this.db.product.findMany({
      where: { status: "PUBLISHED", deletedAt: null },
      select: { id: true, stock: true },
      orderBy: { id: "asc" },
    });
    const value = {
      inStock: rows.filter((r) => r.stock > 0).map((r) => r.id),
      soldOut: rows.filter((r) => r.stock <= 0).map((r) => r.id),
    };
    this.idCache = { value, expiresAt: Date.now() + ID_LIST_TTL_MS };
    return value;
  }

  async page({ seed, offset = 0, limit = FEED_PAGE_SIZE }) {
    const { inStock, soldOut } = await this.orderedIds();
    // Separate seeds for the two groups keep each order stable even if one group changes size.
    const order = [...seededShuffle(inStock, seed), ...seededShuffle(soldOut, seed ^ 0x5bd1e995)];
    const ids = order.slice(offset, offset + limit);
    const [products, ratings] = await Promise.all([
      ids.length ? this.db.product.findMany({ where: { id: { in: ids } }, select: CARD_SELECT }) : [],
      ids.length
        ? this.db.review.groupBy({ by: ["productId"], where: { productId: { in: ids }, status: "APPROVED" }, _avg: { rating: true }, _count: { _all: true } })
        : [],
    ]);
    const byId = new Map(products.map((p) => [p.id, p]));
    const ratingById = new Map(ratings.map((r) => [r.productId, r]));
    const items = ids
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((p) => {
        const r = ratingById.get(p.id);
        return {
          ...p,
          price: Number(p.price),
          compareAtPrice: p.compareAtPrice != null ? Number(p.compareAtPrice) : null,
          rating: r?._avg.rating ? Math.round(r._avg.rating * 10) / 10 : null,
          reviewCount: r?._count._all ?? 0,
        };
      });
    const nextOffset = offset + ids.length;
    return { items, total: order.length, nextOffset, hasMore: nextOffset < order.length };
  }
}
