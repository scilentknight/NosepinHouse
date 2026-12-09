/**
 * Vector math for the recommender. Vectors are sparse: Map<featureKey, number>.
 *
 *   cosine(A, B) = (A · B) / (‖A‖ × ‖B‖)
 *
 * Every function is pure and side-effect free (unit-tested in tests/recommendation).
 */
export class SimilarityCalculator {
  static dot(a, b) {
    if (!a || !b) return 0;
    // Iterate the smaller vector for O(min(|a|,|b|)).
    const [small, large] = a.size <= b.size ? [a, b] : [b, a];
    let sum = 0;
    for (const [key, value] of small) {
      const other = large.get(key);
      if (other !== undefined) sum += value * other;
    }
    return sum;
  }

  static norm(v) {
    if (!v) return 0;
    let sum = 0;
    for (const value of v.values()) sum += value * value;
    return Math.sqrt(sum);
  }

  /** Cosine similarity in [-1, 1]; 0 when either vector is empty/zero. */
  static cosine(a, b, normA, normB) {
    const na = normA ?? SimilarityCalculator.norm(a);
    const nb = normB ?? SimilarityCalculator.norm(b);
    if (na === 0 || nb === 0) return 0;
    const value = SimilarityCalculator.dot(a, b) / (na * nb);
    // Clamp floating-point drift (e.g. 1.0000000002).
    return Math.max(-1, Math.min(1, value));
  }

  /** Returns a copy scaled to unit length (‖v‖ = 1). */
  static l2Normalize(v) {
    const n = SimilarityCalculator.norm(v);
    const out = new Map();
    if (n === 0) return out;
    for (const [key, value] of v) out.set(key, value / n);
    return out;
  }

  /** out += v × factor (in place). */
  static addScaled(out, v, factor = 1) {
    for (const [key, value] of v) out.set(key, (out.get(key) ?? 0) + value * factor);
    return out;
  }

  /**
   * Min–max normalisation of a Map<id, score> into [0, 1].
   * If all scores are equal (and > 0) they all map to 1; an all-zero map stays 0.
   */
  static minMax(scores) {
    const out = new Map();
    if (!scores.size) return out;
    let min = Infinity;
    let max = -Infinity;
    for (const s of scores.values()) {
      if (s < min) min = s;
      if (s > max) max = s;
    }
    const range = max - min;
    for (const [id, s] of scores) {
      out.set(id, range > 0 ? (s - min) / range : max > 0 ? 1 : 0);
    }
    return out;
  }

  /** Divides by the maximum (keeps 0 meaning "no evidence"); result in [0, 1] for non-negative input. */
  static maxNormalize(scores) {
    const out = new Map();
    let max = 0;
    for (const s of scores.values()) if (s > max) max = s;
    for (const [id, s] of scores) out.set(id, max > 0 ? Math.max(0, s) / max : 0);
    return out;
  }
}

export default SimilarityCalculator;
