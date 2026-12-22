import { serve } from 'std/http/server';
import { corsHeaders } from '../_shared/cors.ts';
import { enforceRateLimit } from '../_shared/rate-limit.ts';
import { createAdminClient, createUserClient } from '../_shared/supabase.ts';
import {
  createSupabaseCacheStore,
  publicCacheHeaders,
  withResponseCache,
  type CacheState,
} from '../_shared/response-cache.ts';
import {
  assessCholeraUrgency,
  CHOLERA_RULE_VERSION,
  publicWarningState,
  resolveGeographicRelevance,
  type CholeraUrgencyAnswers,
} from '../_shared/cholera-pathway.ts';

type PublicAction = 'warnings' | 'urgency_check' | 'response_points' | 'create_handoff' | 'my_handoffs' | 'submit_community_report';

type PublicRequest = {
  action?: PublicAction;
  state?: unknown;
  lga?: unknown;
  locale?: unknown;
  includeTraining?: unknown;
  answers?: unknown;
  responsePointId?: unknown;
  warningId?: unknown;
  consent?: unknown;
  consentVersion?: unknown;
  callbackPhone?: unknown;
  observation?: unknown;
  acknowledgement?: unknown;
};

function response(body: unknown, status = 200, extraHeaders: HeadersInit = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

// Public read responses (reviewed warnings, verified response points) change
// rarely and are fetched on every app open/area change. Cache them briefly at
// the edge + CDN; writes and urgency checks stay uncached.
const WARNINGS_CACHE_TTL_SECONDS = 60;
const RESPONSE_POINTS_CACHE_TTL_SECONDS = 300;
const PUBLIC_READ_STALE_SECONDS = 600;

function cachedReadResponse(body: unknown, cache: CacheState, ttlSeconds: number) {
  return response(body, 200, publicCacheHeaders(cache, ttlSeconds, PUBLIC_READ_STALE_SECONDS));
}

function readCacheKey(prefix: string, parts: Array<string | boolean | null | undefined>) {
  return `${prefix}:${parts.map((part) => String(part ?? '').trim().toLowerCase()).join('|')}`;
}

function boundedString(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized && normalized.length <= max ? normalized : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseUrgencyAnswers(value: unknown): CholeraUrgencyAnswers | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const ageGroups = new Set(['under_5', 'age_5_to_64', 'age_65_plus']);
  const stoolValues = new Set(['none', 'one_or_two', 'three_or_more']);
  const vomitingValues = new Set(['none', 'some', 'everything']);
  const alertnessValues = new Set(['normal', 'drowsy', 'confused', 'unconscious']);
  const weaknessValues = new Set(['none', 'weak', 'unable_to_sit']);
  if (!ageGroups.has(String(input.ageGroup))) return null;
  if (!stoolValues.has(String(input.wateryStools))) return null;
  if (!vomitingValues.has(String(input.vomiting))) return null;
  if (!alertnessValues.has(String(input.alertness))) return null;
  if (!weaknessValues.has(String(input.weakness))) return null;
  for (const key of ['canDrink', 'dizziness', 'convulsion', 'sunkenEyes', 'bloodInStool']) {
    if (typeof input[key] !== 'boolean') return null;
  }
  return input as CholeraUrgencyAnswers;
}

async function authenticatedUser(request: Request) {
  if (!request.headers.get('Authorization')) return null;
  const client = createUserClient(request);
  const { data, error } = await client.auth.getUser();
  if (error || !data.user?.id) return null;
  return data.user;
}

async function loadWarnings(state: string, lga: string | null, locale: string, includeTraining: boolean) {
  const client = createAdminClient();
  let query = client
    .from('pathway_reviewed_warnings')
    .select('id,action_guide_version_id,disease_pathway,title,summary,publisher,source_url,evidence_kind,state,scope_description,locale,publisher_published_at,reviewed_at,valid_from,valid_until,status,is_training')
    .ilike('state', state)
    .eq('locale', locale)
    .order('publisher_published_at', { ascending: false })
    .limit(20);
  query = includeTraining ? query.in('status', ['published', 'training']) : query.eq('status', 'published');
  const { data: warnings, error } = await query;
  if (error) throw error;

  const ids = (warnings ?? []).map((warning) => warning.id);
  const guideIds = [...new Set((warnings ?? []).map((warning) => warning.action_guide_version_id))];
  const [{ data: lgaRows }, { data: guides }] = await Promise.all([
    ids.length
      ? client.from('pathway_warning_lgas').select('warning_id,lga_name').in('warning_id', ids)
      : Promise.resolve({ data: [] as Array<{ warning_id: string; lga_name: string }> }),
    guideIds.length
      ? client.from('pathway_action_guide_versions').select('id,title,locale,version,prevention_steps,immediate_care_steps,danger_signs,escalation_contacts,source_urls,review_status,review_note').in('id', guideIds)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
  ]);
  const now = Date.now();
  const visible = (warnings ?? []).filter((warning) => {
    if (warning.status === 'training') return includeTraining;
    return Date.parse(warning.valid_from) <= now && Date.parse(warning.valid_until) > now;
  });
  const items = visible.map((warning) => {
    const warningLgas = (lgaRows ?? []).filter((row) => row.warning_id === warning.id).map((row) => row.lga_name);
    return {
      ...warning,
      lgas: warningLgas,
      relevance: resolveGeographicRelevance({ warningState: warning.state, warningLgas, selectedState: state, selectedLga: lga }),
      guide: (guides ?? []).find((guide) => guide.id === warning.action_guide_version_id) ?? null,
    };
  });
  return {
    state: publicWarningState({ hasCurrentWarning: items.some((item) => !item.is_training), sourceAvailable: true, isStale: false }),
    area: { state, lga },
    warnings: items,
    checkedAt: new Date().toISOString(),
    absenceNote: items.some((item) => !item.is_training)
      ? null
      : 'No current reviewed warning was found for this area. That does not mean disease is absent.',
  };
}

async function readWarnings(request: PublicRequest) {
  const state = boundedString(request.state, 80);
  const lga = boundedString(request.lga, 120);
  const locale = boundedString(request.locale, 12) ?? 'en';
  const includeTraining = request.includeTraining === true;
  if (!state) return response({ error: 'Choose a state to view reviewed information.' }, 400);

  const admin = createAdminClient();
  const store = createSupabaseCacheStore(admin);
  const cacheKey = readCacheKey('cholera:warnings', [state, lga, locale, includeTraining]);
  const result = await withResponseCache(
    store,
    cacheKey,
    { ttlSeconds: WARNINGS_CACHE_TTL_SECONDS, staleTtlSeconds: PUBLIC_READ_STALE_SECONDS },
    async () => ({ payload: await loadWarnings(state, lga, locale, includeTraining) }),
  );
  return cachedReadResponse(result.payload, result.cache, WARNINGS_CACHE_TTL_SECONDS);
}

async function loadResponsePoints(state: string, lga: string | null, includeTraining: boolean) {
  const client = createAdminClient();
  const query = client
    .from('pathway_response_points')
    .select('id,organization_id,name,state,lga,address,latitude,longitude,phone,directions_url,verification_status,last_verified_at,verification_expires_at')
    .ilike('state', state)
    .order('last_verified_at', { ascending: false, nullsFirst: false });
  const { data: points, error } = await query;
  if (error) throw error;
  const now = Date.now();
  const selectedLga = lga?.toLocaleLowerCase('en-NG');
  const visible = (points ?? []).filter((point) => {
    const lgaMatches = !selectedLga || !point.lga || point.lga.toLocaleLowerCase('en-NG') === selectedLga;
    if (!lgaMatches) return false;
    return includeTraining && point.verification_status === 'training'
      ? true
      : point.verification_status === 'verified' && Date.parse(point.verification_expires_at ?? '') > now;
  });
  const pointIds = visible.map((point) => point.id);
  const { data: capabilities } = pointIds.length
    ? await client.from('pathway_response_point_capabilities').select('response_point_id,disease_pathway,capability,status,available_from,available_until,notes').in('response_point_id', pointIds)
    : { data: [] };
  const activeCapabilities = (capabilities ?? []).filter((capability) => {
    if (capability.disease_pathway !== 'cholera') return false;
    const from = capability.available_from ? Date.parse(capability.available_from) : Number.NEGATIVE_INFINITY;
    const until = capability.available_until ? Date.parse(capability.available_until) : Number.POSITIVE_INFINITY;
    const inWindow = from <= now && until > now;
    const point = visible.find((candidate) => candidate.id === capability.response_point_id);
    return inWindow && (point?.verification_status === 'training'
      ? capability.status === 'training'
      : capability.status === 'available');
  });
  const prepared = visible.filter((point) => activeCapabilities.some((capability) => capability.response_point_id === point.id));
  return {
    responsePoints: prepared.map((point) => ({
      ...point,
      capabilities: activeCapabilities.filter((capability) => capability.response_point_id === point.id),
      isTraining: point.verification_status === 'training',
    })),
    checkedAt: new Date().toISOString(),
    unavailableNote: prepared.length ? null : 'No currently verified cholera response point is available for this area. Use the official contact route or seek care at the nearest health facility.',
  };
}

async function readResponsePoints(request: PublicRequest) {
  const state = boundedString(request.state, 80);
  const lga = boundedString(request.lga, 120);
  const includeTraining = request.includeTraining === true;
  if (!state) return response({ error: 'Choose a state to view care options.' }, 400);
  const admin = createAdminClient();
  const store = createSupabaseCacheStore(admin);
  const cacheKey = readCacheKey('cholera:response_points', [state, lga, includeTraining]);
  const result = await withResponseCache(
    store,
    cacheKey,
    { ttlSeconds: RESPONSE_POINTS_CACHE_TTL_SECONDS, staleTtlSeconds: PUBLIC_READ_STALE_SECONDS },
    async () => ({ payload: await loadResponsePoints(state, lga, includeTraining) }),
  );
  return cachedReadResponse(result.payload, result.cache, RESPONSE_POINTS_CACHE_TTL_SECONDS);
}

async function createHandoff(request: Request, input: PublicRequest) {
  const user = await authenticatedUser(request);
  if (!user?.id || !user.email_confirmed_at) return response({ error: 'A verified MedGuard account is required for a care handoff.' }, 401);
  if (input.consent !== true || input.consentVersion !== 'care-handoff-v1') {
    return response({ error: 'Review and confirm the care-handoff consent before continuing.' }, 400);
  }
  const responsePointId = boundedString(input.responsePointId, 64);
  const warningId = boundedString(input.warningId, 64);
  const answers = parseUrgencyAnswers(input.answers);
  const callbackPhone = boundedString(input.callbackPhone, 32);
  if (!responsePointId || !UUID.test(responsePointId) || (warningId && !UUID.test(warningId)) || !answers) {
    return response({ error: 'The response point and completed urgency check are required.' }, 400);
  }

  const rate = await enforceRateLimit(request, { bucket: 'cholera_handoff', windowSeconds: 3600, maxRequests: 4, userId: user.id });
  if (!rate) return response({ error: 'Care handoffs are temporarily unavailable. Please try again.' }, 503);
  if (!rate.allowed) return response({ error: 'Please wait before creating another care handoff.', retryAfterSeconds: rate.retryAfterSeconds }, 429);

  const assessment = assessCholeraUrgency(answers);
  const admin = createAdminClient();
  const { data: point } = await admin
    .from('pathway_response_points')
    .select('id,verification_status,verification_expires_at')
    .eq('id', responsePointId)
    .maybeSingle();
  const pointUsable = point && (
    point.verification_status === 'training'
    || (point.verification_status === 'verified' && Date.parse(point.verification_expires_at ?? '') > Date.now())
  );
  if (!pointUsable) return response({ error: 'That response point is not currently verified.' }, 409);
  const { data: capabilities, error: capabilityError } = await admin
    .from('pathway_response_point_capabilities')
    .select('status,available_from,available_until')
    .eq('response_point_id', responsePointId)
    .eq('disease_pathway', 'cholera');
  if (capabilityError) throw capabilityError;
  const currentCapability = (capabilities ?? []).some((capability) => {
    const from = capability.available_from ? Date.parse(capability.available_from) : Number.NEGATIVE_INFINITY;
    const until = capability.available_until ? Date.parse(capability.available_until) : Number.POSITIVE_INFINITY;
    return from <= Date.now() && until > Date.now() && (point.verification_status === 'training'
      ? capability.status === 'training'
      : capability.status === 'available');
  });
  if (!currentCapability) return response({ error: 'That response point has no current verified cholera capability.' }, 409);

  const random = crypto.getRandomValues(new Uint8Array(6));
  const code = Array.from(random, (value) => (value % 36).toString(36).toUpperCase()).join('').padEnd(8, '0').slice(0, 8);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const { data: handoff, error } = await admin.from('pathway_care_handoffs').insert({
    owner_user_id: user.id,
    response_point_id: responsePointId,
    warning_id: warningId,
    referral_code: `MG-${code}`,
    urgency_outcome: assessment.outcome,
    rule_version: CHOLERA_RULE_VERSION,
    relevant_answers: answers,
    contact_details: callbackPhone ? { callbackPhone } : {},
    consent_version: 'care-handoff-v1',
    consented_at: now.toISOString(),
    expires_at: expiresAt.toISOString(),
    status: 'submitted',
  }).select('id,referral_code,status,expires_at').single();
  if (error) throw error;
  await admin.from('pathway_handoff_events').insert({
    handoff_id: handoff.id,
    actor_user_id: user.id,
    event_type: 'submitted',
  });
  return response({ handoff, trainingOnly: point.verification_status === 'training' }, 201);
}

async function readMyHandoffs(request: Request) {
  const user = await authenticatedUser(request);
  if (!user?.id) return response({ error: 'Sign in to view care handoffs.' }, 401);
  const client = createUserClient(request);
  const { data, error } = await client
    .from('pathway_care_handoffs')
    .select('id,referral_code,urgency_outcome,status,consented_at,expires_at,response_point_id')
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return response({ handoffs: data ?? [] });
}

async function submitCommunityReport(request: Request, input: PublicRequest) {
  const state = boundedString(input.state, 80);
  const lga = boundedString(input.lga, 120);
  const observation = boundedString(input.observation, 1500);
  if (!state || !observation || observation.length < 20) {
    return response({ error: 'Choose an area and describe the observation in at least 20 characters.' }, 400);
  }
  if (input.acknowledgement !== true) {
    return response({ error: 'Confirm that this is an unverified observation for private partner review.' }, 400);
  }

  const user = await authenticatedUser(request);
  const rate = await enforceRateLimit(request, {
    bucket: 'cholera_community_report',
    windowSeconds: 3600,
    maxRequests: 3,
    userId: user?.id,
  });
  if (!rate) return response({ error: 'Community reporting is temporarily unavailable. Please try again.' }, 503);
  if (!rate.allowed) {
    return response({ error: 'Please wait before sending another observation.', retryAfterSeconds: rate.retryAfterSeconds }, 429);
  }

  const admin = createAdminClient();
  const { data: organization, error: organizationError } = await admin
    .from('pathway_organizations')
    .select('id')
    .eq('status', 'active')
    .ilike('operating_state', state)
    .order('organization_type', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (organizationError) throw organizationError;

  const { data: report, error } = await admin.from('pathway_community_reports').insert({
    reporter_user_id: user?.id ?? null,
    reporter_type: 'community_member',
    state,
    lga,
    observation,
    assigned_organization_id: organization?.id ?? null,
    review_status: 'received',
  }).select('id,review_status,created_at').single();
  if (error) throw error;

  console.info(JSON.stringify({
    event: 'community_report_received',
    assigned: Boolean(organization?.id),
    authenticated: Boolean(user?.id),
  }));
  return response({
    report,
    message: organization?.id
      ? 'The observation is in a private review queue. It is not a confirmed case or public warning.'
      : 'The observation was recorded, but no response partner is assigned to this area yet. It is not a confirmed case or public warning.',
  }, 201);
}

serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response({ error: 'Method not allowed' }, 405);
  try {
    const input = await request.json().catch(() => null) as PublicRequest | null;
    if (!input?.action) return response({ error: 'A supported action is required.' }, 400);
    if (input.action === 'warnings') return await readWarnings(input);
    if (input.action === 'response_points') return await readResponsePoints(input);
    if (input.action === 'urgency_check') {
      const answers = parseUrgencyAnswers(input.answers);
      if (!answers) return response({ error: 'Complete every urgency-check question.' }, 400);
      return response({ assessment: assessCholeraUrgency(answers) });
    }
    if (input.action === 'create_handoff') return await createHandoff(request, input);
    if (input.action === 'my_handoffs') return await readMyHandoffs(request);
    if (input.action === 'submit_community_report') return await submitCommunityReport(request, input);
    return response({ error: 'Unsupported action.' }, 400);
  } catch (error) {
    console.warn(JSON.stringify({ event: 'public_cholera_pathway_failed', category: error instanceof Error ? error.name : 'unknown' }));
    return response({ error: 'The cholera pathway is temporarily unavailable. Try again.' }, 500);
  }
});
