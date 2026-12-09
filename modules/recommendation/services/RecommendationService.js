import AppError from "@/core/errors/AppError";
import {
  ContentBasedRecommender,
  CollaborativeRecommender,
  HybridRecommender,
  InteractionProcessor,
  PopularityCalculator,
  SimilarityCalculator,
} from "@/lib/recommendation";

const DAY_MS = 86400000;
const SNAPSHOT_KEY = "snapshot";
const VIEW_DEDUPE_MS = 10 * 60 * 1000;
const FRESHNESS_HALF_LIFE_DAYS = 30;
const MAX_LIMIT = 24;

/** Events browsers may report directly. Cart, wishlist, purchase and rating events are recorded
 *  server-side by the services that perform those actions, so they cannot be forged. */
const CLIENT_EVENT_TYPES = new Set(["VIEW", "RECOMMENDATION_CLICK"]);
const SERVER_EVENT_TYPES = new Set([
  "VIEW",
  "RECOMMENDATION_CLICK",
  "WISHLIST_ADD",
  "WISHLIST_REMOVE",
  "CART_ADD",
  "CART_REMOVE",
  "PURCHASE",
  "RATING",
]);

const clampLimit = (limit, fallback) => Math.min(MAX_LIMIT, Math.max(1, Number.parseInt(limit, 10) || fallback));

/**
 * Orchestrates the hybrid recommender against the database.
 *
 *  Model snapshot (cached, rebuilt every cacheTtlSeconds or by the refresh job):
 *    catalogue vectors (content), item–item CF table, popularity/trending aggregates.
 *  Per request (live): the visitor's own interaction row and purchased products, so the next
 *    page reflects what they just did without rebuilding the model.
 */
export default class RecommendationService {
  constructor({ repository, config, cache }) {
    this.repository = repository;
    this.config = config;
    this.cache = cache;
    this.interactions = new InteractionProcessor(config);
    this.hybrid = new HybridRecommender(config);
    this.popularityCalculator = new PopularityCalculator(config);
    this.mergedGuests = new Set();
    this.building = null;
  }

  // ---- model snapshot ----------------------------------------------------------------------

  async snapshot() {
    const cached = this.cache.get(SNAPSHOT_KEY);
    if (cached) return cached;
    // Concurrent requests share one build instead of stampeding the database.
    this.building ??= this.buildSnapshot()
      .then((snap) => this.cache.set(SNAPSHOT_KEY, snap, this.config.cacheTtlSeconds * 1000))
      .finally(() => {
        this.building = null;
      });
    return this.building;
  }

  async buildSnapshot() {
    const started = Date.now();
    const [products, events, sales, wishlists, ratings] = await Promise.all([
      this.repository.findCatalogueProducts(),
      this.repository.findInteractionEvents(),
      this.repository.findSalesByProduct(),
      this.repository.findWishlistCounts(),
      this.repository.findRatings(),
    ]);

    const productMap = new Map(products.map((p) => [p.id, p]));
    const { matrix } = this.interactions.buildMatrix(events);
    const content = new ContentBasedRecommender(this.config).fit(products);
    const collaborative = new CollaborativeRecommender(this.config).fit(matrix);
    const popularity = this.popularityCalculator.compute(events, { sales, wishlists, ratings });

    const itemUserCount = new Map();
    for (const row of matrix.values()) for (const id of row.keys()) itemUserCount.set(id, (itemUserCount.get(id) ?? 0) + 1);

    return {
      builtAt: new Date(),
      buildMs: Date.now() - started,
      products,
      productMap,
      eligibleIds: products.filter((p) => p.eligible).map((p) => p.id),
      content,
      collaborative,
      popularity,
      itemUserCount,
      stats: { products: products.length, visitors: matrix.size, events: events.length },
    };
  }

  /** Drops the cached model, e.g. after products, stock or prices change. */
  invalidate() {
    this.cache.clear();
  }

  // ---- visitor context ---------------------------------------------------------------------

  async visitorContext({ userId, sessionId }) {
    if (userId && sessionId) await this.mergeGuestOnce(userId, sessionId);
    const [events, purchased] = await Promise.all([
      this.repository.findVisitorEvents({ userId, sessionId }),
      this.repository.findPurchasedProductIds(userId),
    ]);
    const { matrix } = this.interactions.buildMatrix(events);
    const row = matrix.get("visitor") ?? new Map();
    // Purchases count as the strongest signal even if the PURCHASE event was never logged.
    for (const id of purchased) if (!row.has(id)) row.set(id, Math.log1p(this.config.interactionWeights.PURCHASE));
    return { row, purchased };
  }

  async mergeGuestOnce(userId, sessionId) {
    const key = `${userId}:${sessionId}`;
    if (this.mergedGuests.has(key)) return;
    this.mergedGuests.add(key);
    if (this.mergedGuests.size > 10000) this.mergedGuests.clear();
    await this.repository.mergeGuestInteractions(sessionId, userId).catch(() => {});
  }

  // ---- public recommendation lists ---------------------------------------------------------

  /**
   * Personalised list (homepage "Recommended For You", account page, cart).
   * Cold-start visitors (no history) get the popularity + freshness ranking instead.
   */
  async getPersonalized({ userId = null, sessionId = null, limit = 8, context = "HOME" } = {}) {
    limit = clampLimit(limit, 8);
    const snap = await this.snapshot();
    const { row, purchased } = await this.visitorContext({ userId, sessionId });

    // Never recommend what they bought, or anything they already engaged with on the home list.
    const exclude = new Set([...purchased, ...row.keys()]);
    if (row.size === 0) {
      const result = this.coldStart(snap, { limit, exclude });
      this.log({ userId, sessionId, context, ...result });
      return result.items;
    }

    // Candidate pool: content neighbours of the visitor's strongest items + CF neighbours.
    const seeds = [...row.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([id]) => id);
    const candidates = new Set();
    for (const seed of seeds) for (const n of snap.content.neighbours(seed, 40)) candidates.add(n.productId);
    for (const id of snap.collaborative.candidatesFor(row)) candidates.add(id);
    const pool = [...candidates].filter((id) => snap.productMap.get(id)?.eligible).slice(0, this.config.candidatePoolSize);

    const profile = snap.content.buildProfile(row);
    const ranked = this.hybrid.rank({
      contentScores: snap.content.scoreCandidates(profile, pool),
      collaborativeScores: snap.collaborative.scoreCandidates(row, pool),
      userItemCount: row.size,
      exclude,
      similarity: (a, b) => snap.content.similarity(a, b),
      limit,
    });

    const items = ranked.items.map((item) =>
      this.present(snap, item, ranked, this.reasonForVisitor(snap, item, ranked, seeds)),
    );
    // Small catalogues / narrow tastes: top up with popular items rather than return a short row.
    if (items.length < limit) {
      const seen = new Set([...exclude, ...items.map((i) => i.id)]);
      items.push(...this.coldStart(snap, { limit: limit - items.length, exclude: seen }).items);
    }
    this.log({ userId, sessionId, context, strategy: ranked.strategy, alpha: ranked.alpha, items });
    return items;
  }

  /**
   * Product page "Recommended For You": items like this one (content cosine) blended with items
   * that the same customers engaged with (item–item CF). β grows with how many customers have
   * interacted with the source product, so a brand-new product relies on content alone.
   */
  async getForProduct({ productId, userId = null, sessionId = null, limit = 8 } = {}) {
    limit = clampLimit(limit, 8);
    const id = Number.parseInt(productId, 10);
    if (!Number.isInteger(id) || id <= 0) throw new AppError("A valid product id is required.", 400);

    const snap = await this.snapshot();
    const purchased = await this.repository.findPurchasedProductIds(userId);
    const exclude = new Set([id, ...purchased]);
    if (!snap.content.has(id)) {
      const result = this.coldStart(snap, { limit, exclude });
      this.log({ userId, sessionId, context: "PRODUCT", sourceProductId: id, ...result });
      return result.items;
    }

    const neighbours = snap.content.neighbours(id, this.config.candidatePoolSize).filter((n) => snap.productMap.get(n.productId)?.eligible);
    const contentScores = new Map(neighbours.map((n) => [n.productId, n.score]));
    const cfIds = [...snap.collaborative.neighbours(id).keys()].filter((j) => snap.productMap.get(j)?.eligible);
    const ranked = this.hybrid.rank({
      contentScores,
      collaborativeScores: snap.collaborative.scoreForItem(id, cfIds),
      userItemCount: snap.itemUserCount.get(id) ?? 0,
      exclude,
      similarity: (a, b) => snap.content.similarity(a, b),
      limit,
    });

    const source = snap.productMap.get(id);
    const items = ranked.items.map((item) => {
      const collaborativeLed = ranked.beta * item.collaborative > ranked.alpha * item.content;
      const reason = collaborativeLed
        ? "Customers who viewed this also loved"
        : snap.content.explain(source, snap.productMap.get(item.productId)).replace("Because you like", "More");
      return this.present(snap, item, ranked, reason);
    });
    this.log({ userId, sessionId, context: "PRODUCT", sourceProductId: id, strategy: ranked.strategy, alpha: ranked.alpha, items });
    return items;
  }

  /** Recent momentum (time-decayed engagement over the last 14 days). Empty until there is data. */
  async getTrending({ limit = 8 } = {}) {
    return this.rankByMetric(await this.snapshot(), "trendingScore", clampLimit(limit, 8), "TRENDING", "Trending this week");
  }

  async getMostViewed({ limit = 8 } = {}) {
    return this.rankByMetric(await this.snapshot(), "views30d", clampLimit(limit, 8), "MOST_VIEWED", "Most viewed this month");
  }

  /** "Frequently bought": units sold across completed / in-progress orders. */
  async getBestsellers({ limit = 8 } = {}) {
    return this.rankByMetric(await this.snapshot(), "unitsSoldTotal", clampLimit(limit, 8), "BESTSELLER", "Customer favourite");
  }

  async getNewArrivals({ limit = 8 } = {}) {
    limit = clampLimit(limit, 8);
    const snap = await this.snapshot();
    return snap.products
      .filter((p) => p.eligible)
      .sort((a, b) => b.createdAt - a.createdAt || b.id - a.id)
      .slice(0, limit)
      .map((p) => this.toCard(snap, p, { strategy: "NEW_ARRIVALS", reason: "New arrival", score: null }));
  }

  rankByMetric(snap, metric, limit, strategy, reason) {
    return snap.eligibleIds
      .map((id) => ({ id, value: snap.popularity.get(id)?.[metric] ?? 0 }))
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value || a.id - b.id)
      .slice(0, limit)
      .map((x) => this.toCard(snap, snap.productMap.get(x.id), { strategy, reason, score: x.value }));
  }

  /**
   * Cold start: ColdScore(i) = 0.8 · popularitŷ(i) + 0.2 · freshness(i),
   * freshness(i) = 2^(−ageDays / 30). With no engagement data at all this is simply
   * "newest first"; MMR keeps the list from being six near-identical pieces.
   */
  coldStart(snap, { limit, exclude = new Set() }) {
    const now = Date.now();
    const pop = new Map();
    const fresh = new Map();
    for (const id of snap.eligibleIds) {
      if (exclude.has(id)) continue;
      pop.set(id, snap.popularity.get(id)?.popularityScore ?? 0);
      const ageDays = (now - new Date(snap.productMap.get(id).createdAt).getTime()) / DAY_MS;
      fresh.set(id, Math.pow(2, -Math.max(0, ageDays) / FRESHNESS_HALF_LIFE_DAYS));
    }
    const popN = SimilarityCalculator.maxNormalize(pop);
    const hasSignal = [...pop.values()].some((v) => v > 0);
    const scored = [...pop.keys()]
      .map((id) => ({ productId: id, score: 0.8 * (popN.get(id) ?? 0) + 0.2 * fresh.get(id), content: 0, collaborative: 0 }))
      .sort((a, b) => b.score - a.score || b.productId - a.productId);
    const picked = this.hybrid.diversify(scored, (a, b) => snap.content.similarity(a, b), limit);
    const strategy = hasSignal ? "POPULARITY" : "NEW_ARRIVALS";
    const ranked = { alpha: 1, beta: 0, strategy };
    const reason = hasSignal ? "Popular with our customers" : "Fresh from our workshop";
    return { strategy, alpha: 1, items: picked.map((item) => this.present(snap, item, ranked, reason)) };
  }

  reasonForVisitor(snap, item, ranked, seeds) {
    if (ranked.beta * item.collaborative > ranked.alpha * item.content) return "Customers with similar taste chose this";
    let best = null;
    let bestSim = 0;
    for (const seed of seeds) {
      const sim = snap.content.similarity(seed, item.productId);
      if (sim > bestSim) [best, bestSim] = [seed, sim];
    }
    return snap.content.explain(snap.productMap.get(best), snap.productMap.get(item.productId));
  }

  present(snap, item, ranked, reason) {
    return this.toCard(snap, snap.productMap.get(item.productId), {
      strategy: ranked.strategy,
      reason,
      score: Number(item.score.toFixed(4)),
      scores: { content: Number(item.content.toFixed(4)), collaborative: Number(item.collaborative.toFixed(4)), alpha: ranked.alpha, beta: ranked.beta },
    });
  }

  toCard(snap, product, extra) {
    const pop = snap.popularity.get(product.id);
    return {
      id: product.id,
      name: product.name,
      slug: product.slug,
      price: product.price,
      compareAtPrice: product.compareAtPrice,
      discountPercent: product.discountPercent,
      featuredImage: product.featuredImage,
      colorway: product.colorway,
      stock: product.stock,
      category: product.category,
      rating: pop?.ratingCount ? Number(pop.ratingAvg.toFixed(1)) : null,
      reviewCount: pop?.ratingCount ?? 0,
      ...extra,
    };
  }

  log({ userId, sessionId, context, sourceProductId, strategy, alpha, items }) {
    if (!items?.length) return;
    this.repository
      .logRecommendation({ userId, sessionId, context, sourceProductId, strategy, alpha, productIds: items.map((i) => i.id) })
      .catch((error) => console.warn("[recommendation] log failed:", error?.code ?? error?.message));
  }

  // ---- interaction tracking ----------------------------------------------------------------

  /**
   * Records an interaction. The weight is always decided here (never by the client).
   * @param {{ trusted?: boolean }} opts trusted = called by a server-side service, not a browser
   */
  async trackEvent({ userId = null, sessionId = null, productId, eventType, metadata = null }, { trusted = false } = {}) {
    const id = Number.parseInt(productId, 10);
    if (!Number.isInteger(id) || id <= 0) throw new AppError("A valid product id is required.", 400);
    const type = String(eventType ?? "").toUpperCase();
    const allowed = trusted ? SERVER_EVENT_TYPES : CLIENT_EVENT_TYPES;
    if (!allowed.has(type)) throw new AppError("Unsupported interaction type.", 400);
    if (!userId && !sessionId) return { recorded: false, reason: "anonymous" };

    let weight = this.config.interactionWeights[type] ?? 0;
    if (type === "RATING") {
      const stars = Number(metadata?.rating);
      if (!(stars >= 1 && stars <= 5)) throw new AppError("Rating must be between 1 and 5.", 400);
      weight = stars;
    }

    if (type === "VIEW" || type === "RECOMMENDATION_CLICK") {
      const recent = await this.repository.findRecentInteraction({ userId, sessionId, productId: id, eventType: type, windowMs: VIEW_DEDUPE_MS });
      if (recent) return { recorded: false, duplicate: true };
      if (!trusted && !(await this.repository.productExists(id))) throw new AppError("Product not found.", 404);
    }

    const safeMetadata = metadata && typeof metadata === "object" ? JSON.parse(JSON.stringify(metadata).slice(0, 2000)) : null;
    const row = await this.repository.recordInteraction({ userId, sessionId, productId: id, eventType: type, weight, metadata: safeMetadata });
    return { recorded: true, id: row.id };
  }

  // ---- precompute job ----------------------------------------------------------------------

  /** Rebuilds the model and persists popularity + similarity tables (scheduled job). */
  async refresh() {
    this.invalidate();
    const snap = await this.snapshot();
    const popularityRows = await this.repository.replacePopularity(snap.popularity);
    const similarityRows = await this.repository.replaceSimilarities(snap.content.similarityTable());
    return { ...snap.stats, popularityRows, similarityRows, buildMs: snap.buildMs };
  }

  // ---- analytics (admin) -------------------------------------------------------------------

  /**
   * Real recommendation performance for the admin dashboard. Impressions come from
   * RecommendationLog (products actually returned to a visitor), clicks from
   * RECOMMENDATION_CLICK events, conversions from the same visitor adding that product to the
   * cart or buying it after the click. Rates are null (not 0) when there is no denominator.
   */
  async getAnalytics({ days = 30 } = {}) {
    days = Math.min(365, Math.max(1, Number.parseInt(days, 10) || 30));
    const since = new Date(Date.now() - days * DAY_MS);
    const [byType, logs, funnel, snap] = await Promise.all([
      this.repository.countInteractionsByType(since),
      this.repository.findRecommendationLogs(since),
      this.repository.findClickFunnelEvents(since),
      this.snapshot(),
    ]);

    const impressions = logs.reduce((sum, l) => sum + (Array.isArray(l.productIds) ? l.productIds.length : 0), 0);
    const strategies = {};
    const contexts = {};
    for (const l of logs) {
      strategies[l.strategy] = (strategies[l.strategy] ?? 0) + 1;
      contexts[l.context] = (contexts[l.context] ?? 0) + 1;
    }

    const visitor = (e) => (e.userId ? `u:${e.userId}` : `s:${e.sessionId}`);
    const clicks = new Map(); // visitor|product -> first click time
    const clickCounts = new Map();
    let converted = 0;
    const convertedKeys = new Set();
    for (const e of funnel) {
      const key = `${visitor(e)}|${e.productId}`;
      if (e.eventType === "RECOMMENDATION_CLICK") {
        if (!clicks.has(key)) clicks.set(key, e.createdAt);
        clickCounts.set(e.productId, (clickCounts.get(e.productId) ?? 0) + 1);
      } else if (clicks.has(key) && !convertedKeys.has(key)) {
        convertedKeys.add(key);
        converted += 1;
      }
    }
    const totalClicks = byType.RECOMMENDATION_CLICK ?? 0;
    const topIds = [...clickCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const topProducts = await this.repository.findProductsByIds(topIds.map(([id]) => id));
    const byId = new Map(topProducts.map((p) => [p.id, p]));

    return {
      days,
      interactions: byType,
      totalInteractions: Object.values(byType).reduce((a, b) => a + b, 0),
      impressions,
      recommendationRequests: logs.length,
      clicks: totalClicks,
      clickThroughRate: impressions ? Number(((totalClicks / impressions) * 100).toFixed(2)) : null,
      clickedPairs: clicks.size,
      conversions: converted,
      conversionRate: clicks.size ? Number(((converted / clicks.size) * 100).toFixed(2)) : null,
      strategies,
      contexts,
      topClicked: topIds.map(([id, count]) => ({
        productId: id,
        clicks: count,
        name: byId.get(id)?.name ?? null,
        slug: byId.get(id)?.slug ?? null,
        image: byId.get(id)?.featuredImage ?? null,
      })),
      model: {
        alpha: this.config.alpha,
        beta: this.config.beta,
        interactionWeights: this.config.interactionWeights,
        halfLifeDays: this.config.halfLifeDays,
        builtAt: snap.builtAt,
        buildMs: snap.buildMs,
        ...snap.stats,
      },
    };
  }
}
