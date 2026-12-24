-- ГИММИ 164.3.80 (аудит, п. 194): фото профиля в закрытой корзине; кому выдаётся временная ссылка (право чтения storage.objects).
\set QUIET on
begin;
create temp table av (who text, path text) on commit drop;
grant select on av to anon, authenticated;
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
begin
  if (select public from storage.buckets where id = 'hochu-avatars') then raise exception 'FAIL корзина фото профиля открыта'; end if;
  insert into auth.users (id, email, email_confirmed_at, created_at) select u, 'av-' || u || '@example.test', now(), now() - interval '30 days' from unnest(array[a, b, c]) u;
  insert into av values ('a', a || '/' || gen_random_uuid() || '.jpg'), ('old', a || '/' || gen_random_uuid() || '.jpg'), ('b', b || '/' || gen_random_uuid() || '.jpg'), ('viewer', c::text);
  perform set_config('session_replication_role', 'replica', true);
  insert into storage.objects (id, bucket_id, name, owner) select gen_random_uuid(), 'hochu-avatars', path, split_part(path, '/', 1)::uuid from av where who <> 'viewer';
  insert into public.profiles (id, display_name, avatar_path) select split_part(path, '/', 1)::uuid, 'Человек ' || who, path from av where who in ('a', 'b')
    on conflict (id) do update set avatar_path = excluded.avatar_path;
  -- a разрешил показывать фото гостям, b — нет
  insert into gimmi_v157_private.publicity (user_id, photo_guests) values (a, true) on conflict (user_id) do update set photo_guests = true;
  perform set_config('session_replication_role', 'origin', true);
end $$;
create function pg_temp.sees() returns text language sql as $$
  select coalesce(string_agg(av.who, ',' order by av.who), '') from storage.objects o join av on av.path = o.name where o.bucket_id = 'hochu-avatars' $$;

set local role anon;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  if pg_temp.sees() <> 'a' then raise exception 'FAIL гость видит: % (ожидалось: a)', pg_temp.sees(); end if; end $$;
reset role;
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', json_build_object('sub', (select path from av where who = 'viewer'), 'role', 'authenticated')::text, true);
  if pg_temp.sees() <> 'a,b' then raise exception 'FAIL вошедший видит: % (ожидалось: a,b)', pg_temp.sees(); end if; end $$;
do $$ begin perform set_config('request.jwt.claims', json_build_object('sub', (select split_part(path, '/', 1) from av where who = 'a'), 'role', 'authenticated')::text, true);
  if pg_temp.sees() <> 'a,b,old' then raise exception 'FAIL владелец видит: % (ожидалось: a,b,old)', pg_temp.sees(); end if; end $$;
reset role;
do $$ begin
  if public.gimmi_avatar_readable('../../x') or public.gimmi_avatar_readable(null) then raise exception 'FAIL чужой адрес принят'; end if;
  raise notice 'ok avatars_private_v164';
end $$;
rollback;
