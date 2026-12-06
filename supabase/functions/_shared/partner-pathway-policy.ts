export type PartnerRole =
  | 'organization_admin'
  | 'health_reviewer'
  | 'facility_coordinator'
  | 'observer';

/** Only live, published warnings with a future expiry belong in attention counts. */
export function warningExpiresSoon(warning: { status: string; is_training?: boolean; valid_until: string }, now: number): boolean {
  const expiry = Date.parse(warning.valid_until);
  return warning.status === 'published' && !warning.is_training && expiry > now && expiry <= now + 48 * 60 * 60 * 1000;
}

export type PartnerAction =
  | 'dashboard'
  | 'set_warning_status'
  | 'set_source_status'
  | 'set_guide_status'
  | 'create_warning_draft'
  | 'create_response_point'
  | 'set_response_point_status'
  | 'update_handoff'
  | 'review_community_report'
  | 'acknowledge_community_response'
  | 'manage_member';

const ROLE_PERMISSIONS: Record<PartnerRole, ReadonlySet<PartnerAction>> = {
  organization_admin: new Set([
    'dashboard',
    'set_warning_status',
    'set_source_status',
    'create_warning_draft',
    'create_response_point',
    'set_response_point_status',
    'update_handoff',
    'review_community_report',
    'acknowledge_community_response',
    'manage_member',
  ]),
  health_reviewer: new Set(['dashboard', 'create_warning_draft', 'set_warning_status', 'set_source_status', 'set_guide_status', 'review_community_report', 'acknowledge_community_response']),
  facility_coordinator: new Set(['dashboard', 'create_response_point', 'set_response_point_status', 'update_handoff']),
  observer: new Set(['dashboard']),
};

const HANDOFF_TRANSITIONS: Readonly<Record<string, ReadonlyArray<string>>> = {
  submitted: ['acknowledged', 'declined', 'expired'],
  acknowledged: ['arrived', 'closed', 'expired'],
  arrived: ['closed'],
};

const WARNING_TRANSITIONS: Readonly<Record<string, ReadonlyArray<string>>> = {
  draft: ['in_review', 'withdrawn'],
  in_review: ['published', 'withdrawn'],
  published: ['withdrawn', 'expired'],
  training: [],
  withdrawn: [],
  expired: [],
};

export function canPerformPartnerAction(role: PartnerRole, action: PartnerAction): boolean {
  return ROLE_PERMISSIONS[role].has(action);
}

export function canTransitionWarning(currentStatus: string, nextStatus: string, isTraining: boolean): boolean {
  if (isTraining) return false;
  return WARNING_TRANSITIONS[currentStatus]?.includes(nextStatus) ?? false;
}

export function partnerReadScopes(role: PartnerRole) {
  const isAdmin = role === 'organization_admin';
  return {
    reviewMaterial: isAdmin || role === 'health_reviewer',
    handoffs: isAdmin || role === 'facility_coordinator',
    communityReports: isAdmin || role === 'health_reviewer',
    members: isAdmin,
  } as const;
}

export function canTransitionHandoff(from: string, to: string): boolean {
  return HANDOFF_TRANSITIONS[from]?.includes(to) ?? false;
}

export function publicationReview(input: {
  existingReviewerId?: string | null;
  existingReviewedAt?: string | null;
  actorUserId: string;
  nowIso: string;
}) {
  return {
    reviewerId: input.existingReviewerId ?? input.actorUserId,
    reviewedAt: input.existingReviewedAt ?? input.nowIso,
  };
}

export function capabilityWindowForPoint(input: {
  pointStatus: 'verified' | 'suspended' | 'expired';
  nowIso: string;
  verificationExpiresAt?: string;
}) {
  if (input.pointStatus === 'verified') {
    if (!input.verificationExpiresAt) throw new Error('A verified response point needs a capability expiry.');
    return {
      status: 'available' as const,
      availableFrom: input.nowIso,
      availableUntil: input.verificationExpiresAt,
    };
  }
  return {
    status: 'unavailable' as const,
    availableFrom: input.nowIso,
    availableUntil: null,
  };
}
