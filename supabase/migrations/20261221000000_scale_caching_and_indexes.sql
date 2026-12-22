-- Scale hardening: shared response cache for public Edge Function reads,
-- plus indexes for the hottest client queries.
--
-- WHY:
--   Public read endpoints (reviewed warnings, response points, nearby
--   facilities) are called on every app open/area change. Caching them in a
--   service-role-only table removes repeated DB/upstream work, and the
--   single-flight helper in the Edge functions prevents cache-expiry stampedes.

create table if not exists public.edge_response_cache (
  cache_key text primary key,
  payload jsonb not null,
  status_code integer not null default 200,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_edge_response_cache_expires
  on public.edge_response_cache (expires_at);

alter table public.edge_response_cache enable row level security;

drop policy if exists "service role full access edge_response_cache" on public.edge_response_cache;
create policy "service role full access edge_response_cache"
  on public.edge_response_cache
  for all
  to service_role
  using (true)
  with check (true);

revoke all on table public.edge_response_cache from anon, authenticated;
grant select, insert, update, delete on public.edge_response_cache to service_role;

comment on table public.edge_response_cache is
  'Service-role-only response cache for public Edge Function reads. Rows expire via '
  'expires_at; cleanup_expired_edge_response_cache() removes old rows.';

create or replace function public.cleanup_expired_edge_response_cache()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_deleted integer := 0;
begin
  delete from public.edge_response_cache
  where expires_at < now() - interval '1 day';

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.cleanup_expired_edge_response_cache() from public, anon, authenticated;
grant execute on function public.cleanup_expired_edge_response_cache() to service_role;

-- ============================================================================
-- Query-pattern indexes for the busiest client reads.
-- ============================================================================

-- useHealthFeed: published posts ordered by published_at desc (RLS also filters
-- status = 'published' and expiry). A partial index keeps the hot feed small.
create index if not exists idx_health_posts_published_active
  on public.health_posts (published_at desc)
  where status = 'published';

-- useRiskMap / Brain riskForecastLoader: active rows ordered by generated_at desc.
create index if not exists idx_risk_forecast_valid_generated
  on public.risk_forecast (valid_until, generated_at desc);

create index if not exists idx_risk_forecast_disease_generated
  on public.risk_forecast (disease, generated_at desc);

-- verifiedReportsLoader: verified + active rows for one state ordered by occurred_at.
create index if not exists idx_verified_reports_state_verified_occurred
  on public.verified_reports (state, verification_status, occurred_at desc);

-- ============================================================================
-- Scheduled cleanup so cache/rate-limit tables stay small.
-- ============================================================================
do $$
begin
  perform cron.unschedule('cleanup-edge-response-cache');
exception when others then
  null;
end;
$$;

select cron.schedule(
  'cleanup-edge-response-cache',
  '23 * * * *',
  $$select public.cleanup_expired_edge_response_cache();$$
);

do $$
begin
  perform cron.unschedule('cleanup-api-rate-limits');
exception when others then
  null;
end;
$$;

select cron.schedule(
  'cleanup-api-rate-limits',
  '41 */6 * * *',
  $$select public.cleanup_expired_api_rate_limits();$$
);
