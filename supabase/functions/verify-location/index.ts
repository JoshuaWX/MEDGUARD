import { serve } from 'std/http/server';
import { corsHeaders } from '../_shared/cors.ts';
import { createUserClient, tryCreateAdminClient } from '../_shared/supabase.ts';
import { enforceRateLimit } from '../_shared/rate-limit.ts';
import { detectNigerianState } from '../_shared/nigeria-geo.ts';
import {
  createSupabaseCacheStore,
  withResponseCache,
} from '../_shared/response-cache.ts';

type VerifyLocationRequest = {
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  observedAt?: string | null;
};

const VERIFY_LOCATION_RATE_LIMIT = { windowSeconds: 60, maxRequests: 20 };
// Nominatim's usage policy is a hard 1 request/second across ALL users and
// requires caching. Cache reverse-geocode results per ~1km grid cell for 30
// days; the offline Nigeria polygon lookup is always the authoritative state.
const REVERSE_GEOCODE_TTL_SECONDS = 30 * 24 * 60 * 60;

const NIGERIAN_STATES: Record<string, string> = {
  abia: 'Abia', adamawa: 'Adamawa', 'akwa ibom': 'Akwa Ibom', anambra: 'Anambra',
  bauchi: 'Bauchi', bayelsa: 'Bayelsa', benue: 'Benue', borno: 'Borno',
  'cross river': 'Cross River', delta: 'Delta', ebonyi: 'Ebonyi', edo: 'Edo',
  ekiti: 'Ekiti', enugu: 'Enugu', gombe: 'Gombe', imo: 'Imo', jigawa: 'Jigawa',
  kaduna: 'Kaduna', kano: 'Kano', katsina: 'Katsina', kebbi: 'Kebbi', kogi: 'Kogi',
  kwara: 'Kwara', lagos: 'Lagos', nasarawa: 'Nasarawa', niger: 'Niger', ogun: 'Ogun',
  ondo: 'Ondo', osun: 'Osun', oyo: 'Oyo', plateau: 'Plateau', rivers: 'Rivers',
  sokoto: 'Sokoto', taraba: 'Taraba', yobe: 'Yobe', zamfara: 'Zamfara',
  fct: 'Federal Capital Territory', 'federal capital territory': 'Federal Capital Territory',
  abuja: 'Federal Capital Territory',
};

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
}

function parseNumber(value: unknown): number | null {
  const numberValue = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(numberValue) ? numberValue : null;
}

function legacyCanonicalNigerianState(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const key = value.toLowerCase().replace(/\s+state$/i, '').replace(/\s+/g, ' ').trim();
  return NIGERIAN_STATES[key] ?? null;
}

async function reverseGeocode(latitude: number, longitude: number): Promise<{ state: string | null; address: string | null }> {
  const nominatim = new URL('https://nominatim.openstreetmap.org/reverse');
  nominatim.searchParams.set('format', 'jsonv2');
  nominatim.searchParams.set('lat', String(latitude));
  nominatim.searchParams.set('lon', String(longitude));
  nominatim.searchParams.set('zoom', '10');
  nominatim.searchParams.set('addressdetails', '1');

  const reverseRes = await fetch(nominatim, {
    headers: { 'User-Agent': 'MedGuard/1.0 (Supabase Edge Function)', Accept: 'application/json' },
    signal: AbortSignal.timeout(2500),
  });
  // Throw on upstream failure so a transient timeout is never cached for 30 days.
  if (!reverseRes.ok) throw new Error(`nominatim_${reverseRes.status}`);
  const reverseJson: any = await reverseRes.json();
  const addressParts = reverseJson?.address ?? {};
  const state = legacyCanonicalNigerianState(
    addressParts.state ?? addressParts.region ?? addressParts.state_district ?? addressParts.county ?? addressParts.province,
  );
  return {
    state,
    address: typeof reverseJson?.display_name === 'string' ? reverseJson.display_name : null,
  };
}

const REVERSE_GEOCODE_FAILURE_TTL_SECONDS = 5 * 60;

async function cachedReverseGeocode(latitude: number, longitude: number): Promise<{ state: string | null; address: string | null }> {
  const gridLat = Math.round(latitude * 100) / 100;
  const gridLon = Math.round(longitude * 100) / 100;
  const cacheKey = `verify-location:reverse:${gridLat.toFixed(2)}|${gridLon.toFixed(2)}`;
  const store = createSupabaseCacheStore(tryCreateAdminClient());
  try {
    const result = await withResponseCache(
      store,
      cacheKey,
      { ttlSeconds: REVERSE_GEOCODE_TTL_SECONDS },
      async () => ({ payload: await reverseGeocode(latitude, longitude) }),
    );
    return result.payload;
  } catch {
    // Negative-cache a brief failure so a slow/unreachable Nominatim is not
    // retried on every location update. The offline Nigeria lookup is authoritative.
    try {
      await store?.set(cacheKey, { state: null, address: null, unavailable: true }, 503, REVERSE_GEOCODE_FAILURE_TTL_SECONDS);
    } catch {
      // best effort
    }
    return { state: null, address: null };
  }
}

function parseObservedAt(value: unknown): string {
  if (typeof value !== 'string') return new Date().toISOString();
  const timestamp = Date.parse(value);
  // Do not accept timestamps meaningfully far from the current time. They are
  // ordering metadata, never a client-controlled source of truth.
  if (!Number.isFinite(timestamp) || Math.abs(Date.now() - timestamp) > 24 * 60 * 60 * 1000) {
    return new Date().toISOString();
  }
  return new Date(timestamp).toISOString();
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, { status: 405 });

  try {
    const payload = await req.json().catch(() => null) as VerifyLocationRequest | null;
    if (!payload) return jsonResponse({ error: 'A JSON request body is required' }, { status: 400 });

    const latitude = parseNumber(payload.latitude);
    const longitude = parseNumber(payload.longitude);
    const accuracyMeters = parseNumber(payload.accuracyMeters);
    if (latitude == null || longitude == null) {
      return jsonResponse({ error: 'latitude and longitude are required' }, { status: 400 });
    }
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return jsonResponse({ error: 'invalid latitude/longitude range' }, { status: 400 });
    }
    if (accuracyMeters != null && (accuracyMeters < 0 || accuracyMeters > 100000)) {
      return jsonResponse({ error: 'invalid accuracy range' }, { status: 400 });
    }

    const authHeader = req.headers.get('Authorization');
    const userClient = authHeader ? createUserClient(req) : null;
    const { data: userData } = userClient ? await userClient.auth.getUser() : { data: { user: null } };
    const userId = userData?.user?.id ?? null;

    const rate = await enforceRateLimit(req, {
      bucket: 'verify-location',
      windowSeconds: VERIFY_LOCATION_RATE_LIMIT.windowSeconds,
      maxRequests: VERIFY_LOCATION_RATE_LIMIT.maxRequests,
      userId,
    });
    if (rate && !rate.allowed) {
      return jsonResponse(
        { error: 'Too many location verification requests. Please wait and try again.', retryAfterSeconds: rate.retryAfterSeconds },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } },
      );
    }

    // Reverse geocoding is cached per ~1km cell (Nominatim policy: 1 req/s and
    // cache results). The offline Nigeria polygon lookup is authoritative for
    // the state, so a cache/upstream failure never blocks verification.
    const reverse = await cachedReverseGeocode(latitude, longitude);
    let detectedState: string | null = detectNigerianState(latitude, longitude) ?? reverse.state;
    const address = reverse.address;
    if (!detectedState) {
      return jsonResponse({ error: 'Location is outside a supported Nigerian state' }, { status: 422 });
    }

    const observedAt = parseObservedAt(payload.observedAt);
    if (userClient && userId) {
      const { error: persistError } = await userClient.rpc('record_verified_location', {
        p_state: detectedState,
        p_latitude: latitude,
        p_longitude: longitude,
        p_accuracy_meters: accuracyMeters,
        p_observed_at: observedAt,
      });
      if (persistError) {
        return jsonResponse({ error: 'Unable to save verified location' }, { status: 500 });
      }
    }

    return jsonResponse({
      latitude,
      longitude,
      detectedState,
      address,
      observedAt,
      persisted: Boolean(userId),
    });
  } catch {
    return jsonResponse({ error: 'Unexpected error while verifying location' }, { status: 500 });
  }
});
