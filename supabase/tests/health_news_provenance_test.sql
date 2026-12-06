begin;
select plan(5);

insert into public.health_posts (id, title, body, source, published_at)
values ('f1111111-1111-4111-8111-111111111111', 'Synthetic source item', 'Synthetic body', 'Test source', null);

select is((select published_at from public.health_posts where id = 'f1111111-1111-4111-8111-111111111111'), null::timestamptz, 'unknown publisher date remains unknown');
select is((select publication_date_verified from public.health_posts where id = 'f1111111-1111-4111-8111-111111111111'), false, 'unverified date defaults to false');
select isnt((select created_at from public.health_posts where id = 'f1111111-1111-4111-8111-111111111111'), null::timestamptz, 'ingestion time remains available separately');
update public.health_posts set published_at = '2024-01-02T00:00:00Z', publication_date_verified = true where id = 'f1111111-1111-4111-8111-111111111111';
select is((select publication_date_verified from public.health_posts where id = 'f1111111-1111-4111-8111-111111111111'), true, 'verified source dates may be marked');
select is((select published_at from public.health_posts where id = 'f1111111-1111-4111-8111-111111111111'), '2024-01-02T00:00:00Z'::timestamptz, 'a verified source date is preserved');

select * from finish();
rollback;
