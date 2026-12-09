import { SimilarityCalculator } from "./SimilarityCalculator.js";
import { InteractionProcessor } from "./InteractionProcessor.js";

/**
 * Item-based collaborative filtering on the implicit-feedback matrix R.
 *
 *   sim(i, j)  = cosine(R[:, i], R[:, j]) · n_ij / (n_ij + shrink)
 *                (n_ij = users who interacted with both; shrinkage damps pairs seen by 1–2 users)
 *
 *   CF(u, j)   = Σ_{i ∈ I(u)} r(u,i) · sim(i, j)  /  Σ_{i ∈ I(u)} r(u,i)
 *
 * i.e. the interaction-weighted average similarity between j and everything u engaged with;
 * it lies in [0, 1]. Item-based CF was chosen over user-based because jewellery shoppers
 * interact with few items (sparse rows), item columns are more stable, and the item–item
 * table can be precomputed once per refresh instead of per request.
 */
export class CollaborativeRecommender {
  constructor(config) {
    this.config = config;
    this.neighbourTable = new Map(); // itemId -> Map<itemId, sim>
    this.userCount = 0;
  }

  fit(matrix) {
    this.userCount = matrix.size;
    const columns = InteractionProcessor.itemColumns(matrix);
    const norms = new Map();
    for (const [item, column] of columns) norms.set(item, SimilarityCalculator.norm(column));

    // Only item pairs that share at least one user can have non-zero similarity, so we
    // enumerate pairs per user row rather than all N² item pairs (sparse-friendly).
    const coCounts = new Map();
    for (const row of matrix.values()) {
      const items = [...row.keys()];
      for (let a = 0; a < items.length; a++) {
        for (let b = a + 1; b < items.length; b++) {
          const [x, y] = items[a] < items[b] ? [items[a], items[b]] : [items[b], items[a]];
          const key = `${x}:${y}`;
          coCounts.set(key, (coCounts.get(key) ?? 0) + 1);
        }
      }
    }

    const table = new Map();
    const add = (i, j, s) => {
      const row = table.get(i) ?? new Map();
      row.set(j, s);
      table.set(i, row);
    };
    for (const [key, n] of coCounts) {
      if (n < this.config.cfMinCoUsers) continue;
      const [x, y] = key.split(":").map(Number);
      const raw = SimilarityCalculator.cosine(columns.get(x), columns.get(y), norms.get(x), norms.get(y));
      const shrunk = raw * (n / (n + this.config.cfShrinkage));
      if (shrunk <= 0) continue;
      add(x, y, shrunk);
      add(y, x, shrunk);
    }
    // Keep only the top-K neighbours per item to bound memory.
    for (const [item, row] of table) {
      const top = [...row.entries()].sort((a, b) => b[1] - a[1]).slice(0, this.config.similarityTopK);
      table.set(item, new Map(top));
    }
    this.neighbourTable = table;
    return this;
  }

  neighbours(itemId) {
    return this.neighbourTable.get(itemId) ?? new Map();
  }

  /** Candidate items reachable from the user's items through CF neighbours. */
  candidatesFor(userRow) {
    const out = new Set();
    for (const item of userRow?.keys() ?? []) for (const j of this.neighbours(item).keys()) out.add(j);
    return out;
  }

  /** CF(u, j) for each candidate j. Empty map when the user has no history (cold start). */
  scoreCandidates(userRow, candidateIds) {
    const scores = new Map();
    if (!userRow || userRow.size === 0) return scores;
    let totalWeight = 0;
    for (const w of userRow.values()) totalWeight += w;
    if (totalWeight === 0) return scores;
    for (const j of candidateIds) {
      let sum = 0;
      for (const [i, r] of userRow) {
        if (i === j) continue;
        const sim = this.neighbourTable.get(i)?.get(j);
        if (sim) sum += r * sim;
      }
      if (sum > 0) scores.set(j, sum / totalWeight);
    }
    return scores;
  }

  /** "Customers who engaged with X also engaged with …" for a single source item. */
  scoreForItem(itemId, candidateIds) {
    const row = this.neighbours(itemId);
    const scores = new Map();
    for (const j of candidateIds) {
      const sim = row.get(j);
      if (sim) scores.set(j, sim);
    }
    return scores;
  }
}

export default CollaborativeRecommender;
