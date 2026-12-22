import { assertEquals } from 'jsr:@std/assert@1';
import {
  __resetResponseCacheForTests,
  createSupabaseCacheStore,
  publicCacheHeaders,
  withResponseCache,
  type CacheStore,
  type CachedResponseRow,
} from '../response-cache.ts';

function fakeStore(initial: Record<string, CachedResponseRow> = {}) {
  const rows = new Map<string, CachedResponseRow>(Object.entries(initial));
  const store: CacheStore & { rows: Map<string, CachedResponseRow>; sets: number } = {
    rows,
    sets: 0,
    async get(key) {
      return rows.get(key) ?? null;
    },
    async set(key, payload, status, ttlSeconds) {
      store.sets += 1;
      rows.set(key, { payload, status, expiresAt: Date.now() + ttlSeconds * 1000 });
    },
  };
  return store;
}

Deno.test('response cache: miss loads once, stores, then serves a hit', async () => {
  __resetResponseCacheForTests();
  const store = fakeStore();
  let loads = 0;
  const loader = async () => {
    loads += 1;
    return { payload: { value: 42 } };
  };

  const first = await withResponseCache(store, 'test:hit', { ttlSeconds: 60 }, loader);
  assertEquals(first.cache, 'miss');
  assertEquals(first.payload, { value: 42 });
  assertEquals(loads, 1);
  assertEquals(store.sets, 1);

  const second = await withResponseCache(store, 'test:hit', { ttlSeconds: 60 }, loader);
  assertEquals(second.cache, 'hit');
  assertEquals(second.payload, { value: 42 });
  assertEquals(loads, 1);
});

Deno.test('response cache: concurrent misses share one in-flight load', async () => {
  __resetResponseCacheForTests();
  const store = fakeStore();
  let loads = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const loader = async () => {
    loads += 1;
    await gate;
    return { payload: { value: 'shared' } };
  };

  const pending = Array.from({ length: 8 }, () =>
    withResponseCache(store, 'test:single-flight', { ttlSeconds: 60 }, loader));
  release();
  const results = await Promise.all(pending);
  assertEquals(loads, 1);
  assertEquals(results.every((r) => (r.payload as { value: string }).value === 'shared'), true);
});

Deno.test('response cache: expired shared row is a miss and refreshes', async () => {
  __resetResponseCacheForTests();
  const store = fakeStore({
    'test:expired': { payload: { value: 'old' }, status: 200, expiresAt: Date.now() - 1000 },
  });
  const result = await withResponseCache(store, 'test:expired', { ttlSeconds: 60 }, async () => ({
    payload: { value: 'new' },
  }));
  assertEquals(result.cache, 'miss');
  assertEquals(result.payload, { value: 'new' });
  assertEquals(store.sets, 1);
});

Deno.test('response cache: serves stale within staleTtlSeconds when loader fails', async () => {
  __resetResponseCacheForTests();
  const store = fakeStore({
    'test:stale': { payload: { value: 'stale-but-useful' }, status: 200, expiresAt: Date.now() - 5000 },
  });
  const result = await withResponseCache(
    store,
    'test:stale',
    { ttlSeconds: 60, staleTtlSeconds: 3600 },
    async () => { throw new Error('upstream down'); },
  );
  assertEquals(result.cache, 'stale');
  assertEquals(result.payload, { value: 'stale-but-useful' });
});

Deno.test('response cache: rethrows when loader fails and no stale row exists', async () => {
  __resetResponseCacheForTests();
  const store = fakeStore();
  let threw = false;
  try {
    await withResponseCache(store, 'test:fail', { ttlSeconds: 60, staleTtlSeconds: 3600 }, async () => {
      throw new Error('upstream down');
    });
  } catch {
    threw = true;
  }
  assertEquals(threw, true);
});

Deno.test('response cache: store failures do not break the loader', async () => {
  __resetResponseCacheForTests();
  const store: CacheStore = {
    async get() { throw new Error('db down'); },
    async set() { throw new Error('db down'); },
  };
  const result = await withResponseCache(store, 'test:store-fail', { ttlSeconds: 60 }, async () => ({
    payload: { ok: true },
  }));
  assertEquals(result.cache, 'miss');
  assertEquals(result.payload, { ok: true });
});

Deno.test('response cache: supabase store adapter maps columns and swallows errors', async () => {
  const upserted: Array<Record<string, unknown>> = [];
  const admin = {
    from() {
      return {
        select() {
          return {
            eq() { return this; },
            async maybeSingle() {
              return {
                data: { payload: { a: 1 }, status_code: 200, expires_at: new Date(Date.now() + 60_000).toISOString() },
                error: null,
              };
            },
          };
        },
        async upsert(row: Record<string, unknown>) {
          upserted.push(row);
          return { error: null };
        },
      };
    },
  };
  const store = createSupabaseCacheStore(admin)!;
  const row = await store.get('k');
  assertEquals((row?.payload as { a: number }).a, 1);
  await store.set('k', { a: 2 }, 200, 120);
  assertEquals(upserted[0]?.cache_key, 'k');
  assertEquals(upserted[0]?.status_code, 200);
  assertEquals(createSupabaseCacheStore(null), null);
});

Deno.test('response cache: ttlFor can shorten or skip caching per payload', async () => {
  __resetResponseCacheForTests();
  const store = fakeStore();
  const short = await withResponseCache(
    store,
    'test:ttl-short',
    { ttlSeconds: 3600, ttlFor: (payload) => ((payload as { empty?: boolean }).empty ? 60 : 3600) },
    async () => ({ payload: { empty: true } }),
  );
  assertEquals(short.cache, 'miss');
  const stored = store.rows.get('test:ttl-short');
  assertEquals(Boolean(stored && stored.expiresAt <= Date.now() + 61_000), true);

  const skipped = await withResponseCache(
    store,
    'test:ttl-skip',
    { ttlSeconds: 3600, ttlFor: () => 0 },
    async () => ({ payload: { skip: true } }),
  );
  assertEquals(skipped.cache, 'miss');
  assertEquals(store.rows.has('test:ttl-skip'), false);
});

Deno.test('publicCacheHeaders emits bounded CDN/client cache directives', () => {
  const headers = publicCacheHeaders('hit', 120, 300);
  assertEquals(headers['X-MedGuard-Cache'], 'hit');
  assertEquals(headers['Cache-Control'], 'public, max-age=30, s-maxage=120, stale-while-revalidate=300');
  const longTtl = publicCacheHeaders('miss', 86400);
  assertEquals(longTtl['Cache-Control'].includes('s-maxage=3600'), true);
});
