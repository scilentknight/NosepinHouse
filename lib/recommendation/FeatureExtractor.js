import { SimilarityCalculator } from "./SimilarityCalculator.js";

const STOP_WORDS = new Set(
  "a an and are as at be by for from has in is it its of on or that the this to was with your you our we made piece pieces every designed design finished free counter cleaning certified hallmarked".split(" "),
);

const CATEGORICAL_FIELDS = ["jewelleryType", "category", "metal", "stoneType", "style", "occasion", "brand"];

export function tokenize(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/<[^>]*>/g, " ")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((t) => t.length > 2 && !STOP_WORDS.has(t) && !/^\d+$/.test(t));
}

/**
 * Turns products into numeric feature vectors for cosine similarity.
 *
 * Vector layout (sparse Map), one block per feature group, each block L2-normalised and then
 * multiplied by its group weight (RecommendationConfig.featureWeights):
 *   - categorical one-hot:  "metal=gold", "style=bridal", …            (value 1 before weighting)
 *   - price:                "price:cos", "price:sin" — the log-price is min–max scaled to z∈[0,1]
 *                            and encoded as the angle θ = z·π/2, so the price block's cosine
 *                            between two products is cos(π/2·|z₁−z₂|): 1 for equal prices,
 *                            0 for the cheapest vs. the most expensive item.
 *   - text TF-IDF:          "t:kundan", "t:jhumka", … over name + short description + tags
 */
export class FeatureExtractor {
  constructor(featureWeights) {
    this.weights = featureWeights;
    this.idf = new Map();
    this.priceRange = { min: 0, max: 0 };
  }

  static categoricalValue(product, field) {
    const raw =
      field === "category" ? product.categoryId ?? product.categorySlug : field === "brand" ? product.brandId : product[field];
    if (raw === null || raw === undefined || raw === "" || raw === "none") return null;
    return String(raw).toLowerCase();
  }

  static documentTokens(product) {
    const tags = Array.isArray(product.tags) ? product.tags.join(" ") : product.tags ?? "";
    return tokenize(`${product.name ?? ""} ${product.shortDescription ?? ""} ${tags}`);
  }

  /** Learns IDF and price range from the catalogue. Must be called before vectorize(). */
  fit(products) {
    const df = new Map();
    for (const product of products) {
      for (const token of new Set(FeatureExtractor.documentTokens(product))) df.set(token, (df.get(token) ?? 0) + 1);
    }
    const n = products.length;
    this.idf = new Map();
    for (const [token, count] of df) {
      // Smoothed IDF: ln((1 + N) / (1 + df)) + 1  (always > 0)
      this.idf.set(token, Math.log((1 + n) / (1 + count)) + 1);
    }
    const logs = products.map((p) => Math.log1p(Math.max(0, Number(p.price) || 0)));
    this.priceRange = { min: logs.length ? Math.min(...logs) : 0, max: logs.length ? Math.max(...logs) : 0 };
    return this;
  }

  /** Price position z ∈ [0, 1] on a log scale. */
  priceScale(price) {
    const { min, max } = this.priceRange;
    if (max <= min) return 0.5;
    const z = (Math.log1p(Math.max(0, Number(price) || 0)) - min) / (max - min);
    return Math.min(1, Math.max(0, z));
  }

  vectorize(product) {
    const vector = new Map();

    for (const field of CATEGORICAL_FIELDS) {
      const value = FeatureExtractor.categoricalValue(product, field);
      const weight = this.weights[field] ?? 0;
      if (value !== null && weight > 0) vector.set(`${field}=${value}`, weight);
    }

    if ((this.weights.price ?? 0) > 0 && product.price != null) {
      const theta = (this.priceScale(product.price) * Math.PI) / 2;
      vector.set("price:cos", Math.cos(theta) * this.weights.price);
      vector.set("price:sin", Math.sin(theta) * this.weights.price);
    }

    const tokens = FeatureExtractor.documentTokens(product);
    if (tokens.length && (this.weights.text ?? 0) > 0) {
      const tf = new Map();
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
      const tfidf = new Map();
      for (const [t, count] of tf) tfidf.set(`t:${t}`, (count / tokens.length) * (this.idf.get(t) ?? 1));
      for (const [key, value] of SimilarityCalculator.l2Normalize(tfidf)) vector.set(key, value * this.weights.text);
    }
    return vector;
  }

  /** fit + vectorize every product → Map<productId, { vector, norm }>. */
  buildCatalogue(products) {
    this.fit(products);
    const out = new Map();
    for (const product of products) {
      const vector = this.vectorize(product);
      out.set(product.id, { vector, norm: SimilarityCalculator.norm(vector) });
    }
    return out;
  }
}

export default FeatureExtractor;
