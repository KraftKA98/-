-- ГИММИ 158 (AUDIT-071): число предложений в ленте считается одним запросом и по тем же правилам,
-- что hochu_guidance_v32('activity'): без продавцов под ограничением и без скрытых желаний.
-- Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/catalog_counts_v158_test.sql
\set QUIET on
begin;
create temp table ids_v158 (k text primary key, id uuid);
grant all on ids_v158 to anon;
do $$
declare b uuid; s1 uuid; s2 uuid; s3 uuid; r uuid; h uuid;
begin
  insert into auth.users (email) values ('b-c158@test.local') returning id into b;
  insert into auth.users (email) values ('s1-c158@test.local') returning id into s1;
  insert into auth.users (email) values ('s2-c158@test.local') returning id into s2;
  insert into auth.users (email) values ('s3-c158@test.local') returning id into s3;
  insert into public.profiles (id, display_name, city) values (b, 'Покупатель', 'Москва'), (s1, 'П1', 'Москва'), (s2, 'П2', 'Москва'), (s3, 'П3', 'Москва')
    on conflict (id) do nothing;
  set local session_replication_role = replica;  -- подготовка без антиспама и уведомлений
  insert into public.requests (buyer_id, title, description, category, city, budget)
    values (b, 'Велосипед городской', 'Нужен городской велосипед', 'Спорт', 'Москва', 15000) returning id into r;
  insert into public.requests (buyer_id, title, description, category, city, budget, is_hidden)
    values (b, 'Скрытое желание', 'Скрыто модератором', 'Спорт', 'Москва', 15000, true) returning id into h;
  insert into public.offers (request_id, seller_id, price, description) values (r, s1, 14000, 'Есть'), (r, s2, 13500, 'Есть'), (r, s3, 12000, 'Есть'), (h, s1, 1, 'Есть');
  insert into public.hochu_suspensions (user_id, reason) values (s3, 'тест');
  set local session_replication_role = origin;
  insert into ids_v158 values ('r', r), ('h', h);
end $$;
set local role anon;
do $$
declare r uuid := (select id from ids_v158 where k = 'r'); h uuid := (select id from ids_v158 where k = 'h'); n int; c jsonb; a jsonb;
begin
  select x.n into n from public.gimmi_offer_counts_v158(array[r, h]) x where x.id = r;
  if n <> 2 then raise exception 'FAIL предложений должно быть 2 (продавец под ограничением не считается), а не %', n; end if;
  if exists (select 1 from public.gimmi_offer_counts_v158(array[h])) then raise exception 'FAIL скрытое желание посчитано'; end if;
  a := public.hochu_guidance_v32('activity', jsonb_build_object('ids', jsonb_build_array(r)));
  if (a->0->>'offer_count')::int <> n then raise exception 'FAIL расхождение с hochu_guidance_v32: % и %', a, n; end if;
  c := public.gimi_catalog_v138(jsonb_build_object('counts', true, 'categories', jsonb_build_array('Спорт'), 'terms', jsonb_build_array('велосипед')), 0);
  if not exists (select 1 from jsonb_array_elements(c->'activity') x where x->>'request_id' = r::text and (x->>'offer_count')::int = 2) then
    raise exception 'FAIL лента со счётчиками не вернула число предложений: %', c->'activity';
  end if;
  c := public.gimi_catalog_v138(jsonb_build_object('counts', true, 'comp', 1, 'terms', jsonb_build_array('велосипед')), 0);
  if not exists (select 1 from jsonb_array_elements(c->'items') x where x->>'id' = r::text) then raise exception 'FAIL фильтр «немного предложений» потерял желание'; end if;
  c := public.gimi_catalog_v138(jsonb_build_object('counts', true, 'smart', jsonb_build_object('zero', true), 'terms', jsonb_build_array('велосипед')), 0);
  if exists (select 1 from jsonb_array_elements(c->'items') x where x->>'id' = r::text) then raise exception 'FAIL «без предложений» показал желание с предложениями'; end if;
  raise notice 'ok  счётчики ленты: один запрос, правила как у activity, фильтры конкуренции';
end $$;
rollback;
