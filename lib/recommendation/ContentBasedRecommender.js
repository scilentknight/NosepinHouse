import { SimilarityCalculator } from "./SimilarityCalculator.js";
import { FeatureExtractor } from "./FeatureExtractor.js";

const plural = (word) => (word.endsWith("s") ? word : `${word}s`);

/**
 * Content-based filtering.
 *  - Item–item:  ContentScore(i, j) = cosine(v_i, v_j)
 *  - User:       profile p_u = Σ_i r(u,i) · v̂_i  (v̂ = unit vector), then
 *                ContentScore(u, j) = cosine(p_u, v_j)
 * New products get vectors immediately, so they are recommendable before anyone interacts.
 */
export class ContentBasedRecommender {
  constructor(config) {
    this.config = config;
    this.extractor = new FeatureExtractor(config.featureWeights);
    this.catalogue = new Map(); // productId -> { vector, norm }
  }

  fit(products) {
    this.catalogue = this.extractor.buildCatalogue(products);
    return this;
  }

  has(productId) {
    return this.catalogue.has(productId);
  }

  similarity(a, b) {
    const x = this.catalogue.get(a);
    const y = this.catalogue.get(b);
    if (!x || !y) return 0;
    return SimilarityCalculator.cosine(x.vector, y.vector, x.norm, y.norm);
  }

  /** Top-K most similar products to `productId` (excluding itself). */
  neighbours(productId, k = this.config.similarityTopK) {
    const source = this.catalogue.get(productId);
    if (!source) return [];
    const out = [];
    for (const [id, entry] of this.catalogue) {
      if (id === productId) continue;
      const score = SimilarityCalculator.cosine(source.vector, entry.vector, source.norm, entry.norm);
      if (score >= this.config.minContentSimilarity) out.push({ productId: id, score });
    }
    out.sort((a, b) => b.score - a.score || a.productId - b.productId);
    return out.slice(0, k);
  }

  /** All-pairs top-K table (used by the precompute job to fill ProductSimilarity). */
  similarityTable(k = this.config.similarityTopK) {
    const table = new Map();
    for (const id of this.catalogue.keys()) table.set(id, this.neighbours(id, k));
    return table;
  }

  /** Weighted centroid of the unit vectors of the items a user interacted with. */
  buildProfile(userRow) {
    const profile = new Map();
    if (!userRow) return profile;
    for (const [productId, weight] of userRow) {
      const entry = this.catalogue.get(productId);
      if (!entry || entry.norm === 0 || weight <= 0) continue;
      SimilarityCalculator.addScaled(profile, entry.vector, weight / entry.norm);
    }
    return profile;
  }

  /** ContentScore(u, j) for each candidate j (cosine ∈ [0,1] for these non-negative vectors). */
  scoreCandidates(profile, candidateIds) {
    const scores = new Map();
    const profileNorm = SimilarityCalculator.norm(profile);
    if (profileNorm === 0) return scores;
    for (const id of candidateIds) {
      const entry = this.catalogue.get(id);
      if (!entry) continue;
      scores.set(id, Math.max(0, SimilarityCalculator.cosine(profile, entry.vector, profileNorm, entry.norm)));
    }
    return scores;
  }

  /** Human-readable reason, using the strongest shared attribute between a source and a candidate. */
  explain(sourceProduct, candidateProduct) {
    if (!sourceProduct || !candidateProduct) return "Matches the style of pieces you like";
    for (const field of ["stoneType", "jewelleryType", "metal", "style", "occasion"]) {
      const a = FeatureExtractor.categoricalValue(sourceProduct, field);
      if (a && a === FeatureExtractor.categoricalValue(candidateProduct, field)) {
        const label = { stoneType: `${a} stones`, jewelleryType: plural(a.replace("-", " ")), metal: `${a.replace("-", " ")} pieces`, style: `${a} styles`, occasion: `${a.replace("-", " ")} jewellery` }[field];
        return `Because you like ${label}`;
      }
    }
    return "Similar design and price";
  }
}

export default ContentBasedRecommender;
