import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  SimilarityCalculator,
  FeatureExtractor,
  InteractionProcessor,
  ContentBasedRecommender,
  CollaborativeRecommender,
  HybridRecommender,
  RecommendationCache,
  PopularityCalculator,
  buildRecommendationConfig,
} from "../lib/recommendation/index.js";

const near = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < eps, `expected ${expected}, got ${actual}`);
const vec = (obj) => new Map(Object.entries(obj));
const config = buildRecommendationConfig({ halfLifeDays: 0 }); // no decay → exact arithmetic

const CATALOGUE = [
  { id: 1, name: "Lotus Kundan Nath", jewelleryType: "nosepin", categoryId: 1, metal: "gold", stoneType: "kundan", style: "bridal", occasion: "wedding", price: 25000, tags: ["kundan", "bridal"] },
  { id: 2, name: "Peacock Kundan Nath", jewelleryType: "nosepin", categoryId: 1, metal: "gold", stoneType: "kundan", style: "bridal", occasion: "wedding", price: 27000, tags: ["kundan", "bridal"] },
  { id: 3, name: "Tara Diamond Nose Stud", jewelleryType: "nosepin", categoryId: 1, metal: "gold", stoneType: "diamond", style: "minimal", occasion: "daily-wear", price: 9000, tags: ["diamond"] },
  { id: 4, name: "Moonlit Pearl Choker", jewelleryType: "necklace", categoryId: 2, metal: "silver", stoneType: "pearl", style: "contemporary", occasion: "party", price: 15000, tags: ["pearl"] },
  { id: 5, name: "Rani Kundan Bridal Set", jewelleryType: "bridal-set", categoryId: 3, metal: "gold", stoneType: "kundan", style: "bridal", occasion: "wedding", price: 350000, tags: ["kundan", "bridal"] },
  { id: 6, name: "Leaf Silver Bracelet", jewelleryType: "bangles", categoryId: 4, metal: "silver", stoneType: "none", style: "minimal", occasion: "daily-wear", price: 6000, tags: [] },
];

describe("SimilarityCalculator", () => {
  test("cosine of identical vectors is 1, orthogonal is 0", () => {
    near(SimilarityCalculator.cosine(vec({ a: 1, b: 2 }), vec({ a: 2, b: 4 })), 1);
    near(SimilarityCalculator.cosine(vec({ a: 1 }), vec({ b: 1 })), 0);
  });

  test("cosine matches the textbook formula (A·B)/(‖A‖‖B‖)", () => {
    // A=(1,2,3), B=(4,5,6): 32 / (√14 · √77) = 0.974631846...
    near(SimilarityCalculator.cosine(vec({ x: 1, y: 2, z: 3 }), vec({ x: 4, y: 5, z: 6 })), 32 / (Math.sqrt(14) * Math.sqrt(77)));
  });

  test("zero vectors never divide by zero", () => {
    assert.equal(SimilarityCalculator.cosine(new Map(), vec({ a: 1 })), 0);
  });

  test("min-max and max normalisation stay in [0,1]", () => {
    const scores = new Map([[1, 3], [2, 7], [3, 5]]);
    const mm = SimilarityCalculator.minMax(scores);
    near(mm.get(1), 0); near(mm.get(2), 1); near(mm.get(3), 0.5);
    const mx = SimilarityCalculator.maxNormalize(scores);
    near(mx.get(1), 3 / 7);
    for (const v of [...mm.values(), ...mx.values()]) assert.ok(v >= 0 && v <= 1);
  });
});

describe("FeatureExtractor", () => {
  test("price block cosine equals cos(π/2·|z1−z2|) on the log scale", () => {
    const fx = new FeatureExtractor({ price: 1 });
    fx.fit([{ price: 1000 }, { price: 100000 }]);
    const lo = fx.vectorize({ price: 1000 });
    const hi = fx.vectorize({ price: 100000 });
    near(SimilarityCalculator.cosine(lo, hi), 0, 1e-12);
    near(SimilarityCalculator.cosine(lo, fx.vectorize({ price: 1000 })), 1);
  });

  test("categorical attributes are one-hot encoded with group weights, 'none' ignored", () => {
    const fx = new FeatureExtractor({ metal: 2, stoneType: 1.8 });
    fx.fit(CATALOGUE);
    const v = fx.vectorize(CATALOGUE[5]);
    assert.equal(v.get("metal=silver"), 2);
    assert.equal(v.has("stoneType=none"), false);
  });

  test("TF-IDF gives rarer terms higher weight than common ones", () => {
    const fx = new FeatureExtractor({ text: 1 });
    fx.fit(CATALOGUE);
    assert.ok(fx.idf.get("pearl") > fx.idf.get("kundan"));
  });
});

describe("InteractionProcessor", () => {
  const ip = new InteractionProcessor(config);

  test("uses configured weights (view 1, wishlist 3, cart 4, purchase 5) and log damping", () => {
    const { matrix, purchased } = ip.buildMatrix([
      { userKey: "u1", productId: 1, type: "VIEW" },
      { userKey: "u1", productId: 1, type: "CART_ADD" },
      { userKey: "u1", productId: 2, type: "PURCHASE" },
      { userKey: "u1", productId: 3, type: "WISHLIST_REMOVE" },
    ]);
    near(matrix.get("u1").get(1), Math.log1p(1 + 4));
    near(matrix.get("u1").get(2), Math.log1p(5));
    assert.equal(matrix.get("u1").has(3), false);
    assert.ok(purchased.get("u1").has(2));
  });

  test("ratings use the star value; time decay halves weight after one half-life", () => {
    const decaying = new InteractionProcessor(buildRecommendationConfig({ halfLifeDays: 10 }));
    const now = Date.UTC(2026, 0, 31);
    const tenDaysAgo = new Date(now - 10 * 86400000);
    const { matrix } = decaying.buildMatrix([
      { userKey: "u", productId: 1, type: "RATING", rating: 4, at: new Date(now) },
      { userKey: "u", productId: 2, type: "PURCHASE", at: tenDaysAgo },
    ], now);
    near(matrix.get("u").get(1), Math.log1p(4));
    near(matrix.get("u").get(2), Math.log1p(2.5));
  });
});

describe("ContentBasedRecommender", () => {
  const cb = new ContentBasedRecommender(config).fit(CATALOGUE);

  test("most similar item to a kundan bridal nath is the other kundan bridal nath", () => {
    assert.equal(cb.neighbours(1)[0].productId, 2);
    assert.ok(cb.similarity(1, 2) > cb.similarity(1, 6));
  });

  test("content scores are in [0,1] and exclude the source item", () => {
    for (const n of cb.neighbours(1, 10)) {
      assert.notEqual(n.productId, 1);
      assert.ok(n.score >= 0 && n.score <= 1);
    }
  });

  test("a brand-new product with no interactions is still recommendable (cold-start item)", () => {
    const fresh = new ContentBasedRecommender(config).fit([...CATALOGUE, { id: 99, name: "Kamal Kundan Nath", jewelleryType: "nosepin", categoryId: 1, metal: "gold", stoneType: "kundan", style: "bridal", occasion: "wedding", price: 26000, tags: ["kundan"] }]);
    const profile = fresh.buildProfile(new Map([[1, 1]]));
    const scores = fresh.scoreCandidates(profile, [99, 6]);
    assert.ok(scores.get(99) > scores.get(6));
  });
});

describe("CollaborativeRecommender", () => {
  // u1, u2 bought 1 & 5 together; u3 bought 4 & 6. A new user who bought 1 should get 5.
  const ip = new InteractionProcessor(config);
  const { matrix } = ip.buildMatrix([
    { userKey: "u1", productId: 1, type: "PURCHASE" }, { userKey: "u1", productId: 5, type: "PURCHASE" },
    { userKey: "u2", productId: 1, type: "PURCHASE" }, { userKey: "u2", productId: 5, type: "PURCHASE" },
    { userKey: "u3", productId: 4, type: "PURCHASE" }, { userKey: "u3", productId: 6, type: "PURCHASE" },
  ]);
  const cf = new CollaborativeRecommender(config).fit(matrix);

  test("item–item similarity with shrinkage: cos=1, n=2, shrink=2 → 0.5", () => {
    near(cf.neighbours(1).get(5), 1 * (2 / (2 + 2)));
    assert.equal(cf.neighbours(1).has(4), false);
  });

  test("CF(u, j) is the interaction-weighted average similarity", () => {
    const row = new Map([[1, 2], [4, 2]]);
    const scores = cf.scoreCandidates(row, [5, 6]);
    near(scores.get(5), (2 * 0.5) / 4);
    near(scores.get(6), (2 * (1 / 3)) / 4);
  });

  test("empty history (cold-start user) yields no CF scores", () => {
    assert.equal(cf.scoreCandidates(new Map(), [5]).size, 0);
  });
});

describe("HybridRecommender", () => {
  const hybrid = new HybridRecommender(buildRecommendationConfig({ alpha: 0.4 }));

  test("worked example: 0.4 × 0.85 + 0.6 × 0.70 = 0.76", () => {
    near(HybridRecommender.combine(0.85, 0.7, 0.4, 0.6), 0.76);
  });

  test("α + β = 1, and β falls to 0 without collaborative evidence", () => {
    const full = hybrid.effectiveWeights({ hasCollaborativeEvidence: true, userItemCount: 10 });
    near(full.alpha, 0.4); near(full.beta, 0.6);
    const partial = hybrid.effectiveWeights({ hasCollaborativeEvidence: true, userItemCount: 2 });
    near(partial.beta, 0.6 * (2 / 5)); near(partial.alpha + partial.beta, 1);
    assert.deepEqual(hybrid.effectiveWeights({ hasCollaborativeEvidence: false, userItemCount: 9 }), { alpha: 1, beta: 0 });
  });

  test("ranks by hybrid score, excludes items, no duplicates, scores within [0,1]", () => {
    const { items, strategy } = hybrid.rank({
      contentScores: new Map([[10, 0.9], [11, 0.5], [12, 0.8], [13, 0.2]]),
      collaborativeScores: new Map([[10, 0.1], [11, 0.4], [13, 0.4]]),
      userItemCount: 5,
      exclude: new Set([12]),
      limit: 10,
    });
    assert.equal(strategy, "HYBRID");
    const ids = items.map((i) => i.productId);
    assert.deepEqual(ids, [11, 13, 10]); // 13: 0.4·0.222+0.6·1=0.689 > 10: 0.4·1+0.6·0.25=0.55
    assert.equal(new Set(ids).size, ids.length);
    for (const i of items) assert.ok(i.score >= 0 && i.score <= 1);
    // 11: Ĉ=0.5/0.9, ĈF=1 → 0.4·0.5556 + 0.6·1 = 0.8222
    near(items[0].score, 0.4 * (0.5 / 0.9) + 0.6 * 1);
  });

  test("cold start falls back to pure content ranking", () => {
    const { items, alpha, strategy } = hybrid.rank({
      contentScores: new Map([[1, 0.3], [2, 0.6]]),
      collaborativeScores: new Map(),
      userItemCount: 0,
      limit: 5,
    });
    assert.equal(alpha, 1);
    assert.equal(strategy, "CONTENT_BASED");
    assert.deepEqual(items.map((i) => i.productId), [2, 1]);
  });

  test("MMR diversity promotes a dissimilar item over a near-duplicate", () => {
    const sim = (a, b) => ((a === 1 && b === 2) || (a === 2 && b === 1) ? 0.99 : 0);
    const { items } = new HybridRecommender(buildRecommendationConfig({ diversityLambda: 0.5 })).rank({
      contentScores: new Map([[1, 1], [2, 0.95], [3, 0.7]]),
      collaborativeScores: new Map(),
      similarity: sim,
      limit: 2,
    });
    assert.deepEqual(items.map((i) => i.productId), [1, 3]);
  });
});

describe("RecommendationCache", () => {
  test("TTL expiry and prefix invalidation", async () => {
    const cache = new RecommendationCache({ ttlSeconds: 60 });
    cache.set("user:1:home", [1]);
    cache.set("user:2:home", [2]);
    cache.invalidatePrefix("user:1:");
    assert.equal(cache.get("user:1:home"), undefined);
    assert.deepEqual(cache.get("user:2:home"), [2]);
    cache.set("short", 1, -1);
    assert.equal(cache.get("short"), undefined);
    assert.equal(await cache.getOrCompute("k", async () => 5), 5);
  });
});

describe("PopularityCalculator", () => {
  const calc = new PopularityCalculator(config, { trendingWindowDays: 14, trendingHalfLifeDays: 3 });
  const now = Date.UTC(2026, 11, 7);
  const daysAgo = (d) => new Date(now - d * 86400000);

  test("counts views per window and decays trending by its half-life", () => {
    const rows = calc.compute(
      [
        { productId: 1, type: "VIEW", at: daysAgo(0) },
        { productId: 1, type: "VIEW", at: daysAgo(10) },
        { productId: 1, type: "CART_ADD", at: daysAgo(3) },
        { productId: 2, type: "VIEW", at: daysAgo(40) },
      ],
      {},
      now,
    );
    const a = rows.get(1);
    assert.deepEqual([a.viewsTotal, a.views7d, a.views30d, a.cartAdds30d], [2, 1, 2, 1]);
    // 1·2^0 + 1·2^(−10/3) + 4·2^(−1)
    near(a.trendingScore, 1 + Math.pow(2, -10 / 3) + 2, 1e-5);
    assert.equal(rows.get(2).trendingScore, 0); // outside the 14-day window
  });

  test("popularity uses authoritative sales, wishlist and Bayesian-shrunk ratings", () => {
    const rows = calc.compute([], {
      sales: new Map([[5, { units: 3, orders: 2 }]]),
      wishlists: new Map([[5, 1]]),
      ratings: new Map([[5, { sum: 10, count: 2 }]]),
    }, now);
    const r = rows.get(5);
    assert.equal(r.unitsSoldTotal, 3);
    near(r.ratingAvg, 5);
    // 3·ln2 + 5·ln4 + (5·2 + 3·3)/(2 + 3)
    near(r.popularityScore, 3 * Math.log(2) + 5 * Math.log(4) + 19 / 5, 1e-5);
  });
});
