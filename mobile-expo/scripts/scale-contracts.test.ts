import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const repo = process.cwd();
const readRepo = (path: string) => readFileSync(join(repo, path), 'utf8');

test('public read edge functions use shared cache with single-flight and bounded headers', () => {
  const cache = readRepo('supabase/functions/_shared/response-cache.ts');
  assert.match(cache, /withResponseCache/);
  assert.match(cache, /const inflight = new Map/);
  assert.match(cache, /s-maxage=/);
  assert.match(cache, /stale-while-revalidate=/);

  for (const fn of ['public-cholera-pathway', 'nearby-facilities', 'verify-location', 'intel']) {
    const source = readRepo(`supabase/functions/${fn}/index.ts`);
    assert.match(source, /withResponseCache/, `${fn} should use withResponseCache`);
    assert.match(source, /createSupabaseCacheStore/, `${fn} should use the shared cache store`);
  }
});

test('intel cache never stores personalBrain and authenticated responses are private', () => {
  const intel = readRepo('supabase/functions/intel/index.ts');
  assert.match(intel, /private, no-store/);
  assert.match(intel, /intelCacheHeaders/);
  const buildIdx = intel.indexOf('const response = ');
  const cacheIdx = intel.lastIndexOf('withResponseCache(');
  assert.ok(buildIdx > 0 && cacheIdx > buildIdx);
  // The cached area payload literal must not contain personalBrain (comments may mention it).
  const literalStart = intel.indexOf('{', buildIdx);
  let depth = 0;
  let literalEnd = -1;
  for (let i = literalStart; i < intel.length; i++) {
    if (intel[i] === '{') depth++;
    else if (intel[i] === '}') {
      depth--;
      if (depth === 0) { literalEnd = i; break; }
    }
  }
  assert.ok(literalEnd > literalStart);
  assert.doesNotMatch(intel.slice(literalStart, literalEnd), /personalBrain/);
  assert.match(intel.slice(cacheIdx), /attachPersonalBrain\(/);
});

test('client edge invokes pass timeout/signal to functions-js and no longer race timers', () => {
  const edge = readRepo('mobile-expo/src/services/edge.ts');
  assert.match(edge, /supabase\.functions\.invoke\(name, \{[\s\S]{0,200}timeout,/);
  assert.match(edge, /signal: options\.signal/);
  assert.doesNotMatch(edge, /Promise\.race\(/);
});

test('reviewed warnings and response points use a non-personal read-through cache', () => {
  const service = readRepo('mobile-expo/src/services/choleraPathway.ts');
  assert.match(service, /readPublicCache/);
  assert.match(service, /writePublicCache/);
  assert.match(service, /WARNINGS_CACHE_NAMESPACE/);
  assert.match(service, /RESPONSE_POINTS_CACHE_NAMESPACE/);
  assert.match(service, /const inFlight = new Map/);
  assert.match(service, /force\?: boolean/);
});

test('foreground location verification is throttled by time and distance', () => {
  const context = readRepo('mobile-expo/src/hooks/LocationContext.tsx');
  assert.match(context, /VERIFY_MIN_INTERVAL_MS/);
  assert.match(context, /VERIFY_MIN_DISTANCE_M/);
  assert.match(context, /confirmLocation\(point, true\)/);
});

test('scale migration adds shared cache table, cleanup cron, and hot-path indexes', () => {
  const migration = readRepo('supabase/migrations/20261221000000_scale_caching_and_indexes.sql');
  assert.match(migration, /create table if not exists public\.edge_response_cache/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /revoke all on table public\.edge_response_cache from anon, authenticated/);
  assert.match(migration, /idx_health_posts_published_active/);
  assert.match(migration, /idx_risk_forecast_valid_generated/);
  assert.match(migration, /cleanup-edge-response-cache/);
  assert.match(migration, /cleanup-api-rate-limits/);
});
