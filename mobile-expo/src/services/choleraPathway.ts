import { invokeEdgeFunction } from './edge';

export type GeographicRelevance = 'lga_in_scope' | 'state_in_scope' | 'state_in_scope_lga_unknown' | 'not_in_scope';
export type UrgencyOutcome = 'monitor_and_follow_guide' | 'same_day_care' | 'urgent_now' | 'emergency';

export type CholeraUrgencyAnswers = {
  ageGroup: 'under_5' | 'age_5_to_64' | 'age_65_plus';
  wateryStools: 'none' | 'one_or_two' | 'three_or_more';
  vomiting: 'none' | 'some' | 'everything';
  canDrink: boolean;
  alertness: 'normal' | 'drowsy' | 'confused' | 'unconscious';
  weakness: 'none' | 'weak' | 'unable_to_sit';
  dizziness: boolean;
  convulsion: boolean;
  sunkenEyes: boolean;
  bloodInStool: boolean;
};

export type ActionGuideVersion = {
  id: string;
  title: string;
  locale: string;
  version: number;
  prevention_steps: string[];
  immediate_care_steps: string[];
  danger_signs: string[];
  escalation_contacts: Array<{ label: string; value: string; purpose: string }>;
  source_urls: string[];
  review_status: 'source_grounded_training' | 'clinically_reviewed';
  review_note: string | null;
};

export type ActionGuide = ActionGuideVersion;

export type ExperimentalOutlook = {
  id: string;
  diseasePathway: string;
  state: string;
  lga: string | null;
  modelName: string;
  modelVersion: string;
  trainingPeriod: { start: string; end: string };
  horizonDays: number;
  validationStatus: 'unvalidated' | 'retrospective_only' | 'prospective_validation' | 'validated' | 'retired';
  limitations: string;
  generatedAt: string;
  validUntil: string | null;
};

export type ReviewedWarning = {
  id: string;
  action_guide_version_id: string;
  disease_pathway: string;
  title: string;
  summary: string;
  publisher: string;
  source_url: string;
  evidence_kind: 'official_notice' | 'partner_reviewed_report';
  state: string;
  scope_description: string;
  locale: string;
  publisher_published_at: string;
  reviewed_at: string | null;
  valid_from: string;
  valid_until: string;
  status: 'training' | 'published';
  is_training: boolean;
  lgas: string[];
  relevance: GeographicRelevance;
  guide: ActionGuide | null;
};

export type WarningResponse = {
  state: 'current_warning' | 'no_current_warning' | 'source_unavailable' | 'stale';
  area: { state: string; lga: string | null };
  warnings: ReviewedWarning[];
  checkedAt: string;
  absenceNote: string | null;
};

export type UrgencyAssessment = {
  outcome: UrgencyOutcome;
  ruleVersion: string;
  reasons: string[];
  headline: string;
  immediateAction: string;
  possibleCauses: string;
  emergencyNumber: '112';
  outbreakInformationNumber: '6232';
  trainingOnly: true;
};

export type ResponsePoint = {
  id: string;
  organization_id: string;
  name: string;
  state: string;
  lga: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  directions_url: string | null;
  verification_status: 'training' | 'verified';
  last_verified_at: string | null;
  verification_expires_at: string | null;
  isTraining: boolean;
  capabilities: Array<{
    response_point_id: string;
    disease_pathway: string;
    capability: string;
    status: string;
    available_from: string | null;
    available_until: string | null;
    notes: string | null;
  }>;
};

export type CareHandoff = {
  id: string;
  referralCode: string;
  responsePointId: string;
  warningId: string | null;
  urgencyOutcome: UrgencyOutcome;
  ruleVersion: string;
  consentVersion: string;
  consentedAt: string;
  expiresAt: string;
  status: 'submitted' | 'acknowledged' | 'declined' | 'arrived' | 'closed' | 'expired';
};

export type CommunityReport = {
  id: string;
  reporterType: 'community_member' | 'community_worker' | 'health_worker';
  state: string;
  lga: string | null;
  reviewStatus: 'received' | 'in_review' | 'rejected' | 'escalated' | 'closed';
  responseAcknowledgedAt: string | null;
  createdAt: string;
};

type ResponsePointResponse = {
  responsePoints: ResponsePoint[];
  checkedAt: string;
  unavailableNote: string | null;
};

export const emptyUrgencyAnswers = (): CholeraUrgencyAnswers => ({
  ageGroup: 'age_5_to_64',
  wateryStools: 'none',
  vomiting: 'none',
  canDrink: true,
  alertness: 'normal',
  weakness: 'none',
  dizziness: false,
  convulsion: false,
  sunkenEyes: false,
  bloodInStool: false,
});

export async function fetchReviewedWarnings(state: string, lga: string | null, includeTraining = true) {
  return invokeEdgeFunction<WarningResponse>('public-cholera-pathway', {
    action: 'warnings', state, lga, locale: 'en', includeTraining,
  }, { timeout: 20_000, retries: 1 });
}

export async function runCholeraUrgencyCheck(answers: CholeraUrgencyAnswers) {
  const result = await invokeEdgeFunction<{ assessment: UrgencyAssessment }>('public-cholera-pathway', {
    action: 'urgency_check', answers,
  }, { timeout: 20_000 });
  return { assessment: result.data?.assessment ?? null, error: result.error };
}

export async function fetchVerifiedResponsePoints(state: string, lga: string | null, includeTraining = true) {
  return invokeEdgeFunction<ResponsePointResponse>('public-cholera-pathway', {
    action: 'response_points', state, lga, includeTraining,
  }, { timeout: 20_000, retries: 1 });
}

export async function createCareHandoff(input: {
  responsePointId: string;
  warningId?: string | null;
  answers: CholeraUrgencyAnswers;
  callbackPhone?: string;
}) {
  return invokeEdgeFunction<{ handoff: { id: string; referral_code: string; status: string; expires_at: string }; trainingOnly: boolean }>(
    'public-cholera-pathway',
    {
      action: 'create_handoff',
      responsePointId: input.responsePointId,
      warningId: input.warningId ?? undefined,
      answers: input.answers,
      callbackPhone: input.callbackPhone || undefined,
      consent: true,
      consentVersion: 'care-handoff-v1',
    },
    { timeout: 20_000 },
  );
}

export async function submitCommunityReport(input: {
  state: string;
  lga?: string | null;
  observation: string;
}) {
  return invokeEdgeFunction<{
    report: { id: string; review_status: 'received'; created_at: string };
    message: string;
  }>('public-cholera-pathway', {
    action: 'submit_community_report',
    state: input.state,
    lga: input.lga ?? undefined,
    observation: input.observation,
    acknowledgement: true,
  }, { timeout: 20_000 });
}
