/** A small LRU cache with per-entry expiry, used for air readings and plans. */

/** A key-value cache that forgets its oldest and expired entries. */
export interface Cache<T> {
  get(key: string): T | undefined;
  set(key: string, value: T): void;
  readonly size: number;
}

/** How big the cache may grow, how long entries live, and the clock (a test double in tests). */
export interface CacheOptions {
  maxEntries?: number;
  ttlMs?: number;
  now?: () => number;
}

/** Small in-memory LRU cache with per-entry expiry. Memory stays bounded by `maxEntries`. */
export function createCache<T>({
  maxEntries = 100,
  ttlMs = 60 * 60_000,
  now = Date.now,
}: CacheOptions = {}): Cache<T> {
  const entries = new Map<string, { value: T; expires: number }>();

  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      entries.delete(key);
      if (entry.expires <= now()) return undefined;
      entries.set(key, entry); // Re-insert to mark as most recently used.
      return entry.value;
    },
    set(key, value) {
      entries.delete(key);
      entries.set(key, { value, expires: now() + ttlMs });
      if (entries.size > maxEntries) {
        // Maps iterate in insertion order, so the first key is the least recently used.
        entries.delete(entries.keys().next().value as string);
      }
    },
    get size() {
      return entries.size;
    },
  };
}
