import { serve } from 'std/http/server';
import { corsHeaders } from '../_shared/cors.ts';
import { canPublishLiveWarning, CHOLERA_TRAINING_RESPONSE_POINT_ID } from '../_shared/cholera-pathway.ts';
import { assuranceLevelFromVerifiedRequest } from '../_shared/partner-auth.ts';
import { createAdminClient, createUserClient } from '../_shared/supabase.ts';
import {
  canPerformPartnerAction,
  canTransitionHandoff,
  canTransitionWarning,
  capabilityWindowForPoint,
  partnerReadScopes,
  publicationReview,
  warningExpiresSoon,
  type PartnerAction,
  type PartnerRole,
} from '../_shared/partner-pathway-policy.ts';

type PartnerRequest = {
  action?: PartnerAction;
  organizationId?: unknown;
  warningId?: unknown;
  warningStatus?: unknown;
  sourceCandidateId?: unknown;
  sourceStatus?: unknown;
  guideId?: unknown;
  guideStatus?: unknown;
  reviewNote?: unknown;
  clinicalReviewConfirmed?: unknown;
  title?: unknown;
  summary?: unknown;
  state?: unknown;
  lga?: unknown;
  lgas?: unknown;
  scopeDescription?: unknown;
  validFrom?: unknown;
  validUntil?: unknown;
  responsePointName?: unknown;
  address?: unknown;
  phone?: unknown;
  directionsUrl?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  capabilities?: unknown;
  capabilityNotes?: unknown;
  responsePointId?: unknown;
  responsePointStatus?: unknown;
  verificationExpiresAt?: unknown;
  handoffId?: unknown;
  handoffStatus?: unknown;
  reportId?: unknown;
  reportStatus?: unknown;
  memberUserId?: unknown;
  memberRole?: unknown;
  memberStatus?: unknown;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RESPONSE_CAPABILITIES = new Set(['assessment', 'oral_rehydration', 'stabilization', 'referral', 'information']);

type PartnerIdentity = {
  userId: string;
  organizationId: string;
  role: PartnerRole;
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function boundedString(value: unknown, max = 80): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized && normalized.length <= max ? normalized : null;
}

async function requirePartner(request: Request, input: PartnerRequest): Promise<PartnerIdentity | Response> {
  const organizationId = boundedString(input.organizationId, 64);
  if (!organizationId) return response({ error: 'Choose an organization.' }, 400);

  const userClient = createUserClient(request);
  // getUser verifies the bearer token with Supabase Auth. The browser-oriented
  // assurance helper relies on a persisted client session and reports aal1 in
  // an Edge runtime, so read the AAL claim only after token verification.
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user?.id) return response({ error: 'Sign in with an invited partner account.' }, 401);
  if (assuranceLevelFromVerifiedRequest(request) !== 'aal2') {
    return response({ error: 'Complete multi-factor authentication to use the partner console.', code: 'mfa_required' }, 403);
  }

  const admin = createAdminClient();
  const { data: membership, error } = await admin
    .from('pathway_organization_members')
    .select('organization_id,user_id,role,status')
    .eq('organization_id', organizationId)
    .eq('user_id', userData.user.id)
    .eq('status', 'active')
    .maybeSingle();
  if (error) throw error;
  if (!membership) return response({ error: 'No active invitation exists for this organization.' }, 403);
  return { userId: userData.user.id, organizationId, role: membership.role as PartnerRole };
}

function allowed(identity: PartnerIdentity, action: PartnerAction): Response | null {
  return canPerformPartnerAction(identity.role, action)
    ? null
    : response({ error: 'Your partner role cannot perform this action.' }, 403);
}

async function audit(identity: PartnerIdentity, action: string, entityType: string, entityId: string, outcome: 'accepted' | 'rejected' | 'failed') {
  const admin = createAdminClient();
  const { error } = await admin.from('pathway_partner_audit_log').insert({
    organization_id: identity.organizationId,
    actor_user_id: identity.userId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    outcome,
  });
  if (error) console.warn(JSON.stringify({ event: 'partner_audit_write_failed', category: error.code ?? 'database' }));
}

async function dashboard(identity: PartnerIdentity) {
  const admin = createAdminClient();
  const readScopes = partnerReadScopes(identity.role);
  const { data: responsePoints, error: pointError } = await admin
    .from('pathway_response_points')
    .select('id,name,state,lga,verification_status,last_verified_at,verification_expires_at,updated_at')
    .eq('organization_id', identity.organizationId)
    .order('updated_at', { ascending: false });
  if (pointError) throw pointError;
  const pointIds = (responsePoints ?? []).map((point) => point.id);

  const [warningsResult, handoffsResult, reportsResult, membersResult] = await Promise.all([
    admin.from('pathway_reviewed_warnings')
      .select('id,title,state,scope_description,publisher,publisher_published_at,valid_until,status,is_training,source_candidate_id,action_guide_version_id,pathway_source_candidates(review_status),pathway_action_guide_versions(review_status),updated_at')
      .eq('reviewing_organization_id', identity.organizationId)
      .order('updated_at', { ascending: false })
      .limit(100),
    pointIds.length && readScopes.handoffs
      ? admin.from('pathway_care_handoffs')
        .select('id,referral_code,response_point_id,urgency_outcome,status,consented_at,expires_at,created_at')
        .in('response_point_id', pointIds)
        .order('created_at', { ascending: false })
        .limit(100)
      : Promise.resolve({ data: [], error: null }),
    readScopes.communityReports
      ? admin.from('pathway_community_reports')
        .select('id,reporter_type,state,lga,observation,review_status,response_acknowledged_at,created_at')
        .eq('assigned_organization_id', identity.organizationId)
        .order('created_at', { ascending: false })
        .limit(100)
      : Promise.resolve({ data: [], error: null }),
    readScopes.members
      ? admin.from('pathway_organization_members')
        .select('user_id,role,status,accepted_at,created_at')
        .eq('organization_id', identity.organizationId)
        .order('created_at', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ]);
  for (const result of [warningsResult, handoffsResult, reportsResult, membersResult]) {
    if (result.error) throw result.error;
  }

  const [sourceCandidatesResult, guidesResult, capabilitiesResult] = await Promise.all([
    readScopes.reviewMaterial
      ? admin.from('pathway_source_candidates')
        .select('id,publisher,title,source_kind,published_at,review_status,assigned_organization_id,last_checked_at,ingest_error_category')
        .eq('disease_pathway', 'cholera')
        .or(`source_kind.eq.official_notice,assigned_organization_id.eq.${identity.organizationId}`)
        .order('published_at', { ascending: false, nullsFirst: false })
        .limit(100)
      : Promise.resolve({ data: [], error: null }),
    readScopes.reviewMaterial
      ? admin.from('pathway_action_guide_versions')
        .select('id,title,locale,version,review_status,reviewed_at')
        .eq('disease_pathway', 'cholera')
        .neq('review_status', 'retired')
        .order('version', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    pointIds.length
      ? admin.from('pathway_response_point_capabilities')
        .select('id,response_point_id,capability,status,available_from,available_until,notes')
        .eq('disease_pathway', 'cholera')
        .in('response_point_id', pointIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  for (const result of [sourceCandidatesResult, guidesResult, capabilitiesResult]) {
    if (result.error) throw result.error;
  }

  const now = Date.now();
  const warnings = readScopes.reviewMaterial
    ? warningsResult.data ?? []
    : (warningsResult.data ?? []).filter((item) => ['published', 'training'].includes(item.status));
  return response({
    role: identity.role,
    userId: identity.userId,
    organizationId: identity.organizationId,
    warnings,
    sourceCandidates: sourceCandidatesResult.data ?? [],
    actionGuides: guidesResult.data ?? [],
    responsePoints: responsePoints ?? [],
    responsePointCapabilities: capabilitiesResult.data ?? [],
    handoffs: handoffsResult.data ?? [],
    reports: reportsResult.data ?? [],
    members: membersResult.data ?? [],
    attention: {
      expiringWarnings: warnings.filter((item) => warningExpiresSoon(item, now)).length,
      staleResponsePoints: (responsePoints ?? []).filter((item) => item.verification_status === 'verified' && Date.parse(item.verification_expires_at ?? '') < now + 48 * 60 * 60 * 1000).length,
      unacknowledgedHandoffs: (handoffsResult.data ?? []).filter((item) => item.status === 'submitted' && Date.parse(item.expires_at) > now).length,
      pendingReports: (reportsResult.data ?? []).filter((item) => ['received', 'in_review'].includes(item.review_status)).length,
    },
  });
}

async function createWarningDraft(identity: PartnerIdentity, input: PartnerRequest) {
  const sourceCandidateId = boundedString(input.sourceCandidateId, 64);
  const guideId = boundedString(input.guideId, 64);
  const title = boundedString(input.title, 200);
  const summary = boundedString(input.summary, 1200);
  const state = boundedString(input.state, 80);
  const scopeDescription = boundedString(input.scopeDescription, 800);
  const validFrom = boundedString(input.validFrom, 40);
  const validUntil = boundedString(input.validUntil, 40);
  const lgas = Array.isArray(input.lgas)
    ? [...new Set(input.lgas.map((item) => boundedString(item, 120)).filter((item): item is string => Boolean(item)))].slice(0, 50)
    : [];
  if (!sourceCandidateId || !guideId || !UUID.test(sourceCandidateId) || !UUID.test(guideId) || !title || !summary || !state || !scopeDescription || !validFrom || !validUntil) {
    return response({ error: 'Source, guide, title, summary, state, scope, and validity are required.' }, 400);
  }
  const fromMs = Date.parse(validFrom);
  const untilMs = Date.parse(validUntil);
  if (!Number.isFinite(fromMs) || !Number.isFinite(untilMs) || untilMs <= fromMs || untilMs <= Date.now()) {
    return response({ error: 'The warning needs a valid start and a future expiry.' }, 400);
  }

  const admin = createAdminClient();
  const [{ data: organization, error: organizationError }, { data: source, error: sourceError }, { data: guide, error: guideError }] = await Promise.all([
    admin.from('pathway_organizations').select('id,organization_type,operating_state,status').eq('id', identity.organizationId).maybeSingle(),
    admin.from('pathway_source_candidates').select('id,assigned_organization_id,publisher,title,source_url,source_kind,published_at,disease_pathway,review_status,ingest_error_category').eq('id', sourceCandidateId).maybeSingle(),
    admin.from('pathway_action_guide_versions').select('id,disease_pathway,locale,review_status').eq('id', guideId).maybeSingle(),
  ]);
  if (organizationError || sourceError || guideError) throw organizationError ?? sourceError ?? guideError;
  if (!organization || organization.status !== 'active' || organization.organization_type === 'training') {
    return response({ error: 'Only an active, non-training partner can prepare a live warning draft.' }, 409);
  }
  if (organization.operating_state && organization.operating_state.toLocaleLowerCase('en-NG') !== state.toLocaleLowerCase('en-NG')) {
    return response({ error: 'The warning state is outside this organization’s approved operating scope.' }, 409);
  }
  const sourceBelongs = source?.source_kind === 'official_notice'
    ? source.assigned_organization_id === null
    : source?.assigned_organization_id === identity.organizationId;
  if (!source || !sourceBelongs || source.disease_pathway !== 'cholera' || !source.published_at || source.ingest_error_category) {
    return response({ error: 'Choose a checked cholera source assigned to this review scope.' }, 409);
  }
  if (!guide || guide.disease_pathway !== 'cholera' || guide.review_status === 'retired') {
    return response({ error: 'Choose an active cholera action guide.' }, 409);
  }

  const { data: warning, error: warningError } = await admin.from('pathway_reviewed_warnings').insert({
    source_candidate_id: source.id,
    action_guide_version_id: guide.id,
    reviewing_organization_id: identity.organizationId,
    disease_pathway: 'cholera',
    title,
    summary,
    publisher: source.publisher,
    source_url: source.source_url,
    evidence_kind: source.source_kind === 'official_notice' ? 'official_notice' : 'partner_reviewed_report',
    state,
    scope_description: scopeDescription,
    locale: guide.locale,
    publisher_published_at: source.published_at,
    valid_from: new Date(fromMs).toISOString(),
    valid_until: new Date(untilMs).toISOString(),
    status: 'draft',
    is_training: false,
  }).select('id,title,state,status,valid_until').single();
  if (warningError) throw warningError;
  if (lgas.length) {
    const { error: lgaError } = await admin.from('pathway_warning_lgas').insert(lgas.map((lgaName) => ({ warning_id: warning.id, lga_name: lgaName })));
    if (lgaError) {
      await admin.from('pathway_reviewed_warnings').delete().eq('id', warning.id).eq('reviewing_organization_id', identity.organizationId);
      await audit(identity, 'create_warning_draft', 'reviewed_warning', warning.id, 'failed');
      throw lgaError;
    }
  }
  await audit(identity, 'create_warning_draft', 'reviewed_warning', warning.id, 'accepted');
  return response({ warning }, 201);
}

async function createResponsePoint(identity: PartnerIdentity, input: PartnerRequest) {
  const name = boundedString(input.responsePointName, 160);
  const state = boundedString(input.state, 80);
  const lga = boundedString(input.lga, 120);
  const address = boundedString(input.address, 400);
  const phone = boundedString(input.phone, 32);
  const directionsUrl = boundedString(input.directionsUrl, 2000);
  const notes = boundedString(input.capabilityNotes, 500);
  const latitude = typeof input.latitude === 'number' && Number.isFinite(input.latitude) ? input.latitude : null;
  const longitude = typeof input.longitude === 'number' && Number.isFinite(input.longitude) ? input.longitude : null;
  const capabilities = Array.isArray(input.capabilities)
    ? [...new Set(input.capabilities
      .map((item) => boundedString(item, 40))
      .filter((item): item is string => item !== null)
      .filter((item) => RESPONSE_CAPABILITIES.has(item)))]
    : [];
  if (!name || !state || !address || !capabilities.length || latitude !== null && (latitude < -90 || latitude > 90) || longitude !== null && (longitude < -180 || longitude > 180)) {
    return response({ error: 'Name, state, address, and at least one reviewed capability are required.' }, 400);
  }
  if (directionsUrl) {
    try {
      const parsed = new URL(directionsUrl);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('unsafe');
    } catch {
      return response({ error: 'Directions must use a safe HTTPS URL.' }, 400);
    }
  }

  const admin = createAdminClient();
  const { data: organization, error: organizationError } = await admin.from('pathway_organizations')
    .select('id,organization_type,operating_state,status')
    .eq('id', identity.organizationId)
    .maybeSingle();
  if (organizationError) throw organizationError;
  if (!organization || organization.status !== 'active' || organization.organization_type === 'training') {
    return response({ error: 'Only an active, non-training partner can register a response point.' }, 409);
  }
  if (organization.operating_state && organization.operating_state.toLocaleLowerCase('en-NG') !== state.toLocaleLowerCase('en-NG')) {
    return response({ error: 'The response point is outside this organization’s approved operating scope.' }, 409);
  }

  const { data: point, error: pointError } = await admin.from('pathway_response_points').insert({
    organization_id: identity.organizationId,
    name,
    state,
    lga,
    address,
    latitude,
    longitude,
    phone,
    directions_url: directionsUrl,
    verification_status: 'unverified',
  }).select('id,name,state,lga,verification_status').single();
  if (pointError) throw pointError;
  const { error: capabilityError } = await admin.from('pathway_response_point_capabilities').insert(capabilities.map((capability) => ({
    response_point_id: point.id,
    disease_pathway: 'cholera',
    capability,
    status: 'unverified',
    notes,
  })));
  if (capabilityError) {
    await admin.from('pathway_response_points').delete().eq('id', point.id).eq('organization_id', identity.organizationId);
    await audit(identity, 'create_response_point', 'response_point', point.id, 'failed');
    throw capabilityError;
  }
  await audit(identity, 'create_response_point', 'response_point', point.id, 'accepted');
  return response({ responsePoint: point }, 201);
}

async function setWarningStatus(identity: PartnerIdentity, input: PartnerRequest) {
  const warningId = boundedString(input.warningId, 64);
  const status = boundedString(input.warningStatus, 24);
  if (!warningId || !status || !new Set(['in_review', 'training', 'published', 'withdrawn', 'expired']).has(status)) {
    return response({ error: 'Choose a supported warning action.' }, 400);
  }
  const admin = createAdminClient();
  const { data: warning, error } = await admin
    .from('pathway_reviewed_warnings')
    .select('id,status,is_training,source_url,source_candidate_id,action_guide_version_id,reviewing_organization_id,reviewed_at,reviewed_by_member,valid_from,valid_until')
    .eq('id', warningId)
    .eq('reviewing_organization_id', identity.organizationId)
    .maybeSingle();
  if (error) throw error;
  if (!warning) return response({ error: 'Warning not found in this organization.' }, 404);
  if (!canTransitionWarning(warning.status, status, warning.is_training)) {
    return response({ error: warning.is_training ? 'The historical training replay is read-only.' : 'That warning status change is not allowed.' }, 409);
  }

  if (status === 'published') {
    const nowIso = new Date().toISOString();
    const review = publicationReview({
      existingReviewerId: warning.reviewed_by_member,
      existingReviewedAt: warning.reviewed_at,
      actorUserId: identity.userId,
      nowIso,
    });
    const [{ data: guide }, { data: source }] = await Promise.all([
      admin.from('pathway_action_guide_versions').select('review_status').eq('id', warning.action_guide_version_id).maybeSingle(),
      warning.source_candidate_id
        ? admin.from('pathway_source_candidates').select('review_status').eq('id', warning.source_candidate_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    const publishable = source?.review_status === 'accepted' && canPublishLiveWarning({
      status: 'published',
      sourceUrl: warning.source_url,
      reviewerId: review.reviewerId,
      organizationId: warning.reviewing_organization_id,
      reviewedAt: review.reviewedAt,
      validFrom: warning.valid_from,
      validUntil: warning.valid_until,
      guideReviewStatus: guide?.review_status,
    });
    if (!publishable || warning.is_training) {
      await audit(identity, 'publish_warning', 'reviewed_warning', warningId, 'rejected');
      return response({ error: 'A live warning needs an accepted source, clinical guide review, named reviewer, exact scope, and future expiry.' }, 409);
    }
    warning.reviewed_by_member = review.reviewerId;
    warning.reviewed_at = review.reviewedAt;
  }

  const updates: Record<string, unknown> = { status };
  if (status === 'published') {
    updates.reviewed_by_member = warning.reviewed_by_member;
    updates.reviewed_at = warning.reviewed_at;
  }
  const { data: updated, error: updateError } = await admin
    .from('pathway_reviewed_warnings')
    .update(updates)
    .eq('id', warningId)
    .eq('reviewing_organization_id', identity.organizationId)
    .select('id,status,updated_at')
    .single();
  if (updateError) throw updateError;
  await audit(identity, 'set_warning_status', 'reviewed_warning', warningId, 'accepted');
  return response({ warning: updated });
}

async function setSourceStatus(identity: PartnerIdentity, input: PartnerRequest) {
  const sourceCandidateId = boundedString(input.sourceCandidateId, 64);
  const status = boundedString(input.sourceStatus, 24);
  if (!sourceCandidateId || !status || !new Set(['in_review', 'accepted', 'rejected', 'superseded']).has(status)) {
    return response({ error: 'Choose a supported source-review action.' }, 400);
  }
  const admin = createAdminClient();
  const { data: linked, error: linkedError } = await admin.from('pathway_reviewed_warnings')
    .select('id')
    .eq('source_candidate_id', sourceCandidateId)
    .eq('reviewing_organization_id', identity.organizationId)
    .limit(1);
  if (linkedError) throw linkedError;
  if (!linked?.length) return response({ error: 'Source candidate is not assigned to this organization.' }, 404);

  const { data, error } = await admin.from('pathway_source_candidates')
    .update({ review_status: status })
    .eq('id', sourceCandidateId)
    .select('id,review_status,updated_at')
    .maybeSingle();
  if (error) throw error;
  if (!data) return response({ error: 'Source candidate not found.' }, 404);
  await audit(identity, 'set_source_status', 'source_candidate', sourceCandidateId, 'accepted');
  return response({ source: data });
}

async function setGuideStatus(identity: PartnerIdentity, input: PartnerRequest) {
  const guideId = boundedString(input.guideId, 64);
  const status = boundedString(input.guideStatus, 32);
  const reviewNote = boundedString(input.reviewNote, 500);
  if (!guideId || !status || !new Set(['clinically_reviewed', 'retired']).has(status)) {
    return response({ error: 'Choose a supported guide-review action.' }, 400);
  }
  if (status === 'clinically_reviewed' && (input.clinicalReviewConfirmed !== true || !reviewNote || reviewNote.length < 20)) {
    return response({ error: 'Clinical review requires explicit confirmation and a review note.' }, 400);
  }
  const admin = createAdminClient();
  const { data: linked, error: linkedError } = await admin.from('pathway_reviewed_warnings')
    .select('id')
    .eq('action_guide_version_id', guideId)
    .eq('reviewing_organization_id', identity.organizationId)
    .limit(1);
  if (linkedError) throw linkedError;
  if (!linked?.length) return response({ error: 'Action guide is not assigned to this organization.' }, 404);

  const updates: Record<string, unknown> = { review_status: status };
  if (status === 'clinically_reviewed') {
    updates.reviewed_by_member = identity.userId;
    updates.reviewed_at = new Date().toISOString();
    updates.review_note = reviewNote;
  }
  const { data, error } = await admin.from('pathway_action_guide_versions')
    .update(updates)
    .eq('id', guideId)
    .select('id,review_status,reviewed_at,updated_at')
    .maybeSingle();
  if (error) throw error;
  if (!data) return response({ error: 'Action guide not found.' }, 404);
  await audit(identity, 'set_guide_status', 'action_guide', guideId, 'accepted');
  return response({ guide: data });
}

async function setResponsePointStatus(identity: PartnerIdentity, input: PartnerRequest) {
  const responsePointId = boundedString(input.responsePointId, 64);
  const status = boundedString(input.responsePointStatus, 24);
  if (!responsePointId || !status || !new Set(['verified', 'suspended', 'expired']).has(status)) {
    return response({ error: 'Choose a supported response-point action.' }, 400);
  }
  if (responsePointId === CHOLERA_TRAINING_RESPONSE_POINT_ID) {
    return response({ error: 'The historical training destination cannot be converted into a live verified service.' }, 409);
  }
  const nowIso = new Date().toISOString();
  const updates: Record<string, unknown> = { verification_status: status };
  let verificationExpiresAt: string | undefined;
  if (status === 'verified') {
    const expiresAt = boundedString(input.verificationExpiresAt, 40);
    if (!expiresAt || !Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now()) {
      return response({ error: 'Verification needs a future expiry time.' }, 400);
    }
    verificationExpiresAt = new Date(expiresAt).toISOString();
    updates.last_verified_at = nowIso;
    updates.verification_expires_at = verificationExpiresAt;
    updates.verified_by_member = identity.userId;
  }
  const admin = createAdminClient();
  const { data: ownedPoint, error: pointReadError } = await admin
    .from('pathway_response_points')
    .select('id')
    .eq('id', responsePointId)
    .eq('organization_id', identity.organizationId)
    .maybeSingle();
  if (pointReadError) throw pointReadError;
  if (!ownedPoint) return response({ error: 'Response point not found in this organization.' }, 404);
  const { data: capabilities, error: capabilityReadError } = await admin
    .from('pathway_response_point_capabilities')
    .select('id')
    .eq('response_point_id', responsePointId)
    .eq('disease_pathway', 'cholera')
    .limit(1);
  if (capabilityReadError) throw capabilityReadError;
  if (!capabilities?.length) {
    return response({ error: 'Add a reviewed cholera response capability before changing this point status.' }, 409);
  }
  const { data, error } = await admin.from('pathway_response_points')
    .update(updates)
    .eq('id', responsePointId)
    .eq('organization_id', identity.organizationId)
    .select('id,verification_status,last_verified_at,verification_expires_at')
    .maybeSingle();
  if (error) throw error;
  if (!data) return response({ error: 'Response point changed before it could be updated. Refresh and try again.' }, 409);
  const capabilityWindow = capabilityWindowForPoint({
    pointStatus: status as 'verified' | 'suspended' | 'expired',
    nowIso,
    verificationExpiresAt,
  });
  const { error: capabilityUpdateError } = await admin
    .from('pathway_response_point_capabilities')
    .update({
      status: capabilityWindow.status,
      available_from: capabilityWindow.availableFrom,
      available_until: capabilityWindow.availableUntil,
    })
    .eq('response_point_id', responsePointId)
    .eq('disease_pathway', 'cholera');
  if (capabilityUpdateError) {
    await audit(identity, 'set_response_point_status', 'response_point', responsePointId, 'failed');
    throw capabilityUpdateError;
  }
  await audit(identity, 'set_response_point_status', 'response_point', responsePointId, 'accepted');
  return response({ responsePoint: data });
}

async function updateHandoff(identity: PartnerIdentity, input: PartnerRequest) {
  const handoffId = boundedString(input.handoffId, 64);
  const status = boundedString(input.handoffStatus, 24);
  if (!handoffId || !status || !new Set(['acknowledged', 'declined', 'arrived', 'closed', 'expired']).has(status)) {
    return response({ error: 'Choose a supported handoff status.' }, 400);
  }
  const admin = createAdminClient();
  const { data: handoff, error } = await admin.from('pathway_care_handoffs')
    .select('id,status,response_point_id,expires_at,pathway_response_points!inner(organization_id)')
    .eq('id', handoffId)
    .eq('pathway_response_points.organization_id', identity.organizationId)
    .maybeSingle();
  if (error) throw error;
  if (!handoff) return response({ error: 'Handoff not found in this organization.' }, 404);
  if (Date.parse(handoff.expires_at) <= Date.now() && handoff.status !== 'expired') {
    await admin.from('pathway_care_handoffs').update({ status: 'expired' }).eq('id', handoffId);
    await admin.from('pathway_handoff_events').insert({ handoff_id: handoffId, actor_user_id: identity.userId, event_type: 'expired' });
    await audit(identity, 'expire_handoff', 'care_handoff', handoffId, 'accepted');
    return response({ error: 'This handoff has expired and can no longer be updated.' }, 409);
  }
  if (!canTransitionHandoff(handoff.status, status)) {
    return response({ error: `A ${handoff.status} handoff cannot move to ${status}.` }, 409);
  }
  const { data, error: updateError } = await admin.from('pathway_care_handoffs')
    .update({ status })
    .eq('id', handoffId)
    .select('id,referral_code,status,updated_at')
    .single();
  if (updateError) throw updateError;
  await admin.from('pathway_handoff_events').insert({ handoff_id: handoffId, actor_user_id: identity.userId, event_type: status });
  await audit(identity, 'update_handoff', 'care_handoff', handoffId, 'accepted');
  return response({ handoff: data });
}

async function reviewCommunityReport(identity: PartnerIdentity, input: PartnerRequest) {
  const reportId = boundedString(input.reportId, 64);
  const status = boundedString(input.reportStatus, 24);
  if (!reportId || !status || !new Set(['in_review', 'rejected', 'escalated', 'closed']).has(status)) {
    return response({ error: 'Choose a supported report decision.' }, 400);
  }
  const reviewedAt = new Date().toISOString();
  const admin = createAdminClient();
  const { data, error } = await admin.from('pathway_community_reports')
    .update({
      review_status: status,
      reviewed_by_member: identity.userId,
      reviewed_at: reviewedAt,
    })
    .eq('id', reportId)
    .eq('assigned_organization_id', identity.organizationId)
    .select('id,review_status,reviewed_at,response_acknowledged_at')
    .maybeSingle();
  if (error) throw error;
  if (!data) return response({ error: 'Community report not found in this organization.' }, 404);
  await audit(identity, 'review_community_report', 'community_report', reportId, 'accepted');
  return response({ report: data });
}

async function acknowledgeCommunityResponse(identity: PartnerIdentity, input: PartnerRequest) {
  const reportId = boundedString(input.reportId, 64);
  if (!reportId) return response({ error: 'Choose a community report.' }, 400);
  const admin = createAdminClient();
  const acknowledgedAt = new Date().toISOString();
  const { data, error } = await admin.from('pathway_community_reports')
    .update({ response_acknowledged_at: acknowledgedAt })
    .eq('id', reportId)
    .eq('assigned_organization_id', identity.organizationId)
    .eq('review_status', 'escalated')
    .is('response_acknowledged_at', null)
    .select('id,review_status,response_acknowledged_at')
    .maybeSingle();
  if (error) throw error;
  if (!data) return response({ error: 'Only an escalated, unacknowledged report can be acknowledged.' }, 409);
  await audit(identity, 'acknowledge_community_response', 'community_report', reportId, 'accepted');
  return response({ report: data });
}

async function manageMember(identity: PartnerIdentity, input: PartnerRequest) {
  const userId = boundedString(input.memberUserId, 64);
  const role = boundedString(input.memberRole, 32);
  const status = boundedString(input.memberStatus, 24);
  if (!userId || !role || !status || !new Set(['organization_admin', 'health_reviewer', 'facility_coordinator', 'observer']).has(role) || !new Set(['active', 'suspended']).has(status)) {
    return response({ error: 'Choose a valid member, role, and status.' }, 400);
  }
  if (userId === identity.userId && status === 'suspended') return response({ error: 'An administrator cannot suspend their own membership.' }, 409);
  const admin = createAdminClient();
  const { data: target, error: targetError } = await admin.from('pathway_organization_members')
    .select('role,status')
    .eq('organization_id', identity.organizationId)
    .eq('user_id', userId)
    .maybeSingle();
  if (targetError) throw targetError;
  if (!target) return response({ error: 'Member not found in this organization.' }, 404);
  if (target.role === 'organization_admin' && target.status === 'active' && (role !== 'organization_admin' || status !== 'active')) {
    const { count, error: countError } = await admin.from('pathway_organization_members')
      .select('*', { count: 'exact', head: true })
      .eq('organization_id', identity.organizationId)
      .eq('role', 'organization_admin')
      .eq('status', 'active')
      .neq('user_id', userId);
    if (countError) throw countError;
    if (!count) return response({ error: 'Assign another active organization administrator first.' }, 409);
  }
  const { data, error } = await admin.from('pathway_organization_members')
    .update({ role, status })
    .eq('organization_id', identity.organizationId)
    .eq('user_id', userId)
    .select('user_id,role,status,updated_at')
    .maybeSingle();
  if (error) throw error;
  if (!data) return response({ error: 'Member not found in this organization.' }, 404);
  await audit(identity, 'manage_member', 'organization_member', userId, 'accepted');
  return response({ member: data });
}

serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response({ error: 'Method not allowed' }, 405);
  try {
    const input = await request.json().catch(() => null) as PartnerRequest | null;
    if (!input?.action) return response({ error: 'A supported action is required.' }, 400);
    const identity = await requirePartner(request, input);
    if (identity instanceof Response) return identity;
    const denied = allowed(identity, input.action);
    if (denied) return denied;

    if (input.action === 'dashboard') return await dashboard(identity);
    if (input.action === 'create_warning_draft') return await createWarningDraft(identity, input);
    if (input.action === 'create_response_point') return await createResponsePoint(identity, input);
    if (input.action === 'set_warning_status') return await setWarningStatus(identity, input);
    if (input.action === 'set_source_status') return await setSourceStatus(identity, input);
    if (input.action === 'set_guide_status') return await setGuideStatus(identity, input);
    if (input.action === 'set_response_point_status') return await setResponsePointStatus(identity, input);
    if (input.action === 'update_handoff') return await updateHandoff(identity, input);
    if (input.action === 'review_community_report') return await reviewCommunityReport(identity, input);
    if (input.action === 'acknowledge_community_response') return await acknowledgeCommunityResponse(identity, input);
    if (input.action === 'manage_member') return await manageMember(identity, input);
    return response({ error: 'Unsupported action.' }, 400);
  } catch (error) {
    console.warn(JSON.stringify({ event: 'partner_pathway_failed', category: error instanceof Error ? error.name : 'unknown' }));
    return response({ error: 'The partner console is temporarily unavailable.' }, 500);
  }
});
