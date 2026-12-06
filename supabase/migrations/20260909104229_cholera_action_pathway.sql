-- MedGuard cholera action pathway
--
-- This migration adds a new, explicit domain model beside the legacy
-- verified_reports/risk_forecast tables.  Existing data is preserved while
-- callers migrate to the reviewed-warning and verified-care interfaces.

create schema if not exists private;

-- The legacy reasons remain readable, but new public disease alerts use the
-- explicit reviewed-warning reason. Forecast rows never dispatch through the
-- cholera pathway.
alter table public.sms_outbox drop constraint if exists sms_outbox_reason_check;
alter table public.sms_outbox add constraint sms_outbox_reason_check
  check (reason in ('forecast', 'verified_report', 'health_post', 'tip_digest', 'reviewed_warning'));

alter table public.notification_log
  drop constraint if exists notification_log_notification_type_check;
alter table public.notification_log
  add constraint notification_log_notification_type_check
  check (notification_type in (
    'checkin_reminder', 'community_trend', 'streak_milestone', 'health_post',
    'risk_change', 'reviewed_warning', 'general'
  ));

-- Research Lab forecasts must not notify. Remove the legacy hourly scheduler and
-- make its database entry point a harmless no-op for environments applying this
-- migration before the retired Edge Function is deployed.
do $$
declare v_job_id bigint;
begin
  for v_job_id in select jobid from cron.job where jobname = 'dispatch-risk-change-notifications' loop
    perform cron.unschedule(v_job_id);
  end loop;
end;
$$;

create or replace function public.dispatch_risk_change_notifications()
returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  raise notice 'Risk change notifications are retired; model output is Research Lab only.';
end;
$$;

create table if not exists public.pathway_organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  organization_type text not null check (organization_type in ('clinical', 'public_health', 'wash', 'community', 'training')),
  operating_state text,
  status text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pathway_organization_members (
  organization_id uuid not null references public.pathway_organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('organization_admin', 'health_reviewer', 'facility_coordinator', 'observer')),
  status text not null default 'invited' check (status in ('invited', 'active', 'suspended')),
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table if not exists public.pathway_source_candidates (
  id uuid primary key default gen_random_uuid(),
  assigned_organization_id uuid references public.pathway_organizations(id) on delete restrict,
  publisher text not null,
  title text not null,
  source_url text not null,
  source_kind text not null check (source_kind in ('official_notice', 'partner_report')),
  disease_pathway text not null default 'cholera',
  published_at timestamptz,
  fetched_at timestamptz not null default now(),
  last_checked_at timestamptz not null default now(),
  content_fingerprint text not null unique,
  review_status text not null default 'candidate' check (review_status in ('candidate', 'in_review', 'accepted', 'rejected', 'superseded')),
  ingest_error_category text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (source_kind = 'official_notice' and assigned_organization_id is null)
    or (source_kind = 'partner_report' and assigned_organization_id is not null)
  )
);

create table if not exists public.pathway_action_guide_versions (
  id uuid primary key default gen_random_uuid(),
  disease_pathway text not null,
  locale text not null default 'en' check (locale ~ '^[a-z]{2}(?:-[A-Z]{2})?$'),
  version integer not null check (version > 0),
  title text not null,
  prevention_steps jsonb not null default '[]'::jsonb check (jsonb_typeof(prevention_steps) = 'array'),
  immediate_care_steps jsonb not null default '[]'::jsonb check (jsonb_typeof(immediate_care_steps) = 'array'),
  danger_signs jsonb not null default '[]'::jsonb check (jsonb_typeof(danger_signs) = 'array'),
  escalation_contacts jsonb not null default '[]'::jsonb check (jsonb_typeof(escalation_contacts) = 'array'),
  source_urls jsonb not null default '[]'::jsonb check (jsonb_typeof(source_urls) = 'array'),
  review_status text not null default 'draft' check (review_status in ('draft', 'source_grounded_training', 'clinically_reviewed', 'retired')),
  reviewed_by_member uuid,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (disease_pathway, locale, version)
);

-- Experimental results have their own storage and vocabulary. They are never
-- read by the public warning interface and receive no anon/authenticated grant.
create table if not exists public.pathway_experimental_outlooks (
  id uuid primary key default gen_random_uuid(),
  disease_pathway text not null,
  state text not null,
  lga text,
  model_name text not null,
  model_version text not null,
  training_period daterange not null,
  horizon_days integer not null check (horizon_days between 1 and 365),
  validation_status text not null default 'unvalidated'
    check (validation_status in ('unvalidated', 'retrospective_only', 'prospective_validation', 'validated', 'retired')),
  limitations text not null check (char_length(limitations) between 20 and 2000),
  output jsonb not null default '{}'::jsonb check (jsonb_typeof(output) = 'object'),
  generated_at timestamptz not null,
  valid_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (valid_until is null or valid_until > generated_at)
);

create table if not exists public.pathway_reviewed_warnings (
  id uuid primary key default gen_random_uuid(),
  source_candidate_id uuid references public.pathway_source_candidates(id) on delete restrict,
  action_guide_version_id uuid not null references public.pathway_action_guide_versions(id) on delete restrict,
  reviewing_organization_id uuid references public.pathway_organizations(id) on delete restrict,
  disease_pathway text not null,
  title text not null,
  summary text not null,
  publisher text not null,
  source_url text not null,
  evidence_kind text not null check (evidence_kind in ('official_notice', 'partner_reviewed_report')),
  state text not null,
  scope_description text not null,
  locale text not null default 'en',
  publisher_published_at timestamptz not null,
  reviewed_at timestamptz,
  reviewed_by_member uuid,
  valid_from timestamptz not null,
  valid_until timestamptz not null check (valid_until > valid_from),
  status text not null default 'draft' check (status in ('draft', 'in_review', 'training', 'published', 'withdrawn', 'expired')),
  is_training boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'training') = is_training),
  check (status not in ('published') or (reviewed_at is not null and reviewed_by_member is not null and reviewing_organization_id is not null))
);

create table if not exists public.pathway_warning_lgas (
  warning_id uuid not null references public.pathway_reviewed_warnings(id) on delete cascade,
  lga_name text not null,
  primary key (warning_id, lga_name)
);

create table if not exists public.pathway_response_points (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.pathway_organizations(id) on delete restrict,
  name text not null,
  state text not null,
  lga text,
  address text,
  latitude double precision,
  longitude double precision,
  phone text,
  directions_url text,
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'training', 'verified', 'suspended', 'expired')),
  last_verified_at timestamptz,
  verification_expires_at timestamptz,
  verified_by_member uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (latitude is null or latitude between -90 and 90),
  check (longitude is null or longitude between -180 and 180),
  check (verification_status <> 'verified' or (last_verified_at is not null and verification_expires_at > last_verified_at and verified_by_member is not null))
);

create table if not exists public.pathway_response_point_capabilities (
  id uuid primary key default gen_random_uuid(),
  response_point_id uuid not null references public.pathway_response_points(id) on delete cascade,
  disease_pathway text not null,
  capability text not null check (capability in ('assessment', 'oral_rehydration', 'stabilization', 'referral', 'information')),
  status text not null default 'unverified' check (status in ('unverified', 'training', 'available', 'unavailable')),
  available_from timestamptz,
  available_until timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (response_point_id, disease_pathway, capability),
  check (available_until is null or available_from is null or available_until > available_from)
);

create table if not exists public.pathway_care_handoffs (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  response_point_id uuid not null references public.pathway_response_points(id) on delete restrict,
  warning_id uuid references public.pathway_reviewed_warnings(id) on delete set null,
  referral_code text not null unique check (referral_code ~ '^MG-[A-Z0-9]{8}$'),
  urgency_outcome text not null check (urgency_outcome in ('monitor_and_follow_guide', 'same_day_care', 'urgent_now', 'emergency')),
  rule_version text not null,
  relevant_answers jsonb not null default '{}'::jsonb check (jsonb_typeof(relevant_answers) = 'object'),
  contact_details jsonb not null default '{}'::jsonb check (jsonb_typeof(contact_details) = 'object'),
  consent_version text not null,
  consented_at timestamptz not null,
  expires_at timestamptz not null,
  status text not null default 'submitted' check (status in ('submitted', 'acknowledged', 'declined', 'arrived', 'closed', 'expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_at > consented_at)
);

create table if not exists public.pathway_handoff_events (
  id bigint generated always as identity primary key,
  handoff_id uuid not null references public.pathway_care_handoffs(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('submitted', 'acknowledged', 'declined', 'arrived', 'closed', 'expired')),
  safe_note text,
  created_at timestamptz not null default now()
);

create table if not exists public.pathway_community_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid references auth.users(id) on delete set null,
  reporter_type text not null check (reporter_type in ('community_member', 'community_worker', 'health_worker')),
  state text not null,
  lga text,
  observation text not null check (char_length(observation) between 20 and 1500),
  assigned_organization_id uuid references public.pathway_organizations(id) on delete set null,
  review_status text not null default 'received' check (review_status in ('received', 'in_review', 'rejected', 'escalated', 'closed')),
  response_acknowledged_at timestamptz,
  reviewed_by_member uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pathway_partner_audit_log (
  id bigint generated always as identity primary key,
  organization_id uuid references public.pathway_organizations(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  outcome text not null check (outcome in ('accepted', 'rejected', 'failed')),
  created_at timestamptz not null default now()
);

create index if not exists pathway_warnings_scope_idx
  on public.pathway_reviewed_warnings (state, status, valid_until desc);
create index if not exists pathway_experimental_outlooks_scope_idx
  on public.pathway_experimental_outlooks (state, disease_pathway, generated_at desc);
create index if not exists pathway_members_user_idx
  on public.pathway_organization_members (user_id, status, organization_id);
create index if not exists pathway_source_candidates_organization_idx
  on public.pathway_source_candidates (assigned_organization_id, review_status, created_at desc)
  where assigned_organization_id is not null;
create index if not exists pathway_warnings_source_candidate_idx
  on public.pathway_reviewed_warnings (source_candidate_id)
  where source_candidate_id is not null;
create index if not exists pathway_warnings_guide_idx
  on public.pathway_reviewed_warnings (action_guide_version_id);
create index if not exists pathway_warnings_organization_idx
  on public.pathway_reviewed_warnings (reviewing_organization_id, status, created_at desc)
  where reviewing_organization_id is not null;
create index if not exists pathway_warning_lgas_name_idx
  on public.pathway_warning_lgas (lga_name, warning_id);
create index if not exists pathway_response_points_scope_idx
  on public.pathway_response_points (state, lga, verification_status, verification_expires_at);
create index if not exists pathway_response_points_organization_idx
  on public.pathway_response_points (organization_id, verification_status, updated_at desc);
create index if not exists pathway_handoffs_owner_idx
  on public.pathway_care_handoffs (owner_user_id, created_at desc);
create index if not exists pathway_handoffs_response_idx
  on public.pathway_care_handoffs (response_point_id, status, created_at desc);
create index if not exists pathway_handoffs_warning_idx
  on public.pathway_care_handoffs (warning_id)
  where warning_id is not null;
create index if not exists pathway_handoff_events_handoff_idx
  on public.pathway_handoff_events (handoff_id, created_at);
create index if not exists pathway_reports_review_idx
  on public.pathway_community_reports (assigned_organization_id, review_status, created_at desc);
create index if not exists pathway_reports_owner_idx
  on public.pathway_community_reports (reporter_user_id, created_at desc)
  where reporter_user_id is not null;
create index if not exists pathway_audit_organization_idx
  on public.pathway_partner_audit_log (organization_id, created_at desc)
  where organization_id is not null;

create or replace function private.pathway_set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function private.is_active_pathway_member(
  p_organization_id uuid,
  p_roles text[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.pathway_organization_members m
     where m.organization_id = p_organization_id
       and m.user_id = (select auth.uid())
       and m.status = 'active'
       and (p_roles is null or m.role = any (p_roles))
  );
$$;

revoke all on function private.pathway_set_updated_at() from public;
revoke all on function private.is_active_pathway_member(uuid, text[]) from public;
grant usage on schema private to authenticated;
grant execute on function private.is_active_pathway_member(uuid, text[]) to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'pathway_organizations',
    'pathway_organization_members',
    'pathway_source_candidates',
    'pathway_action_guide_versions',
    'pathway_experimental_outlooks',
    'pathway_reviewed_warnings',
    'pathway_response_points',
    'pathway_response_point_capabilities',
    'pathway_care_handoffs',
    'pathway_community_reports'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function private.pathway_set_updated_at()',
      'trg_' || table_name || '_updated_at',
      table_name
    );
  end loop;
end;
$$;

alter table public.pathway_organizations enable row level security;
alter table public.pathway_organization_members enable row level security;
alter table public.pathway_source_candidates enable row level security;
alter table public.pathway_action_guide_versions enable row level security;
alter table public.pathway_experimental_outlooks enable row level security;
alter table public.pathway_reviewed_warnings enable row level security;
alter table public.pathway_warning_lgas enable row level security;
alter table public.pathway_response_points enable row level security;
alter table public.pathway_response_point_capabilities enable row level security;
alter table public.pathway_care_handoffs enable row level security;
alter table public.pathway_handoff_events enable row level security;
alter table public.pathway_community_reports enable row level security;
alter table public.pathway_partner_audit_log enable row level security;

create policy "public reads published or training pathway warnings"
  on public.pathway_reviewed_warnings for select
  to anon, authenticated
  using (
    status = 'training'
    or (status = 'published' and valid_from <= now() and valid_until > now())
  );

create policy "public reads warning lgas"
  on public.pathway_warning_lgas for select
  to anon, authenticated
  using (exists (
    select 1 from public.pathway_reviewed_warnings w
    where w.id = warning_id
      and (w.status = 'training' or (w.status = 'published' and w.valid_from <= now() and w.valid_until > now()))
  ));

create policy "public reads approved pathway guides"
  on public.pathway_action_guide_versions for select
  to anon, authenticated
  using (review_status in ('source_grounded_training', 'clinically_reviewed'));

create policy "public reads active verified response points"
  on public.pathway_response_points for select
  to anon, authenticated
  using (
    verification_status = 'training'
    or (verification_status = 'verified' and verification_expires_at > now())
  );

create policy "public reads active response capabilities"
  on public.pathway_response_point_capabilities for select
  to anon, authenticated
  using (
    status = 'training'
    or (
      status = 'available'
      and (available_from is null or available_from <= now())
      and (available_until is null or available_until > now())
    )
  );

create policy "owners read their pathway handoffs"
  on public.pathway_care_handoffs for select
  to authenticated
  using ((select auth.uid()) = owner_user_id);

create policy "owners read their pathway handoff events"
  on public.pathway_handoff_events for select
  to authenticated
  using (exists (
    select 1 from public.pathway_care_handoffs h
    where h.id = handoff_id and h.owner_user_id = (select auth.uid())
  ));

create policy "reporters read their pathway reports"
  on public.pathway_community_reports for select
  to authenticated
  using ((select auth.uid()) = reporter_user_id);

create policy "members read their own pathway memberships"
  on public.pathway_organization_members for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "partner membership reads require mfa"
  on public.pathway_organization_members as restrictive
  for select
  to authenticated
  using ((select coalesce(auth.jwt()->>'aal', 'aal1')) = 'aal2');

create policy "members read their pathway organization"
  on public.pathway_organizations for select
  to authenticated
  using (private.is_active_pathway_member(id, null));

create policy "partner organization reads require mfa"
  on public.pathway_organizations as restrictive
  for select
  to authenticated
  using ((select coalesce(auth.jwt()->>'aal', 'aal1')) = 'aal2');

revoke all on public.pathway_organizations from anon, authenticated;
revoke all on public.pathway_organization_members from anon, authenticated;
revoke all on public.pathway_source_candidates from anon, authenticated;
revoke all on public.pathway_action_guide_versions from anon, authenticated;
revoke all on public.pathway_experimental_outlooks from anon, authenticated;
revoke all on public.pathway_reviewed_warnings from anon, authenticated;
revoke all on public.pathway_warning_lgas from anon, authenticated;
revoke all on public.pathway_response_points from anon, authenticated;
revoke all on public.pathway_response_point_capabilities from anon, authenticated;
revoke all on public.pathway_care_handoffs from anon, authenticated;
revoke all on public.pathway_handoff_events from anon, authenticated;
revoke all on public.pathway_community_reports from anon, authenticated;
revoke all on public.pathway_partner_audit_log from anon, authenticated;
grant select on public.pathway_reviewed_warnings to anon, authenticated;
grant select on public.pathway_warning_lgas to anon, authenticated;
grant select on public.pathway_action_guide_versions to anon, authenticated;
grant select on public.pathway_response_points to anon, authenticated;
grant select on public.pathway_response_point_capabilities to anon, authenticated;
grant select on public.pathway_care_handoffs to authenticated;
grant select on public.pathway_handoff_events to authenticated;
grant select on public.pathway_community_reports to authenticated;
grant select on public.pathway_organization_members to authenticated;
grant select on public.pathway_organizations to authenticated;
grant select, insert, update, delete on public.pathway_organizations to service_role;
grant select, insert, update, delete on public.pathway_organization_members to service_role;
grant select, insert, update, delete on public.pathway_source_candidates to service_role;
grant select, insert, update, delete on public.pathway_action_guide_versions to service_role;
grant select, insert, update, delete on public.pathway_experimental_outlooks to service_role;
grant select, insert, update, delete on public.pathway_reviewed_warnings to service_role;
grant select, insert, update, delete on public.pathway_warning_lgas to service_role;
grant select, insert, update, delete on public.pathway_response_points to service_role;
grant select, insert, update, delete on public.pathway_response_point_capabilities to service_role;
grant select, insert, update, delete on public.pathway_care_handoffs to service_role;
grant select, insert, update, delete on public.pathway_handoff_events to service_role;
grant select, insert, update, delete on public.pathway_community_reports to service_role;
grant select, insert, update, delete on public.pathway_partner_audit_log to service_role;

comment on table public.pathway_reviewed_warnings is
  'Reviewed or explicitly historical-training notices. Weather and model output never write to this table.';
comment on table public.pathway_community_reports is
  'Unverified observations held for accountable partner review; never public warnings by themselves.';
comment on table public.pathway_care_handoffs is
  'Minimal, consented, time-bounded referral summaries. Not a longitudinal medical record.';

-- Source-grounded English training guide. It is deliberately not marked as
-- clinically reviewed and cannot be reused for a live warning until a qualified
-- reviewer promotes or versions it.
insert into public.pathway_organizations (
  id, name, slug, organization_type, operating_state, status
) values (
  '10000000-0000-4000-8000-000000000001',
  'MedGuard Training Workspace',
  'medguard-training',
  'training',
  'Kwara',
  'active'
) on conflict (id) do nothing;

insert into public.pathway_action_guide_versions (
  id, disease_pathway, locale, version, title,
  prevention_steps, immediate_care_steps, danger_signs,
  escalation_contacts, source_urls, review_status, review_note
) values (
  '20000000-0000-4000-8000-000000000001',
  'cholera',
  'en',
  1,
  'Cholera training action guide',
  '["Use safe water for drinking and food preparation.","Wash hands with soap and safe water.","Keep food covered and prepare it safely."]'::jsonb,
  '["Start oral rehydration solution as soon as watery diarrhoea begins.","Continue giving safe fluids while arranging care.","Go to a health facility, oral rehydration point, or cholera treatment centre as quickly as possible."]'::jsonb,
  '["Confusion, unusual drowsiness, or unconsciousness","Unable to drink or breast-feed","Vomiting everything or unable to keep fluids down","Severe weakness, unable to sit up, or dizziness","Convulsion","Severe watery diarrhoea or signs of dehydration"]'::jsonb,
  '[{"label":"Nigeria emergency","value":"112","purpose":"Immediate emergency"},{"label":"NCDC Connect Centre","value":"6232","purpose":"Outbreak information"}]'::jsonb,
  '["https://www.who.int/news-room/questions-and-answers/item/cholera-outbreaks","https://ncdc.gov.ng/themes/common/docs/protocols/45_1507196550.pdf"]'::jsonb,
  'source_grounded_training',
  'Historical demonstration content grounded in WHO and NCDC materials. Qualified clinical and public-health review is required before live use.'
) on conflict (id) do nothing;

insert into public.pathway_source_candidates (
  id, publisher, title, source_url, source_kind, disease_pathway,
  published_at, fetched_at, last_checked_at, content_fingerprint, review_status
) values (
  '30000000-0000-4000-8000-000000000001',
  'World Health Organization',
  'Cholera – Nigeria',
  'https://www.who.int/emergencies/disease-outbreak-news/item/12-july-2017-cholera-nigeria-en',
  'official_notice',
  'cholera',
  '2017-07-12T00:00:00Z',
  now(),
  now(),
  'who-2017-kwara-cholera-don',
  'accepted'
) on conflict (id) do nothing;

insert into public.pathway_reviewed_warnings (
  id, source_candidate_id, action_guide_version_id, reviewing_organization_id,
  disease_pathway, title, summary, publisher, source_url, evidence_kind,
  state, scope_description, locale, publisher_published_at,
  valid_from, valid_until, status, is_training
) values (
  '40000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  'cholera',
  'Historical Kwara cholera response',
  'WHO documented suspected cholera cases in five Kwara LGAs in 2017. This replay is for training and does not describe current conditions.',
  'World Health Organization',
  'https://www.who.int/emergencies/disease-outbreak-news/item/12-july-2017-cholera-nigeria-en',
  'official_notice',
  'Kwara',
  'Five LGAs reported in the source: Asa, Ilorin East, Ilorin South, Ilorin West, and Moro.',
  'en',
  '2017-07-12T00:00:00Z',
  '2017-05-01T00:00:00Z',
  '2017-07-01T00:00:00Z',
  'training',
  true
) on conflict (id) do nothing;

insert into public.pathway_warning_lgas (warning_id, lga_name)
values
  ('40000000-0000-4000-8000-000000000001', 'Asa'),
  ('40000000-0000-4000-8000-000000000001', 'Ilorin East'),
  ('40000000-0000-4000-8000-000000000001', 'Ilorin South'),
  ('40000000-0000-4000-8000-000000000001', 'Ilorin West'),
  ('40000000-0000-4000-8000-000000000001', 'Moro')
on conflict do nothing;

insert into public.pathway_response_points (
  id, organization_id, name, state, lga, address,
  verification_status, last_verified_at, verification_expires_at
) values (
  '50000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  'Training response point',
  'Kwara',
  'Ilorin West',
  'Historical exercise only — no live service is represented.',
  'training',
  now(),
  now() + interval '10 years'
) on conflict (id) do nothing;

insert into public.pathway_response_point_capabilities (
  response_point_id, disease_pathway, capability, status, notes
) values
  ('50000000-0000-4000-8000-000000000001', 'cholera', 'assessment', 'training', 'Exercise capability only.'),
  ('50000000-0000-4000-8000-000000000001', 'cholera', 'oral_rehydration', 'training', 'Exercise capability only.'),
  ('50000000-0000-4000-8000-000000000001', 'cholera', 'referral', 'training', 'Exercise capability only.')
on conflict (response_point_id, disease_pathway, capability) do nothing;
