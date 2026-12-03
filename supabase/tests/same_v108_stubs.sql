-- Заглушка таблицы желаний для локальных тестов «Хочу такое же»: те же колонки, что на рабочей базе.
create table if not exists public.requests (
  id uuid primary key default gen_random_uuid(), buyer_id uuid not null references auth.users(id) on delete cascade,
  title text not null, description text not null default '', category text not null, city text not null, budget numeric not null,
  status text not null default 'open', created_at timestamptz not null default now(), is_hidden boolean not null default false,
  image_paths text[] not null default '{}', revision bigint not null default 0, valid_for_days integer not null default 30,
  expires_at timestamptz, last_confirmed_at timestamptz, expired_at timestamptz, quantity integer not null default 1
);
grant select on public.requests to anon, authenticated;
grant insert, update, delete on public.requests to authenticated;
