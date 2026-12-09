import { prisma } from "@/lib/prisma";

const DAY_MS = 86400000;

/** Orders in these states are real sales (cancelled / returned ones are not). */
const SOLD_STATUSES = ["PROCESSING", "SHIPPED", "DELIVERED"];

/** Product columns needed for both feature extraction and product cards (no heavy relations). */
const PRODUCT_SELECT = {
  id: true,
  name: true,
  slug: true,
  shortDescription: true,
  price: true,
  compareAtPrice: true,
  discountPercent: true,
  featuredImage: true,
  colorway: true,
  stock: true,
  stockStatus: true,
  categoryId: true,
  brandId: true,
  jewelleryType: true,
  metal: true,
  stoneType: true,
  style: true,
  occasion: true,
  tags: true,
  createdAt: true,
  category: { select: { id: true, name: true, slug: true } },
};

/** Products the model learns from: every live catalogue item (out-of-stock ones still describe taste). */
const CATALOGUE_WHERE = { status: "PUBLISHED", deletedAt: null };

/** Only these may ever be recommended: published, not deleted and actually purchasable. */
export function isRecommendable(product) {
  return product.stock > 0 && product.stockStatus !== "OUT_OF_STOCK";
}

export default class RecommendationRepository {
  async findCatalogueProducts() {
    const rows = await prisma.product.findMany({ where: CATALOGUE_WHERE, select: PRODUCT_SELECT });
    return rows.map((p) => ({
      ...p,
      price: Number(p.price),
      compareAtPrice: p.compareAtPrice != null ? Number(p.compareAtPrice) : null,
      eligible: isRecommendable(p),
    }));
  }

  static toEvent(r) {
    const userKey = r.userId ? `u:${r.userId}` : r.sessionId ? `s:${r.sessionId}` : null;
    if (!userKey) return null;
    return {
      userKey,
      productId: r.productId,
      type: r.eventType,
      rating: r.eventType === "RATING" ? r.weight : undefined,
      at: r.createdAt,
    };
  }

  /**
   * Interaction log for the model, newest `lookbackDays` only (older events have decayed to
   * near-zero weight anyway: 2^(−365/45) ≈ 0.0004). userKey is "u:<id>" or "s:<sessionId>".
   */
  async findInteractionEvents(lookbackDays = 365) {
    const rows = await prisma.productInteraction.findMany({
      where: { createdAt: { gte: new Date(Date.now() - lookbackDays * DAY_MS) } },
      select: { userId: true, sessionId: true, productId: true, eventType: true, weight: true, createdAt: true },
    });
    return rows.map(RecommendationRepository.toEvent).filter(Boolean);
  }

  /**
   * One visitor's own history, read live on every request so a click or cart-add changes the
   * next recommendation immediately, while the (expensive) model snapshot stays cached.
   * Events are keyed to a single "visitor" key so account + guest-session history merge.
   */
  async findVisitorEvents({ userId, sessionId }, lookbackDays = 365) {
    const owners = [];
    if (userId) owners.push({ userId });
    if (sessionId) owners.push({ sessionId, userId: null });
    if (!owners.length) return [];
    const rows = await prisma.productInteraction.findMany({
      where: { OR: owners, createdAt: { gte: new Date(Date.now() - lookbackDays * DAY_MS) } },
      select: { productId: true, eventType: true, weight: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 2000,
    });
    return rows.map((r) => ({
      userKey: "visitor",
      productId: r.productId,
      type: r.eventType,
      rating: r.eventType === "RATING" ? r.weight : undefined,
      at: r.createdAt,
    }));
  }

  async findPurchasedProductIds(userId) {
    if (!userId) return new Set();
    const rows = await prisma.orderItem.findMany({
      where: { productId: { not: null }, order: { userId, status: { in: SOLD_STATUSES } } },
      select: { productId: true },
      distinct: ["productId"],
    });
    return new Set(rows.map((r) => r.productId));
  }

  async findSalesByProduct() {
    const rows = await prisma.orderItem.groupBy({
      by: ["productId"],
      where: { productId: { not: null }, order: { status: { in: SOLD_STATUSES } } },
      _sum: { quantity: true },
      _count: { orderId: true },
    });
    return new Map(rows.map((r) => [r.productId, { units: r._sum.quantity ?? 0, orders: r._count.orderId }]));
  }

  async findWishlistCounts() {
    const rows = await prisma.wishlistItem.groupBy({ by: ["productId"], _count: { _all: true } });
    return new Map(rows.map((r) => [r.productId, r._count._all]));
  }

  async findRatings() {
    const rows = await prisma.review.groupBy({
      by: ["productId"],
      where: { status: "APPROVED" },
      _sum: { rating: true },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.productId, { sum: r._sum.rating ?? 0, count: r._count._all }]));
  }

  async recordInteraction({ userId, sessionId, productId, eventType, weight, metadata }) {
    return prisma.productInteraction.create({
      data: {
        userId: userId ?? null,
        sessionId: sessionId ?? null,
        productId,
        eventType,
        weight,
        metadata: metadata ?? undefined,
      },
      select: { id: true },
    });
  }

  async productExists(productId) {
    const row = await prisma.product.findFirst({ where: { id: productId, deletedAt: null }, select: { id: true } });
    return Boolean(row);
  }

  async findRecentInteraction({ userId, sessionId, productId, eventType, windowMs }) {
    const owners = [];
    if (userId) owners.push({ userId });
    if (sessionId) owners.push({ sessionId });
    if (!owners.length) return null;
    return prisma.productInteraction.findFirst({
      where: { productId, eventType, createdAt: { gte: new Date(Date.now() - windowMs) }, OR: owners },
      select: { id: true },
    });
  }

  /** Attaches a guest's anonymous history to the account once they sign in. */
  async mergeGuestInteractions(sessionId, userId) {
    const result = await prisma.productInteraction.updateMany({
      where: { sessionId, userId: null },
      data: { userId },
    });
    return result.count;
  }

  async logRecommendation({ userId, sessionId, context, sourceProductId, strategy, alpha, productIds }) {
    return prisma.recommendationLog.create({
      data: {
        userId: userId ?? null,
        sessionId: sessionId ?? null,
        context,
        sourceProductId: sourceProductId ?? null,
        strategy,
        alpha,
        productIds,
      },
      select: { id: true },
    });
  }

  /** Persists precomputed popularity rows (job output). */
  async replacePopularity(rows) {
    const data = [...rows].map(([productId, r]) => ({ productId, ...r }));
    await prisma.$transaction([
      prisma.productPopularity.deleteMany({}),
      ...(data.length ? [prisma.productPopularity.createMany({ data })] : []),
    ]);
    return data.length;
  }

  /** Persists the top-K content similarity table (job output). */
  async replaceSimilarities(table) {
    const data = [];
    for (const [productId, neighbours] of table) {
      for (const n of neighbours) data.push({ productId, similarProductId: n.productId, score: Number(n.score.toFixed(6)) });
    }
    const chunks = [];
    for (let i = 0; i < data.length; i += 1000) chunks.push(data.slice(i, i + 1000));
    await prisma.$transaction([
      prisma.productSimilarity.deleteMany({}),
      ...chunks.map((chunk) => prisma.productSimilarity.createMany({ data: chunk })),
    ]);
    return data.length;
  }

  // ---- analytics -------------------------------------------------------------------------

  async countInteractionsByType(since) {
    const rows = await prisma.productInteraction.groupBy({
      by: ["eventType"],
      where: { createdAt: { gte: since } },
      _count: { _all: true },
    });
    return Object.fromEntries(rows.map((r) => [r.eventType, r._count._all]));
  }

  async findRecommendationLogs(since) {
    return prisma.recommendationLog.findMany({
      where: { createdAt: { gte: since } },
      select: { context: true, strategy: true, alpha: true, productIds: true },
    });
  }

  /** Recommendation clicks plus the same visitor's later cart/purchase events (for conversion). */
  async findClickFunnelEvents(since) {
    return prisma.productInteraction.findMany({
      where: { createdAt: { gte: since }, eventType: { in: ["RECOMMENDATION_CLICK", "CART_ADD", "PURCHASE"] } },
      select: { userId: true, sessionId: true, productId: true, eventType: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
  }

  async findProductsByIds(ids) {
    if (!ids.length) return [];
    return prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, slug: true, featuredImage: true } });
  }
}
