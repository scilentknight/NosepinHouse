const DAY_MS = 86400000;

/**
 * Builds the user–item interaction matrix R from raw events.
 *
 *   r(u, i) = log(1 + Σ_e  w(type_e) · 2^(−age_e / halfLife))
 *
 *  - w(type) comes from RecommendationConfig.interactionWeights (view 1, wishlist 3, cart 4,
 *    purchase 5); a RATING event uses its star value (1–5) as the weight.
 *  - Exponential time decay makes recent behaviour count more (half-life in days).
 *  - log(1 + x) dampens repeated events so 30 views of one item don't drown out a purchase.
 *  - "Removal" events (WISHLIST_REMOVE, CART_REMOVE) carry no weight.
 */
export class InteractionProcessor {
  constructor(config) {
    this.weights = config.interactionWeights;
    this.halfLifeDays = config.halfLifeDays;
  }

  eventWeight(event) {
    if (event.type === "RATING") {
      const stars = Number(event.rating ?? event.weight);
      return stars >= 1 && stars <= 5 ? stars : 0;
    }
    return this.weights[event.type] ?? 0;
  }

  decay(timestamp, now) {
    if (!timestamp || !this.halfLifeDays) return 1;
    const ageDays = Math.max(0, (now - new Date(timestamp).getTime()) / DAY_MS);
    return Math.pow(2, -ageDays / this.halfLifeDays);
  }

  /**
   * @param {Array<{ userKey: string|number, productId: number, type: string, at?: Date|string, rating?: number }>} events
   * @returns {{ matrix: Map<userKey, Map<productId, number>>, purchased: Map<userKey, Set<productId>> }}
   */
  buildMatrix(events, now = Date.now()) {
    const raw = new Map();
    const purchased = new Map();
    for (const event of events) {
      const weight = this.eventWeight(event);
      if (weight <= 0 || event.userKey == null || event.productId == null) continue;
      const user = event.userKey;
      const row = raw.get(user) ?? new Map();
      row.set(event.productId, (row.get(event.productId) ?? 0) + weight * this.decay(event.at, now));
      raw.set(user, row);
      if (event.type === "PURCHASE") {
        const set = purchased.get(user) ?? new Set();
        set.add(event.productId);
        purchased.set(user, set);
      }
    }
    const matrix = new Map();
    for (const [user, row] of raw) {
      const out = new Map();
      for (const [item, value] of row) out.set(item, Math.log1p(value));
      matrix.set(user, out);
    }
    return { matrix, purchased };
  }

  /** Transposes R into item → (user → r) columns, used by item-based CF. */
  static itemColumns(matrix) {
    const columns = new Map();
    for (const [user, row] of matrix) {
      for (const [item, value] of row) {
        const column = columns.get(item) ?? new Map();
        column.set(user, value);
        columns.set(item, column);
      }
    }
    return columns;
  }
}

export default InteractionProcessor;
