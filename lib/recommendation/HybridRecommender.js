import { SimilarityCalculator } from "./SimilarityCalculator.js";

/**
 * Weighted hybrid:
 *
 *   HybridScore(u, i) = α_eff · Ĉ(u, i) + β_eff · ĈF(u, i)
 *
 *   Ĉ, ĈF   component scores max-normalised over the candidate set to [0, 1]
 *           (both raw scores are already in [0,1]; the rescale puts them on the same scale,
 *            because averaged CF scores are typically much smaller than cosine scores)
 *   β_eff   = β · confidence(u),  confidence(u) = min(1, |I(u)| / cfFullConfidenceItems),
 *             and 0 when collaborative filtering produced no evidence (cold start)
 *   α_eff   = 1 − β_eff          (so α_eff + β_eff = 1 always)
 *
 * The ranked list is then re-ordered with Maximal Marginal Relevance (MMR) for diversity:
 *   next = argmax_i  λ·Hybrid(i) − (1 − λ)·max_{j ∈ picked} sim(i, j)
 */
export class HybridRecommender {
  constructor(config) {
    this.config = config;
  }

  effectiveWeights({ hasCollaborativeEvidence, userItemCount }) {
    const confidence = hasCollaborativeEvidence ? Math.min(1, userItemCount / this.config.cfFullConfidenceItems) : 0;
    const beta = this.config.beta * confidence;
    return { alpha: 1 - beta, beta };
  }

  /** Pure scoring step (exported for unit tests and the worked example in the docs). */
  static combine(contentScore, collaborativeScore, alpha, beta) {
    return alpha * contentScore + beta * collaborativeScore;
  }

  /**
   * @param {object} p
   * @param {Map<number, number>} p.contentScores  raw content scores for candidates
   * @param {Map<number, number>} p.collaborativeScores raw CF scores for candidates
   * @param {number} p.userItemCount  |I(u)|, number of distinct items the user interacted with
   * @param {Set<number>} [p.exclude] items never to return (purchased, current product, unavailable)
   * @param {(a:number,b:number)=>number} [p.similarity] item–item similarity for MMR diversity
   * @param {number} p.limit
   * @returns {{ items: Array<{productId, score, content, collaborative}>, alpha, beta, strategy }}
   */
  rank({ contentScores, collaborativeScores, userItemCount = 0, exclude = new Set(), similarity, limit }) {
    const content = SimilarityCalculator.maxNormalize(contentScores);
    const collaborative = SimilarityCalculator.maxNormalize(collaborativeScores);
    const { alpha, beta } = this.effectiveWeights({
      hasCollaborativeEvidence: collaborativeScores.size > 0,
      userItemCount,
    });

    const candidates = new Set([...content.keys(), ...collaborative.keys()]);
    const scored = [];
    for (const id of candidates) {
      if (exclude.has(id)) continue;
      const c = content.get(id) ?? 0;
      const cf = collaborative.get(id) ?? 0;
      const score = HybridRecommender.combine(c, cf, alpha, beta);
      if (score > 0) scored.push({ productId: id, score, content: c, collaborative: cf });
    }
    scored.sort((a, b) => b.score - a.score || a.productId - b.productId);

    const items = similarity ? this.diversify(scored, similarity, limit) : scored.slice(0, limit);
    const strategy = beta === 0 ? "CONTENT_BASED" : alpha === 0 ? "COLLABORATIVE" : "HYBRID";
    return { items, alpha, beta, strategy };
  }

  /** Greedy MMR re-ranking over the top of the list. Scores are kept; only the order changes. */
  diversify(scored, similarity, limit) {
    const lambda = this.config.diversityLambda;
    const pool = scored.slice(0, Math.max(limit * 4, limit));
    const picked = [];
    while (picked.length < limit && pool.length) {
      let bestIndex = 0;
      let bestValue = -Infinity;
      for (let i = 0; i < pool.length; i++) {
        let maxSim = 0;
        for (const p of picked) maxSim = Math.max(maxSim, similarity(pool[i].productId, p.productId));
        const value = lambda * pool[i].score - (1 - lambda) * maxSim;
        if (value > bestValue) {
          bestValue = value;
          bestIndex = i;
        }
      }
      picked.push(pool.splice(bestIndex, 1)[0]);
    }
    return picked;
  }
}

export default HybridRecommender;
