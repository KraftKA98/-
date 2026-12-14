-- Заглушки Supabase и таблиц сайта для проверки миграции v148 на чистом локальном Postgres (см. shops_v148_db.mjs). На рабочей базе НЕ запускать.
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
grant usage on schema public to anon, authenticated, service_role;
create schema auth; create schema cron;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub', '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_setting('request.jwt.claims', true)::jsonb->>'role' $$;
create table cron.job(jobname text, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.job values (n, s, c); select 1::bigint $$;
create function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.job where jobname = n; select true $$;
create table public.requests(id uuid primary key default gen_random_uuid(), buyer_id uuid not null, title text not null, category text not null, budget numeric not null default 0,
  status text default 'open', is_hidden boolean default false, created_at timestamptz default now(), expires_at timestamptz);
create table public.offers(id uuid primary key default gen_random_uuid(), request_id uuid references public.requests on delete cascade, seller_id uuid, price numeric);
create table public.admins(u uuid); create table public.owners(u uuid);
create function public.hochu_is_admin() returns boolean language sql stable as $$ select exists(select 1 from public.admins where u = auth.uid()) $$;
create function public.hochu_is_owner_v11() returns boolean language sql stable as $$ select exists(select 1 from public.owners where u = auth.uid()) $$;
