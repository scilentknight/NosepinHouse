/**
 * Small in-process TTL + LRU cache for computed recommendation lists and model snapshots.
 * Per-user entries live only in server memory (never in a shared/public HTTP cache).
 */
export class RecommendationCache {
  constructor({ ttlSeconds = 300, maxEntries = 2000 } = {}) {
    this.ttlMs = ttlSeconds * 1000;
    this.maxEntries = maxEntries;
    this.store = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt < Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh LRU position.
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key, value, ttlMs = this.ttlMs) {
    if (this.store.has(key)) this.store.delete(key);
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
    while (this.store.size > this.maxEntries) this.store.delete(this.store.keys().next().value);
    return value;
  }

  async getOrCompute(key, compute, ttlMs) {
    const hit = this.get(key);
    if (hit !== undefined) return hit;
    return this.set(key, await compute(), ttlMs);
  }

  /** Drops every key with the given prefix (e.g. "user:42:" after that user interacts). */
  invalidatePrefix(prefix) {
    for (const key of [...this.store.keys()]) if (key.startsWith(prefix)) this.store.delete(key);
  }

  clear() {
    this.store.clear();
  }
}

export default RecommendationCache;
