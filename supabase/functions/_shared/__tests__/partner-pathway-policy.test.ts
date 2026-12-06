import { assertEquals } from 'jsr:@std/assert@1';
import {
  capabilityWindowForPoint,
  canPerformPartnerAction,
  canTransitionHandoff,
  canTransitionWarning,
  partnerReadScopes,
  publicationReview,
  warningExpiresSoon,
} from '../partner-pathway-policy.ts';

Deno.test('upcoming warnings exclude training, expired and invalid dates', () => {
  const now = Date.parse('2026-11-19T12:00:00Z');
  assertEquals(warningExpiresSoon({ status: 'published', valid_until: '2026-11-20T12:00:00Z' }, now), true);
  assertEquals(warningExpiresSoon({ status: 'published', valid_until: '2026-11-19T12:00:00Z' }, now), false);
  assertEquals(warningExpiresSoon({ status: 'training', is_training: true, valid_until: '2026-11-20T12:00:00Z' }, now), false);
  assertEquals(warningExpiresSoon({ status: 'published', valid_until: '2026-11-22T12:00:00Z' }, now), false);
  assertEquals(warningExpiresSoon({ status: 'published', valid_until: 'invalid' }, now), false);
});

Deno.test('partner roles expose only their operational responsibilities', () => {
  assertEquals(canPerformPartnerAction('observer', 'dashboard'), true);
  assertEquals(canPerformPartnerAction('observer', 'review_community_report'), false);
  assertEquals(canPerformPartnerAction('health_reviewer', 'set_warning_status'), true);
  assertEquals(canPerformPartnerAction('health_reviewer', 'create_warning_draft'), true);
  assertEquals(canPerformPartnerAction('health_reviewer', 'update_handoff'), false);
  assertEquals(canPerformPartnerAction('facility_coordinator', 'create_response_point'), true);
  assertEquals(canPerformPartnerAction('facility_coordinator', 'update_handoff'), true);
  assertEquals(canPerformPartnerAction('facility_coordinator', 'set_warning_status'), false);
});

Deno.test('partner dashboard read scopes follow operational responsibility', () => {
  assertEquals(partnerReadScopes('organization_admin'), {
    reviewMaterial: true,
    handoffs: true,
    communityReports: true,
    members: true,
  });
  assertEquals(partnerReadScopes('health_reviewer'), {
    reviewMaterial: true,
    handoffs: false,
    communityReports: true,
    members: false,
  });
  assertEquals(partnerReadScopes('facility_coordinator'), {
    reviewMaterial: false,
    handoffs: true,
    communityReports: false,
    members: false,
  });
  assertEquals(partnerReadScopes('observer'), {
    reviewMaterial: false,
    handoffs: false,
    communityReports: false,
    members: false,
  });
});

Deno.test('response-point status keeps its public capability window in sync', () => {
  assertEquals(capabilityWindowForPoint({
    pointStatus: 'verified',
    nowIso: '2026-09-09T12:00:00Z',
    verificationExpiresAt: '2026-09-16T12:00:00Z',
  }), {
    status: 'available',
    availableFrom: '2026-09-09T12:00:00Z',
    availableUntil: '2026-09-16T12:00:00Z',
  });
  assertEquals(capabilityWindowForPoint({
    pointStatus: 'suspended',
    nowIso: '2026-09-09T12:00:00Z',
  }), {
    status: 'unavailable',
    availableFrom: '2026-09-09T12:00:00Z',
    availableUntil: null,
  });
});

Deno.test('warning transitions cannot mutate the historical replay or reopen terminal records', () => {
  assertEquals(canTransitionWarning('draft', 'in_review', false), true);
  assertEquals(canTransitionWarning('in_review', 'published', false), true);
  assertEquals(canTransitionWarning('published', 'expired', false), true);
  assertEquals(canTransitionWarning('withdrawn', 'published', false), false);
  assertEquals(canTransitionWarning('training', 'withdrawn', true), false);
});

Deno.test('handoff state changes are explicit and cannot be reopened silently', () => {
  assertEquals(canTransitionHandoff('submitted', 'acknowledged'), true);
  assertEquals(canTransitionHandoff('submitted', 'arrived'), false);
  assertEquals(canTransitionHandoff('declined', 'acknowledged'), false);
  assertEquals(canTransitionHandoff('closed', 'submitted'), false);
});

Deno.test('publication records the acting reviewer before validation', () => {
  assertEquals(publicationReview({
    actorUserId: 'reviewer-1',
    nowIso: '2026-09-09T12:00:00Z',
  }), {
    reviewerId: 'reviewer-1',
    reviewedAt: '2026-09-09T12:00:00Z',
  });
});
