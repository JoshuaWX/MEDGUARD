/**
 * Shared response cache for Edge Functions (in-memory + Supabase table).
 *
 * WHY:
 *   Public read endpoints (reviewed warnings, response points, nearby
 *   facilities) are called on every app open/area change, and upstream calls
 *   (Overpass, Nominatim, weather/AQI) are slow and rate-limited. Caching cuts
 *   database/upstream load, and single-flight coalescing prevents a cache-expiry
 *   stampede from sending N identical upstream requests.
 *
 * LAYERS:
 *   1. Per-isolate memory cache (short TTL, capped at 30s) — avoids even the
 *      Supabase round-trip for bursty traffic on the same worker.
 *   2. Shared `edge_response_cache` table (or a custom store, e.g. intel_cache)
 *      — survives across isolates/regions and is the source of truth.
 *   3. Single-flight map — concurrent misses for the same key share one loader.
 *   4. Optional stale-if-error: if the loader fails and a stale row is still
 *      within `staleTtlSeconds`, serve it (marked `cache: 'stale'`).
 *
 * Cache failures are never fatal: a missing table/network error falls through
 * to the loader.
 */

export interface CachedResponseRow {
  payload: unknown;
  status: number;
  expiresAt: number; // epoch ms
}

export interface CacheStore {
  get(key: string): Promise<CachedResponseRow | null>;
  set(key: string, payload: unknown, status: number, ttlSeconds: number): Promise<void>;
}

export interface ResponseCacheOptions {
  /** How long a stored response is considered fresh. */
  ttlSeconds: number;
  /** How long past expiry a stale response may be served if the loader fails. */
  staleTtlSeconds?: number;
  /** Override the per-isolate memory TTL (defaults to ttlSeconds, capped at 30s). */
  memoryTtlSeconds?: number;
  /**
   * Optional per-payload TTL override. Return 0 to skip caching this payload
   * (e.g. a transient empty upstream result); return a smaller TTL to cache it
   * only briefly.
   */
  ttlFor?: (payload: unknown) => number;
}

export type CacheState = 'hit' | 'miss' | 'stale';

export interface CachedResult<T> {
  payload: T;
  status: number;
  cache: CacheState;
}

// Minimal structural type so this helper works with any Supabase client.
interface AdminLike {
  // deno-lint-ignore no-explicit-any
  from: (table: string) => any;
}

const MEMORY_TTL_CAP_MS = 30_000;
const MEMORY_MAX_ENTRIES = 250;

type MemoryEntry = {
  payload: unknown;
  status: number;
  expiresAt: number;
  staleUntil: number;
};

const memory = new Map<string, MemoryEntry>();
const inflight = new Map<string, Promise<CachedResult<unknown>>>();

function memoryGet(key: string): { entry: MemoryEntry; fresh: boolean } | null {
  const entry = memory.get(key);
  if (!entry) return null;
  const now = Date.now();
  if (now > entry.staleUntil) {
    memory.delete(key);
    return null;
  }
  return { entry, fresh: now <= entry.expiresAt };
}

function memorySet(
  key: string,
  payload: unknown,
  status: number,
  ttlSeconds: number,
  staleTtlSeconds: number,
  memoryTtlSeconds?: number,
): void {
  const now = Date.now();
  const requestedTtlMs = Math.max(1, memoryTtlSeconds ?? ttlSeconds) * 1000;
  const freshForMs = Math.min(requestedTtlMs, MEMORY_TTL_CAP_MS);
  const staleUntil = now + Math.max(freshForMs, (ttlSeconds + staleTtlSeconds) * 1000);
  memory.delete(key);
  memory.set(key, { payload, status, expiresAt: now + freshForMs, staleUntil });
  if (memory.size > MEMORY_MAX_ENTRIES) {
    const oldest = memory.keys().next().value;
    if (oldest !== undefined) memory.delete(oldest);
  }
}

/** Test-only: clear in-memory cache and in-flight map. */
export function __resetResponseCacheForTests(): void {
  memory.clear();
  inflight.clear();
}

/**
 * Run `loader` behind the cache. Concurrent calls for the same key share one
 * in-flight loader (single-flight), so a cache expiry cannot stampede upstream.
 */
export async function withResponseCache<T>(
  store: CacheStore | null | undefined,
  key: string,
  options: ResponseCacheOptions,
  loader: () => Promise<{ payload: T; status?: number }>,
): Promise<CachedResult<T>> {
  const mem = memoryGet(key);
  if (mem?.fresh) {
    return { payload: mem.entry.payload as T, status: mem.entry.status, cache: 'hit' };
  }

  const pending = inflight.get(key);
  if (pending) return pending as Promise<CachedResult<T>>;

  const run = (async (): Promise<CachedResult<T>> => {
    let stale: CachedResponseRow | null = mem
      ? { payload: mem.entry.payload, status: mem.entry.status, expiresAt: mem.entry.expiresAt }
      : null;

    if (store) {
      let row: CachedResponseRow | null = null;
      try {
        row = await store.get(key);
      } catch {
        row = null;
      }
      if (row) {
        if (row.expiresAt > Date.now()) {
          memorySet(key, row.payload, row.status, options.ttlSeconds, options.staleTtlSeconds ?? 0);
          return { payload: row.payload as T, status: row.status, cache: 'hit' };
        }
        if (!stale || row.expiresAt > stale.expiresAt) stale = row;
      }
    }

    try {
      const fresh = await loader();
      const status = fresh.status ?? 200;
      const ttl = options.ttlFor ? Math.max(0, options.ttlFor(fresh.payload)) : options.ttlSeconds;
      if (ttl > 0) {
        if (store) {
          try {
            await store.set(key, fresh.payload, status, ttl);
          } catch {
            // Cache writes are best-effort.
          }
        }
        memorySet(key, fresh.payload, status, ttl, options.staleTtlSeconds ?? 0, options.memoryTtlSeconds);
      }
      return { payload: fresh.payload as T, status, cache: 'miss' };
    } catch (error) {
      const staleTtlSeconds = options.staleTtlSeconds ?? 0;
      if (stale && staleTtlSeconds > 0 && Date.now() <= stale.expiresAt + staleTtlSeconds * 1000) {
        return { payload: stale.payload as T, status: stale.status, cache: 'stale' };
      }
      throw error;
    }
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, run as Promise<CachedResult<unknown>>);
  return run;
}

/** Supabase-table backed store for `public.edge_response_cache`. */
export function createSupabaseCacheStore(
  admin: AdminLike | null | undefined,
  table = 'edge_response_cache',
): CacheStore | null {
  if (!admin) return null;
  return {
    async get(key: string): Promise<CachedResponseRow | null> {
      try {
        const { data, error } = await admin
          .from(table)
          .select('payload, status_code, expires_at')
          .eq('cache_key', key)
          .maybeSingle();
        if (error || !data) return null;
        const expiresAt = Date.parse(String(data.expires_at ?? ''));
        if (!Number.isFinite(expiresAt)) return null;
        return {
          payload: data.payload,
          status: Number(data.status_code ?? 200),
          expiresAt,
        };
      } catch {
        return null;
      }
    },
    async set(key: string, payload: unknown, status: number, ttlSeconds: number): Promise<void> {
      try {
        const now = new Date();
        const expiresAt = new Date(now.getTime() + ttlSeconds * 1000).toISOString();
        await admin.from(table).upsert({
          cache_key: key,
          payload,
          status_code: status,
          expires_at: expiresAt,
          updated_at: now.toISOString(),
        }, { onConflict: 'cache_key' });
      } catch {
        // Cache writes are best-effort.
      }
    },
  };
}

/** Standard cache headers for cacheable public read responses. */
export function publicCacheHeaders(
  cache: CacheState,
  ttlSeconds: number,
  staleSeconds = 300,
): Record<string, string> {
  const sMaxAge = Math.max(1, Math.min(ttlSeconds, 3600));
  return {
    'Cache-Control': `public, max-age=${Math.min(30, sMaxAge)}, s-maxage=${sMaxAge}, stale-while-revalidate=${staleSeconds}`,
    'X-MedGuard-Cache': cache,
  };
}
