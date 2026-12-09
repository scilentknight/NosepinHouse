# Algorithm Implementation

How the hybrid recommender described in [HYBRID_RECOMMENDATION_ALGORITHM.md](HYBRID_RECOMMENDATION_ALGORITHM.md)
is built in code: which file does what, the function names, and the path a request takes from the
browser to the final list.

The engine is split into two layers:

- `lib/recommendation/`: **pure algorithm classes.** No database, no Next.js and no I/O, so every formula
  is unit-tested in isolation (`tests/recommendation.test.js`).
- `modules/recommendation/`: **application layer** following the project's Controller → Service →
  Repository architecture. It loads data, caches the model, applies business rules (eligibility,
  exclusions, cold start, reasons) and serves HTTP.

---

## Algorithm Source Code Mapping

| Concern | File | Class / function(s) |
|---|---|---|
| Tunables (α, event weights, feature weights, half-life, top-K, λ, TTL) | `lib/recommendation/RecommendationConfig.js` | `DEFAULT_RECOMMENDATION_CONFIG`, `buildRecommendationConfig()` |
| Environment overrides (`RECO_*`) | `lib/config/env.js` | `config.recommendation` |
| Vector maths: dot product, norm, cosine, max-normalisation | `lib/recommendation/SimilarityCalculator.js` | `SimilarityCalculator.dot()`, `.norm()`, `.cosine()`, `.l2Normalize()`, `.addScaled()`, `.minMax()`, `.maxNormalize()` |
| Product feature extraction (one-hot, price angle, TF-IDF) | `lib/recommendation/FeatureExtractor.js` | `tokenize()`, `FeatureExtractor.fit()`, `.priceScale()`, `.vectorize()`, `.buildCatalogue()`, `FeatureExtractor.categoricalValue()`, `FeatureExtractor.documentTokens()` |
| Interaction matrix (event weights, time decay, log damping) | `lib/recommendation/InteractionProcessor.js` | `InteractionProcessor.eventWeight()`, `.decay()`, `.buildMatrix()`, `InteractionProcessor.itemColumns()` |
| Content-based filtering | `lib/recommendation/ContentBasedRecommender.js` | `ContentBasedRecommender.fit()`, `.similarity()`, `.neighbours()`, `.similarityTable()`, `.buildProfile()`, `.scoreCandidates()`, `.explain()` |
| Item-item collaborative filtering (shrinkage, top-K) | `lib/recommendation/CollaborativeRecommender.js` | `CollaborativeRecommender.fit()`, `.neighbours()`, `.candidatesFor()`, `.scoreCandidates()`, `.scoreForItem()` |
| Hybrid blend, confidence-scaled β, strategy label, MMR diversity | `lib/recommendation/HybridRecommender.js` | `HybridRecommender.effectiveWeights()`, `HybridRecommender.combine()`, `.rank()`, `.diversify()` |
| Popularity, trending, Bayesian rating | `lib/recommendation/PopularityCalculator.js` | `PopularityCalculator.compute()`, `PopularityCalculator.emptyRow()` |
| In-process TTL cache | `lib/recommendation/RecommendationCache.js` | `RecommendationCache.get()`, `.set()`, `.getOrCompute()`, `.invalidatePrefix()`, `.clear()` |
| Barrel export | `lib/recommendation/index.js` | re-exports the classes above |
| Data access (Prisma) | `modules/recommendation/repositories/RecommendationRepository.js` | `isRecommendable()`, `findCatalogueProducts()`, `findInteractionEvents()`, `findVisitorEvents()`, `findPurchasedProductIds()`, `findSalesByProduct()`, `findWishlistCounts()`, `findRatings()`, `recordInteraction()`, `findRecentInteraction()`, `productExists()`, `mergeGuestInteractions()`, `logRecommendation()`, `replacePopularity()`, `replaceSimilarities()`, `countInteractionsByType()`, `findRecommendationLogs()`, `findClickFunnelEvents()`, `findProductsByIds()` |
| Orchestration: snapshot, personalisation, product page, cold start, tracking, refresh, analytics | `modules/recommendation/services/RecommendationService.js` | `snapshot()`, `buildSnapshot()`, `invalidate()`, `visitorContext()`, `mergeGuestOnce()`, `getPersonalized()`, `getForProduct()`, `getTrending()`, `getMostViewed()`, `getBestsellers()`, `getNewArrivals()`, `rankByMetric()`, `coldStart()`, `reasonForVisitor()`, `present()`, `toCard()`, `log()`, `trackEvent()`, `refresh()`, `getAnalytics()` |
| HTTP layer (visitor identity, validation, cache headers) | `modules/recommendation/controllers/RecommendationController.js` | `extractSessionId()`, `visitor()`, `getPersonalized()`, `getForProduct()`, `getList()`, `track()`, `getAnalytics()` |
| Wiring (single instance per process, trusted server-side tracking) | `modules/recommendation/index.js` | `recommendationService`, `recommendationController`, `interactionTrackingService.trackEvent()` |
| Scheduled precomputation | `lib/jobs/definitions.js` | job `recommendations.refresh` (every 30 min) → `recommendationService.refresh()` |
| Cache invalidation after catalogue edits | `lib/cache/invalidation.js` | `onCatalogueChanged()` → `recommendationService.invalidate()` |
| API routes | `app/api/recommendations/personalized/route.js` | `GET` → `getPersonalized` |
| | `app/api/recommendations/similar/[productId]/route.js` | `GET` → `getForProduct` |
| | `app/api/recommendations/trending/route.js`, `most-viewed/`, `bestsellers/`, `new-arrivals/` | `GET` → `getList(kind)` |
| | `app/api/recommendations/track/route.js` | `POST` → `track` |
| | `app/api/admin/recommendations/analytics/route.js` | `GET` → `getAnalytics` (admin only) |
| UI | `components/recommendation/RecommendedForYou.jsx` | homepage personalised row |
| | `components/recommendation/SimilarProducts.jsx` | product page row |
| | `components/recommendation/CartRecommendations.jsx` | cart page row |
| | `components/recommendation/ProductViewTracker.jsx` | sets the `nh_session_id` cookie, posts VIEW events |
| | `components/recommendation/TrackedProductGrid.jsx` | posts RECOMMENDATION_CLICK events |
| | `app/(shop)/page.jsx` | server-renders trending / most viewed / bestsellers / new arrivals rows |
| | `components/admin/recommendation/RecommendationAnalyticsCard.jsx` | dashboard analytics card |
| Database tables | `prisma/schema.prisma` | `ProductInteraction`, `ProductPopularity`, `ProductSimilarity`, `RecommendationLog` |
| Tests | `tests/recommendation.test.js` | cosine, matrix, TF-IDF, CF, hybrid weights, MMR, cold start |

### Where server-side interaction events come from

Client code may only report `VIEW` and `RECOMMENDATION_CLICK`. Stronger signals are recorded by the
services that perform the action, through `interactionTrackingService.trackEvent()` (trusted):

| Event | Recorded in |
|---|---|
| CART_ADD / CART_REMOVE | `modules/cart/services/CartService.js` |
| WISHLIST_ADD / WISHLIST_REMOVE | `modules/wishlist/services/WishlistService.js` |
| PURCHASE | `modules/checkout/services/CheckoutService.js` (COD order placed, eSewa payment confirmed) |
| RATING | `modules/review/services/ReviewService.js` |

---

## Execution flow: personalised recommendations

```
Browser (homepage)
  RecommendedForYou.jsx
    fetch GET /api/recommendations/personalized?limit=8   (header x-session-id for guests)
        │
app/api/recommendations/personalized/route.js  GET()
        │
RecommendationController.getPersonalized(request)
  ├─ visitor(): getCurrentUser() → userId;  extractSessionId() → validated session id
  ├─ context ∈ {HOME, CART, API}
        │
RecommendationService.getPersonalized({ userId, sessionId, limit, context })
  ├─ clampLimit(limit) → 1..24
  ├─ snapshot()                                   ← cached 300 s, single concurrent build
  │    └─ buildSnapshot()
  │         ├─ repository.findCatalogueProducts / findInteractionEvents / findSalesByProduct /
  │         │  findWishlistCounts / findRatings        (in parallel)
  │         ├─ InteractionProcessor.buildMatrix(events)        → R
  │         ├─ new ContentBasedRecommender(config).fit(products)
  │         │     └─ FeatureExtractor.buildCatalogue() → vectors + norms
  │         ├─ new CollaborativeRecommender(config).fit(R)     → item-item top-K table
  │         └─ PopularityCalculator.compute(events, …)         → popularity / trending
  ├─ visitorContext({ userId, sessionId })
  │    ├─ mergeGuestOnce()  → repository.mergeGuestInteractions()   (guest → account)
  │    ├─ repository.findVisitorEvents(), findPurchasedProductIds()
  │    └─ InteractionProcessor.buildMatrix() → visitor row r(u,·)
  ├─ row empty?  → coldStart(snap, …)  → POPULARITY / NEW_ARRIVALS list  ──────────────┐
  ├─ seeds = 20 strongest items; candidates = content.neighbours(seed, 40) ∪           │
  │          collaborative.candidatesFor(row); eligible only; ≤ 200                     │
  ├─ profile = content.buildProfile(row)                                               │
  ├─ hybrid.rank({                                                                     │
  │     contentScores:       content.scoreCandidates(profile, pool),                   │
  │     collaborativeScores: collaborative.scoreCandidates(row, pool),                 │
  │     userItemCount: |row|, exclude: purchased ∪ seen,                               │
  │     similarity: content.similarity, limit })                                       │
  │    ├─ SimilarityCalculator.maxNormalize() on both score maps                       │
  │    ├─ effectiveWeights() → α_eff, β_eff                                            │
  │    ├─ combine(c, cf, α, β) for each candidate; sort desc                           │
  │    └─ diversify() (MMR, λ = 0.75)                                                  │
  ├─ present() + reasonForVisitor() → product cards with a reason                     │
  ├─ short list? → top up with coldStart()                                             │
  └─ log() → repository.logRecommendation()  (async, never blocks)  ◄──────────────────┘
        │
Controller → privateJson(ok(items))   Cache-Control: private, no-store
        │
Browser renders the row via TrackedProductGrid; a click posts
  POST /api/recommendations/track { productId, eventType: "RECOMMENDATION_CLICK" }
```

## Execution flow: product page ("Recommended for you" / similar)

```
SimilarProducts.jsx → GET /api/recommendations/similar/{productId}
  → RecommendationController.getForProduct()
  → RecommendationService.getForProduct()
       ├─ validate productId (positive integer) → else 400
       ├─ snapshot(); exclude = {productId} ∪ purchased
       ├─ product unknown to the model → coldStart()
       ├─ contentScores = content.neighbours(productId, 200) (eligible)
       ├─ collaborativeScores = collaborative.scoreForItem(productId, CF neighbours)
       ├─ hybrid.rank({ …, userItemCount: number of visitors who engaged with the product })
       └─ reason: "Customers who viewed this also loved" when β·CF > α·content,
                  otherwise content.explain(source, candidate)
```

## Execution flow: tracking

```
ProductViewTracker.jsx (product page mount)
  ├─ creates nh_session_id cookie (1 year, SameSite=Lax, Secure on https) if missing
  └─ POST /api/recommendations/track { productId, eventType: "VIEW" }
       → RecommendationController.track()      (metadata reduced to a 40-char strategy label)
       → RecommendationService.trackEvent(…, { trusted: false })
            ├─ productId must be a positive integer; type must be VIEW or RECOMMENDATION_CLICK
            ├─ no userId and no sessionId → not recorded
            ├─ same visitor + product + type within 10 min → duplicate, not recorded
            ├─ product must exist → else 404
            └─ repository.recordInteraction()
```

## Execution flow: scheduled refresh

```
lib/jobs/scheduler.js (started from instrumentation.js) or POST /api/cron/recommendations.refresh
  → JobRunner (database lock in JobRun, so only one instance runs it)
  → recommendationService.refresh()
       ├─ invalidate(); snapshot()   (fresh model)
       ├─ repository.replacePopularity(snap.popularity)          → ProductPopularity
       └─ repository.replaceSimilarities(content.similarityTable()) → ProductSimilarity
```

## Snapshot contents

`buildSnapshot()` returns an object held in `RecommendationCache` under the key `snapshot`:

| Field | Meaning |
|---|---|
| `products`, `productMap` | Catalogue rows (published, not deleted) with an `eligible` flag |
| `eligibleIds` | Products that may be recommended (in stock) |
| `content` | fitted `ContentBasedRecommender` (vectors, norms, IDF, price range) |
| `collaborative` | fitted `CollaborativeRecommender` (top-K item-item table) |
| `popularity` | `Map<productId, popularity row>` from `PopularityCalculator` |
| `itemUserCount` | number of visitors who engaged with each product (product-page β confidence) |
| `stats`, `builtAt`, `buildMs` | size and timing, reported by the refresh job |

## Response shape

Each list item (from `present()` / `toCard()`):

```json
{
  "id": 42, "name": "…", "slug": "…", "price": 12500, "compareAtPrice": null,
  "discountPercent": null, "featuredImage": "/uploads/…", "colorway": null, "stock": 3,
  "category": { "id": 2, "name": "…", "slug": "…" },
  "rating": 4.5, "reviewCount": 6,
  "strategy": "HYBRID", "reason": "Because you like diamond stones",
  "score": 0.76,
  "scores": { "content": 0.85, "collaborative": 0.7, "alpha": 0.4, "beta": 0.6 }
}
```

`scores` exposes the two components and the weights actually used, so a list can be explained and
checked against the formula. Internal fields (cost price, markup, stock-alert thresholds) are never included.

## Tests

`npm test` runs `tests/recommendation.test.js` along with the other suites. The recommendation tests check:

- cosine similarity values and the zero-vector edge case;
- event weights, time decay and log damping in the matrix;
- TF-IDF and price-angle features;
- item-item CF with shrinkage;
- the confidence-scaled hybrid weights;
- `combine()` (including the 0.4 × 0.85 + 0.6 × 0.70 = 0.76 example);
- MMR re-ordering;
- popularity with the Bayesian rating.
