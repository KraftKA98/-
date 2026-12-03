-- Заглушки окружения Supabase для локальной проверки миграции «Кто со мной?» на чистом PostgreSQL.
-- Только для тестовой базы. В боевой базе эти объекты уже существуют — файл туда не применяется.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text, phone text, city text
);
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  title text not null, body text not null default '',
  offer_id uuid, request_id uuid, is_read boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.notifications enable row level security;

create or replace function public.hochu_account_active_v10() returns boolean
language sql stable security definer set search_path = '' as $$ select auth.uid() is not null $$;
grant execute on function public.hochu_account_active_v10() to anon, authenticated;
grant usage on schema public to anon, authenticated;
