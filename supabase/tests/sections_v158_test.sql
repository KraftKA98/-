-- ГИММИ 158 (AUDIT-106): подписка на раздел получает желания его подкатегорий; подписка на подкатегорию — только её.
-- Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/sections_v158_test.sql
\set QUIET on
begin;
do $$
declare b uuid; s1 uuid; s2 uuid; r1 uuid; r2 uuid; n int;
begin
  insert into auth.users (email) values ('b-sec158@test.local') returning id into b;
  insert into auth.users (email) values ('s1-sec158@test.local') returning id into s1;
  insert into auth.users (email) values ('s2-sec158@test.local') returning id into s2;
  insert into public.profiles (id, display_name, city) values (b, 'Покупатель', 'Москва'), (s1, 'Раздел', 'Москва'), (s2, 'Подкатегория', 'Москва') on conflict (id) do nothing;
  insert into public.seller_subscriptions (seller_id, category, city) values (s1, 'Электроника', ''), (s2, 'Аудио и видео', '');
  set local session_replication_role = replica;
  insert into public.requests (buyer_id, title, description, category, city, budget, status, expires_at)
    values (b, 'Куплю смартфон', 'Новый', 'Телефоны и аксессуары', 'Москва', 30000, 'open', now() + interval '30 days') returning id into r1;
  insert into public.requests (buyer_id, title, description, category, city, budget, status, expires_at)
    values (b, 'Куплю колонку', 'Любую', 'Аудио и видео', 'Москва', 5000, 'open', now() + interval '30 days') returning id into r2;
  set local session_replication_role = origin;

  if public.gimmi_category_keys_v158('Телефоны и аксессуары') <> array['Телефоны и аксессуары', 'Электроника'] then raise exception 'FAIL ключи подкатегории'; end if;
  if public.gimmi_category_keys_v158('Электроника') <> array['Электроника'] then raise exception 'FAIL ключи раздела'; end if;
  select count(*) into n from gimmi_v156_private.matching_sellers(r1) x;
  if n <> 1 then raise exception 'FAIL на смартфон подходит % продавцов (нужен 1 — подписка на раздел)', n; end if;
  select count(*) into n from gimmi_v156_private.matching_sellers(r2) x;
  if n <> 2 then raise exception 'FAIL на колонку подходит % продавцов (нужно 2 — раздел и подкатегория)', n; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', s1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.hochu_matching_requests_v9() x where x.id in (r1, r2);
  if n <> 2 then raise exception 'FAIL подборка продавца раздела: %', n; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', s2, 'role', 'authenticated')::text, true);
  select count(*) into n from public.hochu_matching_requests_v9() x where x.id in (r1, r2);
  if n <> 1 then raise exception 'FAIL подборка продавца подкатегории: %', n; end if;
  -- Аудит 116, п. 726: город, бюджет и выключенная подписка — по тем же правилам, что раньше; у города не важны регистр и пробелы.
  reset role;
  delete from public.seller_subscriptions where seller_id = s1;
  insert into public.seller_subscriptions (seller_id, category, city, min_budget, max_budget, enabled) values
    (s1, 'Электроника', ' МОСКВА ', 20000, 30000, true), (s1, 'Аудио и видео', 'Пермь', null, null, true), (s1, 'Аудио и видео', '', null, null, false);
  perform set_config('request.jwt.claims', json_build_object('sub', s1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if (select array_agg(x.id) from public.hochu_matching_requests_v9() x where x.id in (r1, r2)) is distinct from array[r1] then raise exception 'FAIL город и бюджет подписки'; end if;
  reset role;
  -- Раздел вычисляется один раз на подписку: функция разделов не вызывается на каждое желание.
  if (select prosrc from pg_proc where oid = 'public.hochu_matching_requests_v9()'::regprocedure) ~ 'gimmi_category_keys' then raise exception 'FAIL разделы снова считаются на каждое желание'; end if;
  raise notice 'ok  подписка на раздел: желания подкатегорий; на подкатегорию — только её';
end $$;
rollback;
