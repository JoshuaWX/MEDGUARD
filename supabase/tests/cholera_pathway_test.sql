begin;
select plan(33);

select has_table('public', 'pathway_reviewed_warnings', 'reviewed warnings table exists');
select has_table('public', 'pathway_action_guide_versions', 'versioned action guides table exists');
select has_table('public', 'pathway_experimental_outlooks', 'experimental outlooks are stored outside public warnings');
select has_table('public', 'pathway_response_points', 'verified response points table exists');
select has_table('public', 'pathway_care_handoffs', 'minimal care handoffs table exists');
select has_table('public', 'pathway_community_reports', 'private review queue table exists');
select has_table('public', 'pathway_partner_audit_log', 'partner audit log exists');
select has_column('public', 'pathway_source_candidates', 'assigned_organization_id', 'partner source candidates can be assigned to one organization');

select is(has_table_privilege('anon', 'public.pathway_reviewed_warnings', 'select'), true, 'guests can read publishable warning rows through RLS');
select is(has_table_privilege('anon', 'public.pathway_action_guide_versions', 'select'), true, 'guests can read approved or training action guides through RLS');
select is(has_table_privilege('anon', 'public.pathway_response_points', 'select'), true, 'guests can browse eligible response points through RLS');
select is(has_table_privilege('anon', 'public.pathway_care_handoffs', 'select'), false, 'guests cannot read handoffs');
select is(has_table_privilege('anon', 'public.pathway_experimental_outlooks', 'select'), false, 'guests cannot read Research Lab output directly');
select is(has_table_privilege('anon', 'public.pathway_care_handoffs', 'insert'), false, 'guests cannot create handoffs directly');
select is(has_table_privilege('authenticated', 'public.pathway_care_handoffs', 'insert'), false, 'authenticated clients cannot bypass consented handoff function');
select is(has_table_privilege('authenticated', 'public.pathway_community_reports', 'insert'), false, 'clients cannot bypass future reviewed report submission interface');
select is(has_table_privilege('authenticated', 'public.pathway_partner_audit_log', 'select'), false, 'partner audit data is not directly exposed');
select is(has_table_privilege('anon', 'public.pathway_source_candidates', 'select'), false, 'guests cannot read the private source-review queue');
select is(has_table_privilege('service_role', 'public.pathway_partner_audit_log', 'insert'), true, 'service role can append partner audits');

select is(
  (select relrowsecurity from pg_class where oid = 'public.pathway_reviewed_warnings'::regclass),
  true,
  'warning RLS is enabled'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.pathway_care_handoffs'::regclass),
  true,
  'handoff RLS is enabled'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.pathway_partner_audit_log'::regclass),
  true,
  'audit-log RLS is enabled'
);

select is(
  (select status from public.pathway_reviewed_warnings where id = '40000000-0000-4000-8000-000000000001'),
  'training',
  'WHO Kwara replay is explicitly training data'
);
select is(
  (select publisher from public.pathway_reviewed_warnings where id = '40000000-0000-4000-8000-000000000001'),
  'World Health Organization',
  'training warning keeps its publisher'
);
select is(
  (select count(*)::integer from public.pathway_warning_lgas where warning_id = '40000000-0000-4000-8000-000000000001'),
  5,
  'historical warning has the five documented Kwara LGAs'
);
select results_eq(
  $$select lga_name from public.pathway_warning_lgas where warning_id = '40000000-0000-4000-8000-000000000001' order by lga_name$$,
  $$values ('Asa'), ('Ilorin East'), ('Ilorin South'), ('Ilorin West'), ('Moro')$$,
  'historical warning scope exactly matches the documented LGAs'
);
select is(
  (select review_status from public.pathway_action_guide_versions where id = '20000000-0000-4000-8000-000000000001'),
  'source_grounded_training',
  'seeded guide does not claim clinical review'
);
select is(
  (select verification_status from public.pathway_response_points where id = '50000000-0000-4000-8000-000000000001'),
  'training',
  'seeded destination cannot masquerade as a live verified service'
);

insert into auth.users (id, aud, role, email) values
  ('e0000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'audit-pathway-a@example.test'),
  ('e0000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'audit-pathway-b@example.test');
insert into public.pathway_organizations (id, name, slug, organization_type, status) values
  ('e1000000-0000-4000-8000-000000000001', 'Audit partner A', 'audit-partner-a', 'training', 'active'),
  ('e1000000-0000-4000-8000-000000000002', 'Audit partner B', 'audit-partner-b', 'training', 'active');
insert into public.pathway_organization_members (organization_id, user_id, role, status) values
  ('e1000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'health_reviewer', 'active'),
  ('e1000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000002', 'facility_coordinator', 'active');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000001","aal":"aal1"}', true);
select is((select count(*) from public.pathway_organizations), 0::bigint, 'partner has no organization access before MFA');
select is((select count(*) from public.pathway_organization_members), 0::bigint, 'partner has no membership access before MFA');

select set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000001","aal":"aal2"}', true);
select results_eq('select slug from public.pathway_organizations', $$values ('audit-partner-a'::text)$$, 'reviewer only sees their own organization after MFA');
select results_eq('select role from public.pathway_organization_members', $$values ('health_reviewer'::text)$$, 'reviewer only sees their own membership after MFA');

select set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000002","aal":"aal2"}', true);
select results_eq('select slug from public.pathway_organizations', $$values ('audit-partner-b'::text)$$, 'coordinator only sees their own organization after MFA');
reset role;

select * from finish();
rollback;
