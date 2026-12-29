-- ГИММИ 152: SQL-тесты нового каталога (gimmi_catalog_v152: cards — шанс и предложения, map — агрегаты спроса).
-- Запуск на стенде: PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres psql -X -q -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/catalog_v152_test.sql
-- Всё в одной транзакции и откатывается. Каждая проверка печатает «ok: …»; любая ошибка останавливает файл.
\set QUIET on
begin;
set client_min_messages = notice;

create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8152-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.mk_user(n integer) returns uuid language plpgsql as $$ begin
  insert into auth.users (id, email, email_confirmed_at, created_at) values (pg_temp.u(n), 't152-' || n || '@example.invalid', now(), now() - interval '100 days');
  insert into public.profiles (id, display_name, city) values (pg_temp.u(n), 'Тест ' || n, 'Тестоград') on conflict (id) do nothing;
  return pg_temp.u(n); end $$;
create function pg_temp.mk_wish(n integer, buyer uuid, city text, cat text, budget numeric, age interval, descr text default '',
                                photos text[] default '{}', status text default 'open', hidden boolean default false) returns uuid
language plpgsql as $$ begin
  insert into public.requests (id, buyer_id, title, description, category, city, budget, created_at, expires_at, image_paths, status, is_hidden)
  values (pg_temp.u(n), buyer, 'Желание ' || n, descr, cat, city, budget, now() - age, now() + interval '20 days', photos, status, hidden);
  return pg_temp.u(n); end $$;
create function pg_temp.mk_offer(r uuid, seller uuid) returns uuid language plpgsql as $$ declare o uuid; begin
  insert into public.offers (request_id, seller_id, price, description) values (r, seller, 900, 'Есть в наличии') returning id into o; return o; end $$;
create function pg_temp.as_anon() returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true); end $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
create function pg_temp.has(j jsonb, txt text) returns boolean language sql immutable as $$
  select exists (select 1 from jsonb_array_elements(j->'factors') f where f->>'t' like txt || '%') $$;

set session_replication_role = replica;
do $$ declare o uuid; s integer; begin
  perform pg_temp.mk_user(1); perform pg_temp.mk_user(2); perform pg_temp.mk_user(3);
  for s in 10..16 loop perform pg_temp.mk_user(s); end loop;
  -- 101: свежее, бюджет, фото, подробное описание, без предложений, покупатель 1 уже завершал сделку.
  perform pg_temp.mk_wish(101, pg_temp.u(1), 'Тестоград', 'Электроника', 40000, interval '2 hours',
    repeat('Нужен телефон в хорошем состоянии, без сколов и трещин. ', 2), array['a/1.jpg']);
  -- 102: старое, пустое описание, 7 предложений (много конкурентов).
  perform pg_temp.mk_wish(102, pg_temp.u(2), 'Тестоград', 'Мебель', 100, interval '40 days');
  for s in 10..16 loop perform pg_temp.mk_offer(pg_temp.u(102), pg_temp.u(s)); end loop;
  -- 103: срочное («Срок покупки: Сегодня»), 1 предложение, другой город.
  perform pg_temp.mk_wish(103, pg_temp.u(3), 'Другойск', 'Электроника', 5000, interval '3 days', E'Срок покупки: Сегодня\nДата выбора срока: 2000-12-14');
  perform pg_temp.mk_offer(pg_temp.u(103), pg_temp.u(10));
  -- 104: скрыто модератором; 105: закрыто — их не видно.
  perform pg_temp.mk_wish(104, pg_temp.u(2), 'Тестоград', 'Электроника', 1000, interval '1 day', '', '{}', 'open', true);
  perform pg_temp.mk_wish(105, pg_temp.u(2), 'Тестоград', 'Электроника', 1000, interval '1 day', '', '{}', 'closed');
  -- Завершённая сделка покупателя 1 (по другому желанию).
  perform pg_temp.mk_wish(106, pg_temp.u(1), 'Тестоград', 'Книги', 100, interval '60 days', '', '{}', 'closed');
  o := pg_temp.mk_offer(pg_temp.u(106), pg_temp.u(10));
  insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at)
  values (pg_temp.u(106), o, pg_temp.u(1), pg_temp.u(10), 'completed', now() - interval '50 days', now() - interval '49 days');
end $$;
set session_replication_role = origin;

/* ---------- cards ---------- */
select pg_temp.as_anon();
do $$ declare j jsonb; a jsonb; b jsonb; c jsonb; t text; begin
  j := public.gimmi_catalog_v152('cards', jsonb_build_object('ids', jsonb_build_array(pg_temp.u(101), pg_temp.u(102), pg_temp.u(103), pg_temp.u(104), pg_temp.u(105), 'не-uuid')));
  t := j::text;
  assert j ? pg_temp.u(101)::text and j ? pg_temp.u(102)::text and j ? pg_temp.u(103)::text, 'открытые желания есть: ' || t;
  assert not (j ? pg_temp.u(104)::text) and not (j ? pg_temp.u(105)::text), 'скрытое и закрытое не отдаются: ' || t;
  a := j->pg_temp.u(101)::text; b := j->pg_temp.u(102)::text; c := j->pg_temp.u(103)::text;
  assert (a->>'offers')::integer = 0 and (b->>'offers')::integer = 7 and (c->>'offers')::integer = 1, 'число предложений: ' || t;
  assert (a->>'chance')::integer between 5 and 95 and (b->>'chance')::integer between 5 and 95, 'шанс в пределах 5–95';
  assert (a->>'chance')::integer > (c->>'chance')::integer and (c->>'chance')::integer > (b->>'chance')::integer, 'порядок шансов 101 > 103 > 102: ' || t;
  assert (a->>'chance')::integer = least(95, 50 + (select sum((f->>'w')::integer) from jsonb_array_elements(a->'factors') f))::integer, 'шанс = 50 + сумма слагаемых';
  assert pg_temp.has(a, 'Пока нет предложений') and pg_temp.has(a, 'Есть фото') and pg_temp.has(a, 'Свежее') and pg_temp.has(a, 'Подробное описание')
     and pg_temp.has(a, 'Покупатель уже завершал'), 'объяснения для 101: ' || a::text;
  assert pg_temp.has(b, 'Много предложений: 7') and pg_temp.has(b, 'Опубликовано больше месяца') and pg_temp.has(b, 'Описание почти пустое'), 'объяснения для 102: ' || b::text;
  assert not pg_temp.has(c, 'Покупателю нужно срочно') and pg_temp.has(c, 'Мало конкурентов: предложений 1') and not pg_temp.has(c, 'Покупатель уже завершал'), 'объяснения для 103: ' || c::text;
  assert not exists (select 1 from jsonb_array_elements(a->'factors') f where (f->>'w')::integer = 0 or coalesce(f->>'t', '') = ''), 'нулевых и пустых слагаемых нет';
  assert t not like '%' || pg_temp.u(1)::text || '%' and t not like '%example.invalid%', 'нет id покупателей и почты';
  raise notice 'ok: cards — предложения, шанс с объяснением, скрытые и закрытые не видны, людей не видно';
end $$;

do $$ declare j jsonb; begin
  j := public.gimmi_catalog_v152('cards', '{}'::jsonb);
  assert j = '{}'::jsonb, 'без ids — пустой ответ';
  j := public.gimmi_catalog_v152('cards', '{"ids":"строка"}'::jsonb);
  assert j = '{}'::jsonb, 'ids не массив — пустой ответ';
  j := public.gimmi_catalog_v152('cards', null);
  assert j = '{}'::jsonb, 'null — пустой ответ';
  begin perform public.gimmi_catalog_v152('drop', '{}'); assert false, 'неизвестное действие прошло';
  exception when invalid_parameter_value then null; end;
  raise notice 'ok: cards — неверные входные данные не ломают функцию';
end $$;

/* ---------- map ---------- */
do $$ declare j jsonb; t text; begin
  j := public.gimmi_catalog_v152('map', '{"days":7}'); t := j::text;
  assert (j->>'days')::integer = 7 and (j->>'total')::integer = 2, 'за 7 дней видно 2 открытых желания (101, 103): ' || t;
  assert (j->>'no_offers')::integer = 1, 'без предложений — одно: ' || t;
  assert jsonb_array_length(j->'cities') = 2 and t like '%Тестоград%' and t like '%Другойск%', 'города: ' || t;
  assert (select (c->>'n')::integer from jsonb_array_elements(j->'cats') c where c->>'category' = 'Электроника') = 2, 'категория Электроника: 2: ' || t;
  j := public.gimmi_catalog_v152('map', '{"days":30,"city":"тестоград"}'); t := j::text;
  assert (j->>'total')::integer = 1 and (j->'cats'->0->>'category') = 'Электроника' and (j->'cats'->0->>'budget')::numeric = 40000, 'фильтр города без учёта регистра, 102 старше 30 дней: ' || t;
  j := public.gimmi_catalog_v152('map', '{"days":"abc"}');
  assert (j->>'days')::integer = 7, 'неверный период → 7 дней';
  j := public.gimmi_catalog_v152('map', '{"days":999}');
  assert (j->>'days')::integer = 30, 'период не больше 30 дней';
  j := public.gimmi_catalog_v152('map', '{"days":365}'); t := j::text;
  assert t not like '%' || pg_temp.u(1)::text || '%' and t not like '%' || pg_temp.u(101)::text || '%', 'в карте нет id людей и желаний';
  raise notice 'ok: map — только агрегаты, фильтры города и периода';
end $$;

/* ---------- права ---------- */
select pg_temp.as_user(2);
do $$ declare j jsonb; begin
  j := public.gimmi_catalog_v152('cards', jsonb_build_object('ids', jsonb_build_array(pg_temp.u(101))));
  assert j ? pg_temp.u(101)::text, 'вошедший пользователь тоже видит';
  raise notice 'ok: доступно гостю и вошедшему';
end $$;
reset role;
do $$ begin
  assert has_function_privilege('anon', 'public.gimmi_catalog_v152(text, jsonb)', 'execute'), 'anon может вызвать';
  assert (select p.prosecdef and p.provolatile = 's' and 'search_path=""' = any (p.proconfig) from pg_proc p where p.oid = 'public.gimmi_catalog_v152(text, jsonb)'::regprocedure), 'security definer, stable, пустой search_path';
  raise notice 'ok: права и свойства функции';
end $$;

/* ---------- откат ---------- */
\ir ../rollback/20270108100000_gimmi_catalog_v152_rollback.sql
do $$ begin
  assert to_regprocedure('public.gimmi_catalog_v152(text, jsonb)') is null, 'откат удалил функцию';
  assert (select count(*) from public.requests where id in (pg_temp.u(101), pg_temp.u(102), pg_temp.u(103))) = 3, 'откат не трогает желания';
  raise notice 'ok: откат удаляет только функцию';
end $$;

-- Пустой набор характеристик от старой вкладки не меняет результат каталога.
select pg_temp.as_anon();
do $$ declare f jsonb := '{"terms":[],"aliases":[],"categories":[],"city":"","min":"","max":"","sort":"new","smart":[],"band":null,"comp":null,"map":false,"counts":false,"auction":false,"soon":false,"hidden":[],"blocked":[]}'; a jsonb; b jsonb; begin
  a := public.gimi_catalog_v138(f,0);
  b := public.gimi_catalog_v138(f||'{"product":{"brands":[],"model":"","details":{},"exact":false,"modelKey":""}}',0);
  if a is distinct from b then raise exception 'FAIL пустой фильтр товара изменил ответ'; end if;
  raise notice 'ok пустой фильтр товара';
end $$;
reset role;
rollback;
