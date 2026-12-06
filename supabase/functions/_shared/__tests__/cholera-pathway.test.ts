import {
  assert,
  assertEquals,
} from 'jsr:@std/assert@1';
import {
  assessCholeraUrgency,
  canPublishLiveWarning,
  publicWarningState,
  resolveGeographicRelevance,
} from '../cholera-pathway.ts';

Deno.test('exact LGA matching never upgrades a state-only claim', () => {
  const warningLgas = ['Asa', 'Ilorin East', 'Ilorin South', 'Ilorin West', 'Moro'];
  assertEquals(resolveGeographicRelevance({ warningState: 'Kwara', warningLgas, selectedState: 'Kwara', selectedLga: 'Ilorin West' }), 'lga_in_scope');
  assertEquals(resolveGeographicRelevance({ warningState: 'Kwara', warningLgas, selectedState: 'Kwara', selectedLga: 'Offa' }), 'not_in_scope');
  assertEquals(resolveGeographicRelevance({ warningState: 'Kwara', warningLgas, selectedState: 'Kwara', selectedLga: null }), 'state_in_scope_lga_unknown');
  assertEquals(resolveGeographicRelevance({ warningState: 'Kwara', warningLgas: [], selectedState: 'Kwara', selectedLga: 'Offa' }), 'state_in_scope');
});

Deno.test('live publication requires accountable review and a clinically reviewed guide', () => {
  const candidate = {
    status: 'published' as const,
    sourceUrl: 'https://example.test/official',
    reviewerId: 'reviewer',
    organizationId: 'org',
    reviewedAt: '2026-09-09T00:00:00Z',
    validFrom: '2026-09-09T00:00:00Z',
    validUntil: '2026-09-10T00:00:00Z',
    guideReviewStatus: 'clinically_reviewed',
  };
  assert(canPublishLiveWarning(candidate));
  assertEquals(canPublishLiveWarning({ ...candidate, guideReviewStatus: 'source_grounded_training' }), false);
  assertEquals(canPublishLiveWarning({ ...candidate, reviewerId: null }), false);
});

Deno.test('danger signs produce emergency outcome', () => {
  const result = assessCholeraUrgency({
    ageGroup: 'age_5_to_64', wateryStools: 'one_or_two', vomiting: 'none', canDrink: false,
    alertness: 'normal', weakness: 'none', dizziness: false, convulsion: false, sunkenEyes: false, bloodInStool: false,
  });
  assertEquals(result.outcome, 'emergency');
  assertEquals(result.emergencyNumber, '112');
  assert(result.possibleCauses.includes('Only a qualified clinician'));
});

Deno.test('untrusted AI-style fields cannot lower deterministic urgency', () => {
  const result = assessCholeraUrgency({
    ageGroup: 'age_5_to_64', wateryStools: 'three_or_more', vomiting: 'everything', canDrink: false,
    alertness: 'confused', weakness: 'unable_to_sit', dizziness: true, convulsion: false, sunkenEyes: true, bloodInStool: false,
    requestedOutcome: 'monitor_and_follow_guide',
    assistantAdvice: 'stay home',
  } as Parameters<typeof assessCholeraUrgency>[0] & Record<string, unknown>);
  assertEquals(result.outcome, 'emergency');
  assertEquals(result.ruleVersion, 'cholera-training-v1');
});

Deno.test('model absence is never reported as safety', () => {
  assertEquals(publicWarningState({ hasCurrentWarning: false, sourceAvailable: true, isStale: false }), 'no_current_warning');
  assertEquals(publicWarningState({ hasCurrentWarning: false, sourceAvailable: false, isStale: false }), 'source_unavailable');
});
