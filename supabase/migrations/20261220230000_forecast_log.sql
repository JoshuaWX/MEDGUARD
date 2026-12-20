-- Append-only log of published risk projections for prospective evaluation.
--
-- WHY:
--   public.risk_forecast is upserted in place (one row per state+disease+period+
--   model_version), so re-running a pipeline overwrites the earlier forecast.
--   To judge whether forecasts are actually skilful we must preserve every
--   forecast BEFORE its outcome is known, then compare with observed NCDC data
--   (ml/prospective_scorecard.py). Service-role only: this is an internal
--   evaluation log, not a client-facing table.

create table if not exists public.forecast_log (
  id uuid primary key default gen_random_uuid(),
  logged_at timestamptz not null default now(),

  state text not null,
  disease text not null,
  model_version text not null,
  forecast_period_start date not null,
  forecast_horizon_days int not null default 28,

  projected_risk_level text not null
    check (projected_risk_level in ('low', 'moderate', 'elevated', 'high')),
  risk_score numeric,
  probability numeric,          -- unscaled model probability/score when available (e.g. Lassa P(elevated))
  confidence numeric,
  driver_factors text[] not null default '{}',
  summary text,

  generated_at timestamptz not null,
  valid_until timestamptz not null,
  data_cutoff date             -- latest observed data week the forecast was based on (when known)
);

create index if not exists idx_forecast_log_disease_period
  on public.forecast_log (disease, forecast_period_start, logged_at desc);

create index if not exists idx_forecast_log_disease_cutoff
  on public.forecast_log (disease, data_cutoff, logged_at desc);

alter table public.forecast_log enable row level security;

drop policy if exists "service role full access forecast_log" on public.forecast_log;
create policy "service role full access forecast_log"
  on public.forecast_log
  for all
  to service_role
  using (true)
  with check (true);

revoke all on table public.forecast_log from anon, authenticated;
grant select, insert, update, delete on table public.forecast_log to service_role;

comment on table public.forecast_log is
  'Append-only log of published risk_forecast rows for prospective forecast-vs-actual '
  'evaluation. Written service-role only by the ml/ pipeline; not client-facing.';
