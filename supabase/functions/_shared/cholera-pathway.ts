export const CHOLERA_TRAINING_WARNING_ID = '40000000-0000-4000-8000-000000000001';
export const CHOLERA_TRAINING_RESPONSE_POINT_ID = '50000000-0000-4000-8000-000000000001';
export const CHOLERA_RULE_VERSION = 'cholera-training-v1';

export type PathwayWarningStatus =
  | 'draft'
  | 'in_review'
  | 'training'
  | 'published'
  | 'withdrawn'
  | 'expired';

export type GeographicRelevance =
  | 'lga_in_scope'
  | 'state_in_scope'
  | 'state_in_scope_lga_unknown'
  | 'not_in_scope';

export type UrgencyOutcome =
  | 'monitor_and_follow_guide'
  | 'same_day_care'
  | 'urgent_now'
  | 'emergency';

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

export type UrgencyAssessment = {
  outcome: UrgencyOutcome;
  ruleVersion: typeof CHOLERA_RULE_VERSION;
  reasons: string[];
  headline: string;
  immediateAction: string;
  possibleCauses: string;
  emergencyNumber: '112';
  outbreakInformationNumber: '6232';
  trainingOnly: true;
};

const normalizePlace = (value: string | null | undefined) =>
  String(value ?? '').trim().toLocaleLowerCase('en-NG');

export function resolveGeographicRelevance(input: {
  warningState: string;
  warningLgas: string[];
  selectedState: string | null;
  selectedLga: string | null;
}): GeographicRelevance {
  const selectedState = normalizePlace(input.selectedState);
  const warningState = normalizePlace(input.warningState);
  if (!selectedState || selectedState !== warningState) return 'not_in_scope';

  if (input.warningLgas.length === 0) return 'state_in_scope';
  if (!normalizePlace(input.selectedLga)) return 'state_in_scope_lga_unknown';

  return input.warningLgas.some((lga) => normalizePlace(lga) === normalizePlace(input.selectedLga))
    ? 'lga_in_scope'
    : 'not_in_scope';
}

export function canPublishLiveWarning(input: {
  status: PathwayWarningStatus;
  sourceUrl?: string | null;
  reviewerId?: string | null;
  organizationId?: string | null;
  reviewedAt?: string | null;
  validFrom?: string | null;
  validUntil?: string | null;
  guideReviewStatus?: string | null;
}): boolean {
  if (input.status !== 'published') return false;
  if (!input.sourceUrl || !input.reviewerId || !input.organizationId || !input.reviewedAt) return false;
  if (input.guideReviewStatus !== 'clinically_reviewed') return false;

  const from = Date.parse(input.validFrom ?? '');
  const until = Date.parse(input.validUntil ?? '');
  return Number.isFinite(from) && Number.isFinite(until) && until > from;
}

export function assessCholeraUrgency(answers: CholeraUrgencyAnswers): UrgencyAssessment {
  const reasons: string[] = [];

  if (answers.alertness === 'unconscious' || answers.alertness === 'confused') {
    reasons.push('Confusion or unconsciousness is an emergency danger sign.');
  }
  if (answers.convulsion) reasons.push('A convulsion is an emergency danger sign.');
  if (!answers.canDrink) reasons.push('Unable to drink or breast-feed.');

  if (reasons.length > 0) {
    return {
      outcome: 'emergency',
      ruleVersion: CHOLERA_RULE_VERSION,
      reasons,
      headline: 'Get emergency help now',
      immediateAction: 'Go to the nearest emergency-capable facility now. Call 112 if immediate help or safe transport is not available. Give oral rehydration solution only if the person is awake and able to drink safely.',
      possibleCauses: possibleCausesCopy(),
      emergencyNumber: '112',
      outbreakInformationNumber: '6232',
      trainingOnly: true,
    };
  }

  if (answers.vomiting === 'everything') reasons.push('Unable to keep fluids down because of vomiting.');
  if (answers.weakness === 'unable_to_sit') reasons.push('Severe weakness or inability to sit without help.');
  if (answers.dizziness) reasons.push('Dizziness can be a sign of dehydration.');
  if (answers.sunkenEyes) reasons.push('Sunken eyes can be a sign of dehydration.');
  if (answers.wateryStools === 'three_or_more') reasons.push('Three or more watery stools can cause rapid fluid loss.');

  if (reasons.length > 0) {
    return {
      outcome: 'urgent_now',
      ruleVersion: CHOLERA_RULE_VERSION,
      reasons,
      headline: 'Seek care now',
      immediateAction: 'Start oral rehydration solution and go to a health facility, oral rehydration point, or cholera treatment centre as soon as possible. Do not wait for MedGuard to identify the cause.',
      possibleCauses: possibleCausesCopy(),
      emergencyNumber: '112',
      outbreakInformationNumber: '6232',
      trainingOnly: true,
    };
  }

  if (
    answers.wateryStools === 'one_or_two' ||
    answers.vomiting === 'some' ||
    answers.bloodInStool ||
    answers.ageGroup === 'under_5' ||
    answers.ageGroup === 'age_65_plus'
  ) {
    const reasons = [
      answers.bloodInStool
        ? 'Blood in stool needs clinical assessment.'
        : 'Diarrhoea or vomiting can worsen and should be assessed the same day.',
    ];
    return {
      outcome: 'same_day_care',
      ruleVersion: CHOLERA_RULE_VERSION,
      reasons,
      headline: 'Arrange same-day care',
      immediateAction: 'Keep drinking safe fluids and oral rehydration solution, monitor for danger signs, and contact a qualified health provider today.',
      possibleCauses: possibleCausesCopy(),
      emergencyNumber: '112',
      outbreakInformationNumber: '6232',
      trainingOnly: true,
    };
  }

  return {
    outcome: 'monitor_and_follow_guide',
    ruleVersion: CHOLERA_RULE_VERSION,
    reasons: ['No diarrhoea, vomiting, or reviewed danger sign was selected.'],
    headline: 'No urgent danger sign selected',
    immediateAction: 'Continue to monitor how the person feels. If watery diarrhoea, repeated vomiting, weakness, confusion, or difficulty drinking begins, seek care promptly.',
    possibleCauses: possibleCausesCopy(),
    emergencyNumber: '112',
    outbreakInformationNumber: '6232',
    trainingOnly: true,
  };
}

function possibleCausesCopy(): string {
  return 'Watery diarrhoea and vomiting can have several causes, including cholera and other infections. Only a qualified clinician and appropriate testing can determine the cause.';
}

export function publicWarningState(input: {
  hasCurrentWarning: boolean;
  sourceAvailable: boolean;
  isStale: boolean;
}): 'current_warning' | 'no_current_warning' | 'source_unavailable' | 'stale' {
  if (!input.sourceAvailable) return 'source_unavailable';
  if (input.isStale) return 'stale';
  return input.hasCurrentWarning ? 'current_warning' : 'no_current_warning';
}
