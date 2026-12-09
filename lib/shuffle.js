/**
 * Deterministic shuffling for the homepage discovery feed.
 *
 * mulberry32 is a small, well-distributed 32-bit PRNG; the same seed always yields the same
 * sequence, so a visitor's feed order is stable for their whole session (pagination never
 * repeats or skips a product) while different sessions see different orders.
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates shuffle (unbiased), returning a new array; O(n), no ORDER BY RAND() needed. */
export function seededShuffle(items, seed) {
  const out = [...items];
  const random = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const MAX_SEED = 2 ** 31 - 1;

export function parseSeed(value) {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n > 0 && n <= MAX_SEED ? n : null;
}
