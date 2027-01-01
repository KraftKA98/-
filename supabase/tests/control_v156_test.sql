-- ГИММИ 156: SQL-тесты CONTROL (AUD-076, 077, 078, 079 и отчёты AUD-063/064/080) — права и логика.
-- Запуск на стенде: PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres psql -X -q -v ON_ERROR_STOP=1 -d gimi_ctl156 -f supabase/tests/control_v156_test.sql
-- Всё в одной транзакции и откатывается. Каждая проверка печатает «ok: …»; любая ошибка останавливает файл.
\set QUIET on
begin;
set client_min_messages = notice;

create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8157-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.mk_user(n integer, name text, age interval default interval '100 days', phone text default null) returns uuid language plpgsql as $$ begin
  insert into auth.users (id, email, phone, phone_confirmed_at, created_at)
  values (pg_temp.u(n), 'c156-' || n || '@example.invalid', phone, case when phone is not null then now() end, now() - age);
  insert into public.profiles (id, display_name, city) values (pg_temp.u(n), name, 'Екатеринбург') on conflict (id) do update set display_name = excluded.display_name;
  return pg_temp.u(n); end $$;
create function pg_temp.mk_wish(buyer uuid, age interval) returns uuid language plpgsql as $$ declare r uuid; begin
  insert into public.requests (buyer_id, title, category, city, budget, expires_at, created_at)
  values (buyer, 'Желание CONTROL', 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days', now() - age) returning id into r; return r; end $$;
create function pg_temp.mk_offer(r uuid, seller uuid, after interval) returns uuid language plpgsql as $$ declare o uuid; begin
  insert into public.offers (request_id, seller_id, price, description, created_at)
  select r, seller, 900, 'Предложение', q.created_at + after from public.requests q where q.id = r returning id into o; return o; end $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
create function pg_temp.as_anon() returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true); end $$;
create function pg_temp.as_admin() returns void language plpgsql as $$ begin
  perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;
create function pg_temp.fails(q text, code text) returns boolean language plpgsql as $$ begin
  execute q; return false;
exception when others then
  if sqlstate <> code then raise notice 'ожидался %, получен %: %', code, sqlstate, sqlerrm; return false; end if; return true; end $$;

/* ---------- Данные ---------- */
set session_replication_role = replica;
do $$ declare r uuid; o uuid; d uuid; begin
  perform pg_temp.mk_user(1, 'Владелец Площадки');
  perform pg_temp.mk_user(2, 'Модератор Тестовый');
  perform pg_temp.mk_user(3, 'Анна Покупатель', interval '100 days', '79991234567');
  perform pg_temp.mk_user(4, 'Борис Продавец');
  perform pg_temp.mk_user(5, 'Посторонний');
  insert into public.hochu_owners (user_id) values (pg_temp.u(1));
  insert into public.hochu_admins (user_id) values (pg_temp.u(2));
  -- Воронка этой недели: 3 желания старше 48 ч: первое — предложение через 2 ч, выбор, сделка, отзыв;
  -- второе — предложение через 30 ч; третье — без предложений. Анна — повторный покупатель (было желание раньше).
  perform pg_temp.mk_wish(pg_temp.u(3), interval '200 days');
  r := pg_temp.mk_wish(pg_temp.u(3), interval '50 hours'); o := pg_temp.mk_offer(r, pg_temp.u(4), interval '2 hours');
  insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at, offer_price)
  values (r, o, pg_temp.u(3), pg_temp.u(4), 'completed', now() - interval '40 hours', now() - interval '10 hours', 900) returning id into d;
  insert into public.seller_reviews (deal_id, buyer_id, seller_id, rating, comment) values (d, pg_temp.u(3), pg_temp.u(4), 5, 'ок');
  r := pg_temp.mk_wish(pg_temp.u(3), interval '50 hours'); perform pg_temp.mk_offer(r, pg_temp.u(4), interval '30 hours');
  perform pg_temp.mk_wish(pg_temp.u(4), interval '50 hours');
  -- ADM-003: желание ограниченного аккаунта в сводки не входит.
  perform pg_temp.mk_wish(pg_temp.u(5), interval '50 hours');
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (pg_temp.u(4), 'seller', pg_temp.u(3), 'spam');
  insert into public.hochu_suspensions (user_id, reason) values (pg_temp.u(5), 'Тестовая блокировка');
  -- Оценки ГИММИ: 9, 10 (сторонники), 7 (нейтрал), 3 (критик) и один отказ.
  insert into gimmi_v156_private.nps (user_id, deal_id, role, score, comment, answered_at) values
    (pg_temp.u(3), d, 'buyer', 9, 'Удобно', now()), (pg_temp.u(4), d, 'seller', 10, null, now()), (pg_temp.u(1), null, 'buyer', 7, null, now()),
    (pg_temp.u(2), null, 'seller', 3, 'Мало покупателей', now()), (pg_temp.u(5), null, 'buyer', null, null, null);
  -- Источники: Анна пришла из yandex/cpc; визиты.
  insert into gimmi_v156_private.user_sources (user_id, source, medium, campaign) values (pg_temp.u(3), 'yandex', 'cpc', 'zima');
  insert into gimmi_v156_private.visits (day, source, medium, campaign, n) values (current_date, 'yandex', 'cpc', 'zima', 40), (current_date, 'direct', '', '', 10);
  -- Совпадение фото.
  insert into gimmi_v156_private.photo_flags (bucket, path, owner_id, match_path, match_owner, distance)
  values ('hochu-offer-images', pg_temp.u(4) || '/x/1.jpg', pg_temp.u(4), pg_temp.u(5) || '/y/2.jpg', pg_temp.u(5), 2);
end $$;
set session_replication_role = origin;

/* =================== Права =================== */
select pg_temp.as_anon() \g /dev/null
do $$ begin
  assert pg_temp.fails($q$select public.gimmi_control('funnel')$q$, '42501'), 'гость: воронка';
  assert pg_temp.fails($q$select public.gimmi_admin_users_v156('search', '{"q":"Анна"}')$q$, '42501'), 'гость: поиск';
  raise notice 'ok: гость получает отказ (CONTROL, поиск пользователей)';
end $$;
select pg_temp.as_user(4) \g /dev/null
do $$ declare a text; begin
  foreach a in array array['funnel', 'sources', 'nps', 'health', 'photos'] loop
    assert pg_temp.fails(format($q$select public.gimmi_control(%L)$q$, a), '42501'), 'пользователь: ' || a;
  end loop;
  assert pg_temp.fails($q$select public.gimmi_admin_users_v156('search', '{"q":"Анна"}')$q$, '42501'), 'пользователь: поиск';
  assert pg_temp.fails(format($q$select public.gimmi_admin_users_v156('card', jsonb_build_object('id', %L))$q$, pg_temp.u(3)), '42501'), 'пользователь: карточка';
  raise notice 'ok: обычный пользователь получает отказ во всех разделах CONTROL';
end $$;
select pg_temp.as_user(5) \g /dev/null
do $$ begin
  assert pg_temp.fails($q$select public.gimmi_control('funnel')$q$, '42501'), 'заблокированный';
  raise notice 'ok: заблокированный аккаунт не попадает в CONTROL';
end $$;

/* =================== AUD-079: переключатели =================== */
select pg_temp.as_user(2) \g /dev/null
do $$ declare j jsonb; begin
  j := public.gimmi_flags_admin_v156('list');
  assert not (j ->> 'can_manage')::boolean and jsonb_array_length(j -> 'flags') >= 7, 'модератор видит, но не меняет';
  assert jsonb_typeof(j -> 'legacy') = 'array' and j -> 'legacy' @> '[{"key":"ops_tasks"}]', 'прежние переключатели — для просмотра: ' || (j -> 'legacy');
  assert pg_temp.fails($q$select public.gimmi_flags_admin_v156('set', '{"key":"nps_after_deal","enabled":false}')$q$, '42501'), 'модератор не меняет';
  raise notice 'ok: AUD-079 модератор видит переключатели и прежние настройки, но не меняет';
end $$;
select pg_temp.as_user(1) \g /dev/null
do $$ declare j jsonb; begin
  j := public.gimmi_flags_admin_v156('set', '{"key":"nps_after_deal","enabled":false,"note":"проверка"}');
  assert (j ->> 'changed')::boolean, 'изменено';
  assert not ('nps_after_deal' = any (public.gimmi_flags_v156())), 'клиент больше не видит ключ';
  j := public.gimmi_flags_admin_v156('list');
  assert j -> 'log' -> 0 ->> 'key' = 'nps_after_deal' and (j -> 'log' -> 0 ->> 'actor')::uuid = pg_temp.u(1) and j -> 'log' -> 0 ->> 'note' = 'проверка', 'журнал: кто и когда';
  assert (select (f ->> 'updated_by')::uuid from jsonb_array_elements(j -> 'flags') f where f ->> 'key' = 'nps_after_deal') = pg_temp.u(1), 'кто изменил';
  assert pg_temp.fails($q$select public.gimmi_flags_admin_v156('set', '{"key":"nope","enabled":true}')$q$, 'P0002'), 'нет такого';
  perform public.gimmi_flags_admin_v156('set', '{"key":"nps_after_deal","enabled":true}');
  raise notice 'ok: AUD-079 владелец меняет переключатель, изменение в журнале';
end $$;

/* =================== AUD-076: воронка =================== */
select pg_temp.as_user(2) \g /dev/null
do $$ declare j jsonb; t jsonb; begin
  j := public.gimmi_control('funnel', '{"weeks":8}');
  t := j -> 'total';
  assert (t ->> 'wishes')::int = 3, 'желаний за 8 недель (без давнего): ' || t;
  assert (t ->> 'offer24')::int = 1 and (t ->> 'offer48')::int = 2 and (t ->> 'mature48')::int = 3, 'заполнение 24/48: ' || t;
  assert (t ->> 'median_mins')::int = 120, 'медиана до первого предложения (2 ч и 30 ч → 2 ч, нижняя медиана): ' || t;
  assert (t ->> 'chosen')::int = 1 and (t ->> 'completed')::int = 1 and (t ->> 'reviewed')::int = 1, 'выбор, сделка, отзыв: ' || t;
  assert (t ->> 'buyers')::int = 2 and (t ->> 'repeat_buyers')::int = 1, 'повторные покупатели: ' || t;
  assert (t ->> 'visits')::int >= 50, 'визиты: ' || t;
  assert jsonb_array_length(j -> 'cohorts') = 8, 'недельные когорты';
  assert j::text !~ (pg_temp.u(3))::text and j::text !~ 'Анна', 'без личных данных';
  raise notice 'ok: AUD-076 воронка: 24/48 ч, медиана, выбор → сделка → отзыв, повторные покупатели, когорты, без личных данных';
end $$;

/* =================== AUD-080: источники =================== */
do $$ declare j jsonb; begin
  j := public.gimmi_control('sources', '{"days":30}');
  assert j -> 'rows' @> '[{"source":"yandex","medium":"cpc","visits":40}]', 'визиты по источнику: ' || j;
  -- Анна зарегистрирована 100 дней назад — в период 30 дней не попадает.
  assert not (j -> 'rows' @> '[{"source":"yandex","users":1}]'), 'период учитывается';
  j := public.gimmi_control('sources', '{"days":365}');
  assert j -> 'rows' @> '[{"source":"yandex","medium":"cpc","users":1,"wishes":3,"deals":1}]', 'источник → пользователи → желания → сделки: ' || j;
  assert j::text !~ (pg_temp.u(3))::text, 'без идентификаторов';
  raise notice 'ok: AUD-080 таблица источник → пользователи → желания → сделки';
end $$;

/* =================== AUD-063: оценка ГИММИ =================== */
do $$ declare j jsonb; begin
  j := public.gimmi_control('nps', '{"days":90}');
  assert (j ->> 'total')::int = 4 and (j ->> 'dismissed')::int = 1, 'ответов 4, отказ 1: ' || j;
  assert (j ->> 'nps')::int = 25, 'NPS = (2 − 1) / 4 = 25: ' || j;
  assert (j -> 'scores' ->> 9)::int = 1 and (j -> 'scores' ->> 3)::int = 1, 'распределение 0–10';
  assert jsonb_array_length(j -> 'comments') = 2 and j::text !~ (pg_temp.u(3))::text, 'тексты без авторов';
  raise notice 'ok: AUD-063 NPS, распределение и тексты «что улучшить» без авторов';
end $$;

/* =================== AUD-064: совпадения фото =================== */
do $$ declare j jsonb; v bigint; begin
  j := public.gimmi_control('photos', '{"status":"new"}');
  assert (j -> 'counts' ->> 'new')::int = 1 and jsonb_array_length(j -> 'items') = 1, 'новая пометка: ' || j;
  v := (j -> 'items' -> 0 ->> 'id')::bigint;
  perform public.gimmi_control('photo_review', jsonb_build_object('id', v, 'status', 'confirmed'));
  assert (public.gimmi_control('photos', '{"status":"confirmed"}') -> 'counts' ->> 'confirmed')::int = 1, 'решение сохранено';
  assert pg_temp.fails(format($q$select public.gimmi_control('photo_review', jsonb_build_object('id', %s, 'status', 'drop'))$q$, v), '22023'), 'только ok/confirmed';
  raise notice 'ok: AUD-064 пометки совпадений в CONTROL, решение модератора записано';
end $$;

/* =================== AUD-078: здоровье =================== */
select pg_temp.as_admin() \g /dev/null
-- Как в Supabase: журнал запусков pg_cron и колонки module/fn диагностики (добавит другая миграция 156) — на время теста.
create table if not exists cron.job_run_details (jobid bigint, runid bigint, job_pid int, database text, username text, command text, status text, return_message text, start_time timestamptz, end_time timestamptz);
insert into cron.job (jobid, schedule, command, jobname, active) values (9156, '* * * * *', 'select 1', 'gimmi-test-v156', true);
insert into cron.job_run_details (jobid, status, return_message, start_time, end_time) values
  (9156, 'succeeded', '1 row', now() - interval '2 minutes', now() - interval '2 minutes'), (9156, 'failed', 'ERROR: тестовый сбой', now() - interval '1 minute', now() - interval '1 minute');
alter table gimi_launch_private.diagnostics add column if not exists module text, add column if not exists fn text;
insert into gimi_launch_private.diagnostics (minute_at, code, phase, agent, version, hits, module, fn) values (date_trunc('minute', now()), 'js_error', 'home', 'other', '156.0.0', 3, 'market-v156', 'decorate');
insert into gimmi_market.samples values (date_trunc('hour', now()), 'desktop', 'catalog', 4, 1, 1200);
select pg_temp.as_user(2) \g /dev/null
do $$ declare j jsonb; begin
  j := public.gimmi_control('health');
  assert (j ->> 'db_bytes')::bigint > 0 and (j ->> 'db_limit')::bigint = 524288000 and (j ->> 'storage_limit')::bigint = 1073741824, 'размеры и лимиты';
  assert jsonb_array_length(j -> 'tables') = 10, '10 крупнейших таблиц';
  assert j -> 'cron' @> '[{"name":"gimmi-test-v156","last_status":"failed","fails_24h":1,"runs_24h":2}]', 'задания pg_cron: ' || (j -> 'cron');
  assert (select e ->> 'last_error' from jsonb_array_elements(j -> 'cron') e where e ->> 'name' = 'gimmi-test-v156') ~ 'тестовый сбой', 'текст сбоя';
  assert j -> 'client_errors' @> '[{"code":"js_error","module":"market-v156","fn":"decorate","hits":3}]', 'ошибки клиента с module/fn: ' || (j -> 'client_errors');
  assert j -> 'perf' @> '[{"task":"catalog","device":"desktop","n":4,"failed":1,"ms":400}]', 'время ответа: ' || (j -> 'perf');
  raise notice 'ok: AUD-078 размер базы, крупные таблицы, pg_cron (успех/сбой), ошибки клиента (module/fn), скорость, лимиты';
end $$;

/* =================== AUD-077: поиск и карточка =================== */
do $$ declare j jsonb; begin
  j := public.gimmi_admin_users_v156('search', '{"q":"анна"}');
  assert jsonb_array_length(j -> 'items') = 1 and (j -> 'items' -> 0 ->> 'id')::uuid = pg_temp.u(3), 'по имени: ' || j;
  assert j -> 'items' -> 0 ->> 'phone' = '+7 ••• •••-45-67' and j::text !~ '79991234567', 'телефон маскирован: ' || j;
  j := public.gimmi_admin_users_v156('search', '{"q":"+7 999 123-45-67"}');
  assert jsonb_array_length(j -> 'items') = 1, 'по телефону';
  j := public.gimmi_admin_users_v156('search', jsonb_build_object('q', pg_temp.u(4)));
  assert jsonb_array_length(j -> 'items') = 1 and j -> 'items' -> 0 ->> 'display_name' = 'Борис Продавец', 'по id';
  j := public.gimmi_admin_users_v156('search', '{"q":"%_"}');
  assert jsonb_array_length(j -> 'items') = 0, 'символы шаблона экранированы';
  j := public.gimmi_admin_users_v156('search', '{"q":"","limit":2}');
  assert jsonb_array_length(j -> 'items') = 2 and (j ->> 'has_more')::boolean, 'страницы: ' || j;
  j := public.gimmi_admin_users_v156('search', '{"q":"","limit":2,"offset":2}');
  assert jsonb_array_length(j -> 'items') >= 1, 'следующая страница';
  assert pg_temp.fails($q$select public.gimmi_admin_users_v156('search', '{"q":"а"}')$q$, '22023'), 'минимум 2 символа';
  raise notice 'ok: AUD-077 поиск на сервере по имени, телефону и id, с лимитом и страницами; телефон скрыт маской';
end $$;
do $$ declare j jsonb; begin
  j := public.gimmi_admin_users_v156('card', jsonb_build_object('id', pg_temp.u(3)));
  assert (j -> 'counts' ->> 'requests')::int = 3 and jsonb_array_length(j -> 'requests') = 3 and jsonb_array_length(j -> 'deals') = 1, 'желания и сделки: ' || (j -> 'counts');
  assert (j -> 'counts' ->> 'reports_against')::int = 1 and j -> 'reports' -> 0 ->> 'direction' = 'against', 'жалобы';
  assert j -> 'views' @> jsonb_build_array(jsonb_build_object('admin_id', pg_temp.u(2))), 'просмотр записан в журнал и виден в карточке';
  j := public.gimmi_admin_users_v156('card', jsonb_build_object('id', pg_temp.u(5)));
  assert j -> 'suspension' ->> 'reason' = 'Тестовая блокировка', 'блокировка видна';
  j := public.gimmi_admin_users_v156('views');
  assert jsonb_array_length(j) = 2 and (j -> 0 ->> 'admin_id')::uuid = pg_temp.u(2), 'журнал: кто, кого, когда';
  assert pg_temp.fails($q$select public.gimmi_admin_users_v156('card', '{"id":"00000000-0000-4000-8157-000000000999"}')$q$, 'P0002'), 'нет такого';
  raise notice 'ok: AUD-077 карточка: желания, предложения, сделки, жалобы, блокировки; каждый просмотр в журнале';
end $$;
select pg_temp.as_admin() \g /dev/null
do $$ begin
  assert (select count(*) from gimmi_v156_private.card_views where admin_id = pg_temp.u(2) and target_id = pg_temp.u(3)) = 1, 'журнал: одна запись на просмотр';
  assert exists (select 1 from public.hochu_admin_audit_v16 where action = 'photo_copy_review_v156' and admin_id = pg_temp.u(2)), 'решение по фото в журнале модерации';
  raise notice 'ok: журналы просмотра карточек и решений по фото заполнены';
end $$;

rollback;
\echo 'control_v156_test: все проверки пройдены'
