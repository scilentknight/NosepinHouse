# Hybrid Recommendation Algorithm

This document explains the mathematics behind NosepinHouse's product recommendations: what the
system computes, why, and with which numbers. Every formula and constant here is taken from the
code in `lib/recommendation/` and `modules/recommendation/`. For the code itself (files, functions and the
request flow), see [ALGORITHM_IMPLEMENTATION.md](ALGORITHM_IMPLEMENTATION.md).

---

## 1. What is a hybrid recommendation system?

A recommender predicts how interesting each product is to a visitor and shows the highest-scoring ones.
There are two classic ways to make that prediction:

- **Content-based filtering** recommends items that *look like* what the visitor already liked
  (same jewellery type, metal, stone, style, price band, words in the description).
- **Collaborative filtering** recommends items that *other people with similar behaviour* liked
  ("customers who viewed this also loved…"), without looking at product attributes at all.

A **hybrid** system combines both. NosepinHouse uses a *weighted hybrid*: each candidate gets a
content score and a collaborative score, both scaled to [0, 1], and the final score is their weighted
sum. A cold-start fallback based on popularity and freshness covers visitors with no history.

## 2. Why a hybrid suits NosepinHouse

| Property of the store | Consequence |
|---|---|
| Small, curated catalogue with rich attributes (type, metal, stone, style, occasion, price) | Content similarity is meaningful from day one, even for products nobody has viewed yet. |
| Few customers and sparse interactions in the early life of the store | Collaborative filtering alone would return nothing for most people (the classic sparsity problem). |
| Jewellery tastes are partly about *style* and partly about *what is in fashion* | Content captures style; collaborative signals capture fashion and "people who bought this also bought" pairings that attributes can't express (e.g. a nosepin bought with matching earrings). |
| New products are added regularly | Content scores cover new items immediately; CF picks them up once people interact. |
| Many anonymous visitors | Guest sessions are tracked by a session id and merged into the account when the visitor signs in. |

The hybrid therefore leans on content when evidence is thin and shifts weight to collaborative filtering
as a visitor's history grows (see §11).

## 3. Content-based filtering

Each product is turned into a sparse feature vector **v**ᵢ (§5). A visitor's taste profile is the
interaction-weighted sum of the unit vectors of the products they engaged with:

```
profile(u) = Σ_{i ∈ I(u)}  r(u,i) · vᵢ / ‖vᵢ‖
```

where `I(u)` is the set of products the visitor interacted with and `r(u,i)` is the interaction strength
from the matrix in §6. The content score of a candidate `j` is the cosine between the profile and `j`:

```
Content(u, j) = cos(profile(u), vⱼ)
```

All feature values are non-negative, so the cosine lies in [0, 1].

For the product page ("more like this"), the source product's own vector takes the place of the profile:
`Content(p, j) = cos(v_p, vⱼ)`.

## 4. Collaborative filtering

NosepinHouse uses **item-item collaborative filtering** over the implicit-feedback matrix R (rows =
visitors, columns = products). Two products are similar when the same visitors engaged with both:

```
sim_raw(i, j) = cos(R[:, i], R[:, j])
sim(i, j)     = sim_raw(i, j) · n / (n + 2)
```

`n` is the number of visitors who interacted with both items. The `n / (n + 2)` factor is *shrinkage*:
a similarity supported by one shared visitor is multiplied by 1/3, by ten visitors by 10/12, so
coincidences don't dominate. Only the top **K = 20** neighbours per item are kept.

The collaborative score of a candidate `j` for visitor `u` is the interaction-weighted average of its
similarity to the items the visitor already engaged with:

```
CF(u, j) = Σ_{i ∈ I(u)} r(u,i) · sim(i, j)  /  Σ_{i ∈ I(u)} r(u,i)
```

On the product page the score is simply `CF(p, j) = sim(p, j)`.

## 5. Product feature extraction

`FeatureExtractor` builds the content vector from three groups of features:

**Categorical attributes (one-hot, weighted).** Each attribute becomes a single entry
`field=value` whose value is the field weight:

| Field | Weight |
|---|---|
| jewelleryType | 3.0 |
| category | 2.0 |
| metal | 2.0 |
| stoneType | 1.8 |
| style | 1.5 |
| occasion | 1.2 |
| brand | 0.5 |

**Price (angle encoding, weight 1.5).** Prices are compared on a log scale, because the difference
between NPR 2,000 and NPR 4,000 matters as much as between NPR 20,000 and NPR 40,000:

```
z = (ln(1 + price) − min) / (max − min)       min/max over the catalogue, z ∈ [0, 1]
θ = z · π / 2
price entries = 1.5 · (cos θ, sin θ)
```

Two products at the same price point contribute 1.5² to the dot product; products at opposite ends of
the price range contribute 0. If all prices are equal, `z = 0.5`.

**Text (TF-IDF, weight 1.5).** The product name, short description and tags are tokenised. Each token gets

```
tf(t, d)  = count(t in d) / |d|
idf(t)    = ln((1 + N) / (1 + df(t))) + 1          (smoothed, always > 0)
tfidf     = tf · idf
```

The TF-IDF vector is L2-normalised and then multiplied by 1.5, so text has the same overall
influence regardless of description length. Rare words (e.g. "kundan") count much more than common
ones (e.g. "gold").

## 6. Interaction matrix construction

`InteractionProcessor.buildMatrix` turns the raw `ProductInteraction` events into R:

```
r(u, i) = ln(1 + Σ_{events e of u on i}  w(type_e) · 2^(−age_e / 45 days))
```

| Event | Weight w |
|---|---|
| VIEW | 1 |
| RECOMMENDATION_CLICK | 1.5 |
| WISHLIST_ADD | 3 |
| CART_ADD | 4 |
| PURCHASE | 5 |
| RATING | the star value (1 to 5) |

- **Time decay.** An interaction loses half its weight every 45 days, so tastes from last year fade.
- **Log damping.** `ln(1 + x)` stops one product viewed thirty times from drowning out everything else.
- **Rows** are logged-in user ids or, for guests, session ids. On sign-in the guest's events are re-assigned to the user.
- **Purchases.** A product the visitor bought is always in their row (with weight `ln(1+5)`), even if the PURCHASE event was never logged.

## 7. Data preprocessing

Before anything is scored:

1. **Eligibility.** The model learns from every published, non-deleted product, but only products with
   stock > 0 and a stock status other than OUT_OF_STOCK can be recommended (`isRecommendable`).
   Out-of-stock pieces still describe a visitor's taste.
2. **Event filtering.** Events with unknown types, a non-positive weight, or no visitor are ignored.
   Ratings outside 1–5 are rejected when they are recorded.
3. **De-duplication.** Repeated VIEW / RECOMMENDATION_CLICK events from the same visitor for the
   same product within 10 minutes are recorded once (refreshing a page is not new interest).
4. **Lookback.** Interaction history is read for the last 365 days.
5. **Tokenisation.** Text is lower-cased and HTML tags and punctuation are stripped. Stop words (including marketing filler
   such as "designed", "hallmarked"), pure numbers and tokens of 2 characters or fewer are dropped.
6. **Input validation.** Product ids must be positive integers. List sizes are clamped to 1–24, and client
   code may only report VIEW and RECOMMENDATION_CLICK events. Cart, wishlist, purchase and rating events are
   recorded by the server itself.

## 8. Cosine similarity

For two vectors a and b:

```
cos(a, b) = (a · b) / (‖a‖ · ‖b‖)       = Σₖ aₖbₖ / ( √Σₖ aₖ² · √Σₖ bₖ² )
```

It measures the angle between vectors and ignores their length, so a product with many tags is not
automatically "more similar" to everything. A zero vector has similarity 0 with everything.
The vectors are sparse maps, so the dot product only iterates over the smaller vector's keys.

**Small example.** Two gold nosepins, A and B, share jewelleryType (3.0) and metal (2.0) but differ in
stone. Considering only those categorical entries:

```
A = {type=nosepin: 3, metal=gold: 2, stone=diamond: 1.8}
B = {type=nosepin: 3, metal=gold: 2, stone=ruby:    1.8}
A·B = 3·3 + 2·2 = 13
‖A‖ = ‖B‖ = √(9 + 4 + 3.24) = √16.24 = 4.03
cos = 13 / 16.24 = 0.80
```

## 9. Score normalisation

The content and collaborative scores come from different distributions (content cosines often sit
around 0.3–0.9, CF averages around 0.05–0.4). Before blending, each set is **max-normalised** over the
current candidate list:

```
Ĉ(j)  = Content(j) / max_k Content(k)
ĈF(j) = CF(j) / max_k CF(k)
```

The best candidate on each side scores exactly 1, and zeros stay zero, so a product with no
collaborative evidence is not given a fake mid-range CF score (min-max scaling would do that).

## 10. Hybrid scoring formula

```
HybridScore(u, j) = α · Ĉ(u, j) + β · ĈF(u, j)        α + β = 1
```

with the defaults **α = 0.4** (content) and **β = 0.6** (collaborative) once the visitor has enough history.

### Worked example

Candidate product A has a normalised content score of 0.85 and a normalised collaborative score of 0.70:

```
HybridScore = (0.4 × 0.85) + (0.6 × 0.70)
            = 0.34 + 0.42
            = 0.76
```

### How the score is used for ranking

Every candidate is scored the same way. The list is sorted by HybridScore in descending order (ties are broken
by product id so results are stable), candidates with a score of 0 are dropped, and the top of the list is
then re-ordered for diversity (§15) before the first `limit` items are returned. The score itself is
also logged (strategy and α per list, in `RecommendationLog`) for later evaluation.

### Comparison of several candidates (visitor with ≥ 5 interacted products: α = 0.4, β = 0.6)

| Candidate | Ĉ (content) | ĈF (collaborative) | 0.4 × Ĉ | 0.6 × ĈF | HybridScore | Rank |
|---|---|---|---|---|---|---|
| A | 0.85 | 0.70 | 0.340 | 0.420 | **0.760** | 2 |
| B | 0.92 | 0.40 | 0.368 | 0.240 | **0.608** | 3 |
| C | 0.60 | 0.95 | 0.240 | 0.570 | **0.810** | 1 |
| D | 0.30 | 0.20 | 0.120 | 0.120 | **0.240** | 5 |
| E | 0.75 | 0.00 | 0.300 | 0.000 | **0.300** | 4 |

Observations:

- C wins despite the lowest content score among A–C, because many similar customers engaged with it.
- B has the best content match but weaker collaborative support, so it falls to third.
- E has no collaborative evidence at all (a new product nobody has interacted with yet). It still
  qualifies on content alone, so it is not invisible.

These numbers were checked by running them through `HybridRecommender.combine` from the codebase.

## 11. Weight selection

The base weights α = 0.4, β = 0.6 favour collaborative evidence once it is reliable, because co-engagement
from real customers is a stronger signal of purchase intent than attribute similarity. But β is
**scaled by confidence** in the visitor's history:

```
β_eff = 0.6 · min(1, |I(u)| / 5)      if any collaborative score exists
β_eff = 0                              otherwise
α_eff = 1 − β_eff
```

`|I(u)|` is the number of distinct products the visitor interacted with. On the product page, it is the
number of visitors who interacted with the source product.

| |I(u)| | β_eff | α_eff |
|---|---|---|
| 0 (or no CF evidence) | 0.00 | 1.00 |
| 1 | 0.12 | 0.88 |
| 2 | 0.24 | 0.76 |
| 3 | 0.36 | 0.64 |
| 4 | 0.48 | 0.52 |
| ≥ 5 | 0.60 | 0.40 |

The same five candidates for a visitor with only **2** interacted products (α = 0.76, β = 0.24):

| Candidate | Ĉ | ĈF | HybridScore | Rank |
|---|---|---|---|---|
| A | 0.85 | 0.70 | 0.646 + 0.168 = **0.814** | 1 |
| B | 0.92 | 0.40 | 0.699 + 0.096 = **0.795** | 2 |
| C | 0.60 | 0.95 | 0.456 + 0.228 = **0.684** | 3 |
| E | 0.75 | 0.00 | 0.570 + 0.000 = **0.570** | 4 |
| D | 0.30 | 0.20 | 0.228 + 0.048 = **0.276** | 5 |

With little history, the ranking follows content more closely. That is the intended behaviour: two
clicks are not enough to trust "people like you". α can be changed with the `RECO_ALPHA` environment variable
(β = 1 − α).

The returned list is labelled with a **strategy**: `CONTENT_BASED` (β_eff = 0), `COLLABORATIVE`
(α_eff = 0) or `HYBRID`.

## 12. The cold-start problem

| Situation | What happens |
|---|---|
| **New visitor** (no interactions) | Personalisation is impossible, so the cold-start ranking below is used. |
| **New product** (no interactions) | Content scores still exist, so the product can be recommended immediately on content alone. |
| **Product page of a product nobody has engaged with** | `|I| = 0`, so β_eff = 0: pure content similarity ("more like this"). |
| **New store** (no interactions at all) | Popularity is 0 everywhere, so cold start becomes a freshness ranking ("new arrivals"). |

## 13. Fallback strategy

The cold-start score of an eligible product `j` is

```
ColdStart(j) = 0.8 · Pop(j) / max_k Pop(k)  +  0.2 · 2^(−ageDays(j) / 30)
```

with the popularity score

```
Pop(j) = 1·ln(1 + views₃₀d) + 3·ln(1 + wishlists) + 4·ln(1 + cartAdds₃₀d) + 5·ln(1 + unitsSold) + BayesRating(j)
BayesRating(j) = (avgRating · n + 3 · 3) / (n + 3)      (0 when n = 0)
```

The Bayesian rating pulls products with few reviews toward a neutral 3 stars, so one 5-star review
doesn't beat fifty 4.6-star reviews. Strategy labels: `POPULARITY`, or `NEW_ARRIVALS` when no product
has any popularity signal yet.

Fallback is also used to **top up** a personalised list that comes back shorter than requested (small
catalogue or very narrow tastes). The list is never returned half-empty.

## 14. Recommendation ranking

The complete pipeline for a personalised list:

1. Build the visitor's interaction row r(u, ·). If it is empty, use the cold-start ranking.
2. **Candidate generation.** Take the visitor's 20 strongest items as seeds. Add each seed's 40 nearest content
   neighbours and all collaborative neighbours of the visitor's items. Keep eligible products only, up
   to 200 candidates.
3. **Exclusion.** Remove products the visitor bought or already interacted with.
4. **Scoring.** Compute Content and CF for each candidate, max-normalise, and blend with α_eff/β_eff.
5. **Sorting** by HybridScore, descending.
6. **Diversity re-ranking** (MMR, §15).
7. **Top-up** from the cold-start ranking if the list is short.
8. Each item gets a human-readable reason ("Because you like diamond stones", "Customers who viewed
   this also loved", "Popular with our customers").

## 15. Product diversity

Pure score ranking tends to return five near-identical gold nosepins. The top of the ranked list
(a pool of 4 × limit items) is re-ordered with **Maximal Marginal Relevance**:

```
next = argmax_{j ∈ pool \ picked}  [ λ · HybridScore(j)  −  (1 − λ) · max_{p ∈ picked} sim_content(j, p) ]
λ = 0.75
```

Scores are not changed; only the order changes.

**Example.** Using the five candidates from §10 (α = 0.4) with these content similarities:
sim(A,C) = 0.9, sim(A,E) = 0.5, sim(A,B) = 0.3, sim(C,E) = 0.3, sim(B,C) = 0.2, sim(B,E) = 0.2, and all pairs with D = 0.1.

| Step | Picked so far | MMR value of each remaining candidate | Choice |
|---|---|---|---|
| 1 | – | C 0.608, A 0.570, B 0.456, E 0.225, D 0.180 | C |
| 2 | C | B 0.456−0.050 = **0.406**, A 0.570−0.225 = 0.345, D 0.180−0.025 = 0.155, E 0.225−0.075 = 0.150 | B |
| 3 | C, B | A 0.570−0.225 = **0.345**, D 0.155, E 0.225−0.075 = 0.150 | A |
| 4 | C, B, A | D **0.155**, E 0.225−0.125 = 0.100 | D |
| 5 | C, B, A, D | E | E |

Final order: **C, B, A, D, E** (pure score order would be C, A, B, E, D). A is pushed down because it is
almost the same piece as C. This sequence was reproduced with `HybridRecommender.diversify`.

## 16. Performance optimisation

- **In-memory model snapshot.** The catalogue vectors, the item-item table and popularity are built once and cached
  for 300 s (`RECO_CACHE_TTL`). Concurrent requests share a single build (stampede protection).
- **Sparse vectors and sparse pair enumeration.** Item pairs are only enumerated within each visitor's
  row, never for all N² product pairs.
- **Bounded work per request.** Top-K = 20 neighbours per item, at most 200 candidates, a pool of 4 × limit for MMR,
  and limits are clamped to 24.
- **Precomputation job.** `recommendations.refresh` runs every 30 minutes. It rebuilds the model and persists
  `ProductPopularity` (trending, most-viewed and bestseller lists) and `ProductSimilarity` (content
  top-K) so the database can serve them with indexed queries.
- **Database indexes** on `ProductInteraction` (`userId, productId`), (`sessionId, productId`),
  (`productId, eventType, createdAt`) and on popularity columns.
- **Fire-and-forget logging.** Recommendation logging never delays the response.

## 17. Algorithm limitations

- **Implicit feedback only.** Views are a weak and noisy signal. The model cannot tell "viewed and disliked"
  from "viewed and liked".
- **Fixed hand-tuned weights.** Feature weights, event weights, α and the half-life were chosen by judgement, not
  learned from data. With enough traffic they should be tuned with the metrics below.
- **Single-node cache.** The snapshot lives in each server process. With several instances, each builds its own
  copy (correct, but redundant work).
- **Catalogue scale.** The design is comfortable up to tens of thousands of products and interactions. Much larger
  catalogues would need approximate nearest-neighbour search and an offline training pipeline.
- **Session-based guests.** Clearing cookies starts a new history, and shared devices mix tastes.
- **Popularity feedback loop.** Popular items get shown more, and so get more popular. MMR and the
  freshness term limit this but don't remove it.
- **No explicit negative signals.** WISHLIST_REMOVE and CART_REMOVE are recorded but not yet used as
  negative evidence.

## 18. Evaluation metrics

Data collected for evaluation: `RecommendationLog` (every list served, with strategy and α) and
`ProductInteraction` (clicks, cart adds, purchases).

**Online metrics** (shown on the admin dashboard, `GET /api/admin/recommendations/analytics`):

| Metric | Definition |
|---|---|
| Impressions | Products returned in recommendation lists |
| Click-through rate (CTR) | RECOMMENDATION_CLICK events ÷ impressions |
| Conversion rate | Clicks followed by a cart add or purchase of the same product by the same visitor ÷ clicks |
| Strategy mix | Share of lists served as HYBRID / CONTENT_BASED / POPULARITY / NEW_ARRIVALS |

Rates are reported as "not available" (null), not 0 %, when there is no denominator.

**Offline metrics** (recommended for tuning α and the weights, using a time-based split of the interactions):

```
Precision@K = |recommended top-K ∩ relevant| / K
Recall@K    = |recommended top-K ∩ relevant| / |relevant|
HitRate@K   = share of users with at least one relevant item in the top K
NDCG@K      = DCG@K / IDCG@K,   DCG@K = Σ_{k=1..K} rel_k / log₂(k + 1)
Coverage    = distinct products recommended / eligible products
Intra-list diversity = 1 − mean pairwise content similarity within a list
```
