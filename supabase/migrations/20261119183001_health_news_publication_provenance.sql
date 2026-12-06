-- Legacy publication timestamps may have been substituted at ingestion time.
-- Retain existing data, but do not represent it as source-verified.
alter table public.health_posts alter column published_at drop not null;
alter table public.health_posts alter column published_at drop default;
alter table public.health_posts add column if not exists publication_date_verified boolean not null default false;

comment on column public.health_posts.publication_date_verified is
  'True only when published_at was parsed from a validated source publication date.';
