/**
 * Small in-memory cache for provider responses: one entry per key, concurrent callers share one request,
 * and a failed refresh falls back to the last good value (marked stale) for a limited time.
 * It lives per server instance; the CDN `Cache-Control` headers on the routes do the cross-instance work.
 */

export interface Cached<T> {
  value: T;
  stale: boolean;
  ageSeconds: number;
}

interface Entry {
  value: unknown;
  at: number;
}

const MAX_ENTRIES = 400;

export function createCache(now: () => number = Date.now) {
  const entries = new Map<string, Entry>();
  const inflight = new Map<string, Promise<unknown>>();

  async function load<T>(key: string, ttlMs: number, staleMs: number, loader: () => Promise<T>): Promise<Cached<T>> {
    const hit = entries.get(key);
    if (hit && now() - hit.at < ttlMs) return { value: hit.value as T, stale: false, ageSeconds: Math.round((now() - hit.at) / 1000) };

    let pending = inflight.get(key) as Promise<T> | undefined;
    if (!pending) {
      pending = loader().finally(() => inflight.delete(key));
      inflight.set(key, pending);
    }
    try {
      const value = await pending;
      entries.delete(key);
      entries.set(key, { value, at: now() });
      if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value as string);
      return { value, stale: false, ageSeconds: 0 };
    } catch (error) {
      const last = entries.get(key);
      if (last && now() - last.at < ttlMs + staleMs) return { value: last.value as T, stale: true, ageSeconds: Math.round((now() - last.at) / 1000) };
      throw error;
    }
  }

  return { load, clear: () => entries.clear() };
}

export type MarketCache = ReturnType<typeof createCache>;
