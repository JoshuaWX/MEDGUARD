export type PartnerRole = 'organization_admin' | 'health_reviewer' | 'facility_coordinator' | 'observer';
export type Tab = 'overview' | 'warnings' | 'care' | 'reports' | 'team';

export type Membership = {
  organization_id: string;
  role: PartnerRole;
  pathway_organizations: { id: string; name: string; operating_state: string | null; organization_type: string } | null;
};

export type PartnerDashboard = {
  role: PartnerRole;
  userId: string;
  organizationId: string;
  attention: { expiringWarnings: number; staleResponsePoints: number; unacknowledgedHandoffs: number; pendingReports: number };
  sourceCandidates: Array<{ id: string; publisher: string; title: string; source_kind: string; published_at: string | null; review_status: string; assigned_organization_id: string | null; last_checked_at: string; ingest_error_category: string | null }>;
  actionGuides: Array<{ id: string; title: string; locale: string; version: number; review_status: string; reviewed_at: string | null }>;
  warnings: Array<{ id: string; title: string; state: string; scope_description: string; publisher: string; publisher_published_at: string; valid_until: string; status: string; is_training: boolean; source_candidate_id: string | null; action_guide_version_id: string; pathway_source_candidates: { review_status: string } | null; pathway_action_guide_versions: { review_status: string } | null; updated_at: string }>;
  responsePoints: Array<{ id: string; name: string; state: string; lga: string | null; verification_status: string; last_verified_at: string | null; verification_expires_at: string | null; updated_at: string }>;
  responsePointCapabilities: Array<{ id: string; response_point_id: string; capability: string; status: string; available_from: string | null; available_until: string | null; notes: string | null }>;
  handoffs: Array<{ id: string; referral_code: string; response_point_id: string; urgency_outcome: string; status: string; consented_at: string; expires_at: string; created_at: string }>;
  reports: Array<{ id: string; reporter_type: string; state: string; lga: string | null; observation: string; review_status: string; response_acknowledged_at: string | null; created_at: string }>;
  members: Array<{ user_id: string; role: PartnerRole; status: string; accepted_at: string | null; created_at: string }>;
};
