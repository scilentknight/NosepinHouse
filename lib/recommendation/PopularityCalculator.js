const DAY_MS = 86400000;

/**
 * Aggregates the interaction log into per-product popularity signals (pure, no DB access).
 *
 *   trendingScore(i)   = Σ_{e ∈ last windowDays} w(type_e) · 2^(−age_e / trendingHalfLifeDays)
 *                        → recent engagement, with yesterday counting far more than two weeks ago
 *
 *   popularityScore(i) = 1·ln(1+views30d) + 3·ln(1+wishlistCount) + 4·ln(1+cartAdds30d)
 *                        + 5·ln(1+unitsSoldTotal) + ratingAvg_bayes
 *                        → long-run appeal, log-damped so one viral item cannot dominate;
 *                          ratingAvg_bayes = (Σ stars + 3·m) / (n + m), m = 3 (shrinks few ratings
 *                          toward a neutral 3★); it is 0 when the product has no rating at all.
 *
 * The same weights as the recommender's implicit-feedback weights are used.
 */
export class PopularityCalculator {
  constructor(config, { trendingWindowDays = 14, trendingHalfLifeDays = 3, ratingPrior = 3 } = {}) {
    this.weights = config.interactionWeights;
    this.trendingWindowDays = trendingWindowDays;
    this.trendingHalfLifeDays = trendingHalfLifeDays;
    this.ratingPrior = ratingPrior;
  }

  static emptyRow() {
    return {
      viewsTotal: 0,
      views7d: 0,
      views30d: 0,
      wishlistCount: 0,
      cartAdds30d: 0,
      purchases30d: 0,
      unitsSoldTotal: 0,
      ordersTotal: 0,
      ratingAvg: 0,
      ratingCount: 0,
      trendingScore: 0,
      popularityScore: 0,
    };
  }

  /**
   * @param {Array<{productId:number,type:string,at:Date|string}>} events interaction log
   * @param {object} facts authoritative aggregates from the order/wishlist/review tables
   * @param {Map<number,{units:number,orders:number}>} [facts.sales]
   * @param {Map<number,number>} [facts.wishlists]
   * @param {Map<number,{sum:number,count:number}>} [facts.ratings]
   * @returns {Map<number, ReturnType<typeof PopularityCalculator.emptyRow>>}
   */
  compute(events, { sales = new Map(), wishlists = new Map(), ratings = new Map() } = {}, now = Date.now()) {
    const rows = new Map();
    const row = (id) => {
      let r = rows.get(id);
      if (!r) rows.set(id, (r = PopularityCalculator.emptyRow()));
      return r;
    };

    for (const e of events) {
      const ageDays = Math.max(0, (now - new Date(e.at).getTime()) / DAY_MS);
      const r = row(e.productId);
      if (e.type === "VIEW") {
        r.viewsTotal += 1;
        if (ageDays <= 7) r.views7d += 1;
        if (ageDays <= 30) r.views30d += 1;
      } else if (e.type === "CART_ADD" && ageDays <= 30) r.cartAdds30d += 1;
      else if (e.type === "PURCHASE" && ageDays <= 30) r.purchases30d += 1;

      const w = this.weights[e.type] ?? 0;
      if (w > 0 && ageDays <= this.trendingWindowDays) {
        r.trendingScore += w * Math.pow(2, -ageDays / this.trendingHalfLifeDays);
      }
    }

    for (const [id, s] of sales) Object.assign(row(id), { unitsSoldTotal: s.units, ordersTotal: s.orders });
    for (const [id, count] of wishlists) row(id).wishlistCount = count;
    for (const [id, { sum, count }] of ratings) {
      const r = row(id);
      r.ratingCount = count;
      r.ratingAvg = count ? sum / count : 0;
    }

    for (const r of rows.values()) {
      const bayesRating = r.ratingCount
        ? (r.ratingAvg * r.ratingCount + 3 * this.ratingPrior) / (r.ratingCount + this.ratingPrior)
        : 0;
      r.popularityScore =
        1 * Math.log1p(r.views30d) +
        3 * Math.log1p(r.wishlistCount) +
        4 * Math.log1p(r.cartAdds30d) +
        5 * Math.log1p(r.unitsSoldTotal) +
        bayesRating;
      r.trendingScore = Number(r.trendingScore.toFixed(6));
      r.popularityScore = Number(r.popularityScore.toFixed(6));
    }
    return rows;
  }
}

export default PopularityCalculator;
