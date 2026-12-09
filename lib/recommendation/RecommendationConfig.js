/**
 * All recommender tunables in one immutable object. Values come from environment variables
 * (see lib/config/env.js) with the defaults documented in docs/HYBRID_RECOMMENDATION_ALGORITHM.md.
 */
export const DEFAULT_RECOMMENDATION_CONFIG = Object.freeze({
  // HybridScore(u,i) = α·Content(u,i) + β·Collaborative(u,i), β = 1 − α
  alpha: 0.4,

  // Implicit-feedback weights per interaction type. RATING uses the star value (1–5) itself.
  interactionWeights: Object.freeze({
    VIEW: 1,
    WISHLIST_ADD: 3,
    CART_ADD: 4,
    PURCHASE: 5,
    RECOMMENDATION_CLICK: 1.5,
  }),

  // Older interactions count less: weight × 2^(−ageDays / halfLifeDays)
  halfLifeDays: 45,

  // Feature-group weights for the content vector (each group is L2-normalised first,
  // so these are the relative importance of each group in the cosine).
  featureWeights: Object.freeze({
    jewelleryType: 3.0,
    category: 2.0,
    metal: 2.0,
    stoneType: 1.8,
    style: 1.5,
    occasion: 1.2,
    brand: 0.5,
    price: 1.5,
    text: 1.5,
  }),

  // Collaborative filtering confidence: β is scaled by min(1, |items of u| / cfFullConfidenceItems)
  // so a user with one view does not get a full-weight collaborative score.
  cfFullConfidenceItems: 5,
  // Minimum co-interacting users before an item–item CF similarity is trusted.
  cfMinCoUsers: 1,
  // Shrinkage toward 0 for item pairs supported by few users: sim × n/(n + shrink).
  cfShrinkage: 2,

  similarityTopK: 20,      // neighbours stored per product
  candidatePoolSize: 200,  // max candidates scored per request
  diversityLambda: 0.75,   // MMR: λ·relevance − (1−λ)·max similarity to already picked
  minContentSimilarity: 0.05,
  cacheTtlSeconds: 300,
});

export function buildRecommendationConfig(overrides = {}) {
  const merged = {
    ...DEFAULT_RECOMMENDATION_CONFIG,
    ...overrides,
    interactionWeights: { ...DEFAULT_RECOMMENDATION_CONFIG.interactionWeights, ...(overrides.interactionWeights ?? {}) },
    featureWeights: { ...DEFAULT_RECOMMENDATION_CONFIG.featureWeights, ...(overrides.featureWeights ?? {}) },
  };
  merged.alpha = Math.min(1, Math.max(0, Number(merged.alpha)));
  merged.beta = Number((1 - merged.alpha).toFixed(10));
  return Object.freeze(merged);
}

export default buildRecommendationConfig;
