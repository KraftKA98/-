-- ГИММИ 156: SQL-тесты функций маркетплейса (AUD-056, 060, 063, 064, 066, 067, 079, 080) — права и логика.
-- Запуск на стенде: PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres psql -X -q -v ON_ERROR_STOP=1 -d gimi_ctl156 -f supabase/tests/market_v156_test.sql
-- Всё в одной транзакции и откатывается. Каждая проверка печатает «ok: …»; любая ошибка останавливает файл.
\set QUIET on
begin;
set client_min_messages = notice;

create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8156-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.mk_user(n integer, age interval default interval '100 days', phone boolean default false) returns uuid language plpgsql as $$ begin
  insert into auth.users (id, email, phone, phone_confirmed_at, created_at)
  values (pg_temp.u(n), 't156-' || n || '@example.invalid', case when phone then '7900156' || lpad(n::text, 4, '0') end, case when phone then now() end, now() - age);
  insert into public.profiles (id, display_name, city) values (pg_temp.u(n), 'Тест ' || n, 'Екатеринбург') on conflict (id) do nothing;
  return pg_temp.u(n); end $$;
create function pg_temp.mk_wish(buyer uuid, age interval default interval '1 hour', cat text default 'Электроника') returns uuid language plpgsql as $$ declare r uuid; begin
  insert into public.requests (buyer_id, title, category, city, budget, expires_at, created_at)
  values (buyer, 'Тестовое желание 156', cat, 'Екатеринбург', 1000, now() + interval '20 days', now() - age) returning id into r; return r; end $$;
create function pg_temp.mk_offer(r uuid, seller uuid, age interval default interval '0') returns uuid language plpgsql as $$ declare o uuid; begin
  insert into public.offers (request_id, seller_id, price, description, created_at) values (r, seller, 900, 'Хорошее состояние', now() - age) returning id into o; return o; end $$;
create function pg_temp.msg(o uuid, who uuid, age interval) returns void language sql as $$
  insert into public.messages (offer_id, sender_id, body, created_at) values (o, who, 'сообщение', now() - age) $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
create function pg_temp.as_anon() returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true); end $$;
create function pg_temp.as_admin() returns void language plpgsql as $$ begin
  perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;
-- Ожидаемый отказ: выполнить SQL и проверить код ошибки.
create function pg_temp.fails(q text, code text) returns boolean language plpgsql as $$ begin
  execute q; return false;
exception when others then
  if sqlstate <> code then raise notice 'ожидался %, получен %: %', code, sqlstate, sqlerrm; return false; end if; return true; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

/* ---------- Данные (триггеры площадки отключены на время вставки) ---------- */
set session_replication_role = replica;
do $$ declare o uuid; r uuid; i int; begin
  perform pg_temp.mk_user(1, interval '400 days', true);   -- продавец, быстро отвечает
  perform pg_temp.mk_user(2, interval '400 days');          -- покупатель с телефоном? нет; отвечает на сообщения
  perform pg_temp.mk_user(3, interval '400 days', true);    -- покупатель с телефоном и сделками
  perform pg_temp.mk_user(4);                               -- продавец без ответов
  perform pg_temp.mk_user(5);                               -- посторонний
  perform pg_temp.mk_user(6);                               -- второй продавец (конкурент)
  -- Продавец 1: 6 переписок с покупателем 2, ответ через 2 часа; покупатель 2 отвечает продавцу.
  for i in 1..6 loop
    r := pg_temp.mk_wish(pg_temp.u(2), interval '10 days'); o := pg_temp.mk_offer(r, pg_temp.u(1), interval '9 days');
    perform pg_temp.msg(o, pg_temp.u(2), interval '5 days');
    perform pg_temp.msg(o, pg_temp.u(1), interval '5 days' - interval '2 hours');
    perform pg_temp.msg(o, pg_temp.u(2), interval '4 days');
  end loop;
  -- Продавец 4: два ответа — меньше пяти, время не показывается.
  for i in 1..2 loop
    r := pg_temp.mk_wish(pg_temp.u(2), interval '10 days'); o := pg_temp.mk_offer(r, pg_temp.u(4), interval '9 days');
    perform pg_temp.msg(o, pg_temp.u(2), interval '5 days'); perform pg_temp.msg(o, pg_temp.u(4), interval '4 days');
  end loop;
  -- Покупатель 3: две завершённые сделки.
  for i in 1..2 loop
    r := pg_temp.mk_wish(pg_temp.u(3), interval '20 days'); o := pg_temp.mk_offer(r, pg_temp.u(1), interval '19 days');
    insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at)
    values (r, o, pg_temp.u(3), pg_temp.u(1), 'completed', now() - interval '10 days', now() - interval '2 days');
  end loop;
end $$;
set session_replication_role = origin;

/* =================== AUD-079: переключатели =================== */
select pg_temp.as_anon() \g /dev/null
do $$ begin
  assert 'seller_response_time' = any (public.gimmi_flags_v156()), 'гость получает список включённых ключей';
  assert pg_temp.fails($q$select public.gimmi_flags_admin_v156('list')$q$, '42501'), 'гостю экран переключателей недоступен';
  assert pg_temp.fails($q$select count(*) from gimmi_v156_private.flags$q$, '42501'), 'гостю таблица флагов закрыта';
  raise notice 'ok: AUD-079 гость: только список ключей, без экрана и таблиц';
end $$;
select pg_temp.as_user(5) \g /dev/null
do $$ begin
  assert pg_temp.fails($q$select public.gimmi_flags_admin_v156('list')$q$, '42501'), 'пользователю экран недоступен';
  assert pg_temp.fails($q$select public.gimmi_flags_admin_v156('set', '{"key":"nps_after_deal","enabled":false}')$q$, '42501'), 'пользователь не меняет флаги';
  raise notice 'ok: AUD-079 обычный пользователь не видит и не меняет переключатели';
end $$;

/* =================== AUD-056: время ответа =================== */
select pg_temp.as_anon() \g /dev/null
do $$ begin
  assert pg_temp.fails(format('select public.gimmi_response_time_v156(array[%L]::uuid[])', pg_temp.u(1)), '42501'), 'гостю недоступно';
  raise notice 'ok: AUD-056 гость получает отказ';
end $$;
select pg_temp.as_user(5) \g /dev/null
do $$ declare j jsonb; begin
  j := public.gimmi_response_time_v156(array[pg_temp.u(1), pg_temp.u(4), pg_temp.u(5)]);
  assert jsonb_array_length(j) = 1, 'показан только продавец с 5+ ответами: ' || j;
  assert (j -> 0 ->> 'seller_id')::uuid = pg_temp.u(1) and (j -> 0 ->> 'answers')::int = 6, 'шесть ответов продавца 1: ' || j;
  assert (j -> 0 ->> 'median_minutes')::int = 120, 'медиана 2 часа: ' || j;
  assert pg_temp.fails(format('select public.gimmi_response_time_v156(array(select gen_random_uuid() from generate_series(1, 51)))'), '22023'), 'не больше 50';
  raise notice 'ok: AUD-056 медиана 120 мин при 6 ответах; меньше 5 ответов — не показывается';
end $$;

/* =================== AUD-067: признаки покупателя =================== */
select pg_temp.as_user(1) \g /dev/null
do $$ declare r uuid; j jsonb; begin
  select id into r from public.requests where buyer_id = pg_temp.u(3) limit 1;
  j := public.gimmi_buyer_badges_v156(r);
  assert j -> 'badges' @> '[{"key":"phone"}]' and j -> 'badges' @> '[{"key":"deals","n":2}]', 'телефон и 2 сделки: ' || j;
  assert not (j -> 'badges' @> '[{"key":"responsive"}]'), 'без переписок — признака «отвечает» нет';
  select id into r from public.requests where buyer_id = pg_temp.u(2) limit 1;
  j := public.gimmi_buyer_badges_v156(r);
  assert j -> 'badges' = '[{"key":"responsive"}]'::jsonb, 'покупатель 2: только «отвечает на сообщения», отрицательных нет: ' || j;
  raise notice 'ok: AUD-067 только положительные признаки (телефон, сделки, отвечает)';
end $$;
select pg_temp.as_anon() \g /dev/null
do $$ begin
  assert pg_temp.fails(format('select public.gimmi_buyer_badges_v156(%L)', (select id from public.requests limit 1)), '42501'), 'гостю отказ';
  raise notice 'ok: AUD-067 гость получает отказ';
end $$;
-- Скрытое желание постороннему не раскрывается.
select pg_temp.as_admin() \g /dev/null
update public.requests set is_hidden = true where buyer_id = pg_temp.u(3);
select pg_temp.as_user(5) \g /dev/null
do $$ begin
  assert pg_temp.fails(format('select public.gimmi_buyer_badges_v156(%L)', (select id from public.requests where buyer_id = pg_temp.u(3) order by created_at limit 1)), 'P0002'), 'скрытое — не найдено';
  raise notice 'ok: AUD-067 скрытое желание постороннему не раскрывается';
end $$;

/* =================== AUD-060: нет предложений за сутки =================== */
select pg_temp.as_admin() \g /dev/null
set session_replication_role = replica;
create temp table t60 as select pg_temp.mk_wish(pg_temp.u(5), interval '30 hours', 'Спорт и отдых') r, pg_temp.mk_wish(pg_temp.u(5), interval '2 hours', 'Спорт и отдых') fresh,
  pg_temp.mk_wish(pg_temp.u(5), interval '30 hours', 'Спорт и отдых') answered;
grant select on t60 to authenticated, anon;
select pg_temp.mk_offer((select answered from t60), pg_temp.u(1)) \g /dev/null
insert into public.seller_subscriptions (seller_id, category, city) values (pg_temp.u(4), 'Спорт и отдых', ''), (pg_temp.u(6), 'Спорт и отдых', 'Екатеринбург'), (pg_temp.u(5), 'Спорт и отдых', '');
set session_replication_role = origin;
do $$ declare v text; n int; begin
  v := gimmi_v156_private.no_offer_tick();
  select count(*) into n from public.notifications where request_id = (select r from t60) and title = 'Пока нет предложений' and recipient_id = pg_temp.u(5);
  assert n = 1, 'одно уведомление автору по желанию без предложений: ' || n;
  assert not exists (select 1 from public.notifications where request_id in ((select fresh from t60), (select answered from t60)) and title = 'Пока нет предложений'), 'свежему и с предложением — нет';
  v := gimmi_v156_private.no_offer_tick();
  select count(*) into n from public.notifications where request_id = (select r from t60) and title = 'Пока нет предложений';
  assert n = 1, 'повторный проход не дублирует: ' || n;
  assert exists (select 1 from gimmi_ops_v151.tasks where name = 'gimmi-no-offer-nudge-v156' and not enabled), 'задача диспетчера зарегистрирована выключенной';
  raise notice 'ok: AUD-060 одно напоминание на желание, только после 24 часов и без предложений';
end $$;
select pg_temp.as_user(4) \g /dev/null
do $$ begin
  assert pg_temp.fails(format($q$select public.gimmi_no_offer_v156('call', jsonb_build_object('request_id', %L))$q$, (select r from t60)), 'P0002'), 'чужое желание';
  raise notice 'ok: AUD-060 «Позвать продавцов» — только автор';
end $$;
select pg_temp.as_user(5) \g /dev/null
do $$ declare j jsonb; n int; begin
  j := public.gimmi_no_offer_v156('state', jsonb_build_object('request_id', (select r from t60)));
  assert (j ->> 'nudged')::boolean and (j ->> 'can_call')::boolean, 'состояние: ' || j;
  assert pg_temp.fails(format($q$select public.gimmi_no_offer_v156('call', jsonb_build_object('request_id', %L))$q$, (select fresh from t60)), '55000'), 'свежему — рано';
  j := public.gimmi_no_offer_v156('call', jsonb_build_object('request_id', (select r from t60)));
  assert (j ->> 'sent')::int = 2, 'двум подписанным продавцам (без автора): ' || j;
  assert pg_temp.fails(format($q$select public.gimmi_no_offer_v156('call', jsonb_build_object('request_id', %L))$q$, (select r from t60)), '55000'), 'повторно звать нельзя';
  raise notice 'ok: AUD-060 «Позвать продавцов» один раз, подписанным на категорию/город';
end $$;
select pg_temp.as_admin() \g /dev/null
do $$ begin
  assert (select count(*) from public.notifications where request_id = (select r from t60) and title = 'Покупатель ждёт предложений') = 2, 'уведомлено двое';
  assert not exists (select 1 from public.notifications where request_id = (select r from t60) and title = 'Покупатель ждёт предложений' and recipient_id = pg_temp.u(5)), 'автору не отправлено';
  update gimmi_v156_private.flags set enabled = false where key = 'no_offer_nudge';
  assert gimmi_v156_private.no_offer_tick() = 'выключено', 'выключатель останавливает напоминания';
  update gimmi_v156_private.flags set enabled = true where key = 'no_offer_nudge';
  raise notice 'ok: AUD-060 автор не получает свой зов; переключатель работает';
end $$;

/* =================== AUD-066: причина выбора =================== */
select pg_temp.as_admin() \g /dev/null
set session_replication_role = replica;
create temp table t66 as select pg_temp.mk_wish(pg_temp.u(5), interval '3 days') r;
grant select on t66 to authenticated, anon;
insert into public.offers (id, request_id, seller_id, price, description) values
  ('00000000-0000-4000-8156-000000006601', (select r from t66), pg_temp.u(1), 800, 'дешевле'),
  ('00000000-0000-4000-8156-000000006602', (select r from t66), pg_temp.u(6), 950, 'другое');
insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, offer_price) values ((select r from t66), '00000000-0000-4000-8156-000000006601', pg_temp.u(5), pg_temp.u(1), 'selected', 800);
set session_replication_role = origin;
select pg_temp.as_user(6) \g /dev/null
do $$ begin
  assert pg_temp.fails(format($q$select public.gimmi_choice_reason_v156('set', jsonb_build_object('request_id', %L, 'reason', 'cheaper'))$q$, (select r from t66)), 'P0002'), 'продавец не задаёт причину';
  raise notice 'ok: AUD-066 причину указывает только покупатель';
end $$;
select pg_temp.as_user(5) \g /dev/null
do $$ declare j jsonb; begin
  j := public.gimmi_choice_reason_v156('get', jsonb_build_object('request_id', (select r from t66)));
  assert (j ->> 'can_set')::boolean and j ->> 'reason' is null and (j ->> 'others')::int = 1, 'можно указать: ' || j;
  assert pg_temp.fails(format($q$select public.gimmi_choice_reason_v156('set', jsonb_build_object('request_id', %L, 'reason', 'evil'))$q$, (select r from t66)), '22023'), 'только из списка';
  j := public.gimmi_choice_reason_v156('set', jsonb_build_object('request_id', (select r from t66), 'reason', 'cheaper'));
  assert j ->> 'reason' = 'cheaper';
  raise notice 'ok: AUD-066 покупатель одним выбором указывает причину';
end $$;
select pg_temp.as_user(6) \g /dev/null
do $$ declare j jsonb; begin
  j := public.gimmi_choice_reason_v156('seller', jsonb_build_object('request_ids', jsonb_build_array((select r from t66))));
  assert j = jsonb_build_array(jsonb_build_object('request_id', (select r from t66), 'reason', 'cheaper')), 'невыбранный видит только причину: ' || j;
  -- ГИММИ 160: цена — отдельным числом (\m800\M), иначе проверка срабатывала на «800» внутри случайного UUID желания
  assert j::text !~ '\m800\M' and j::text !~ (pg_temp.u(1))::text, 'данные конкурента не раскрыты';
  raise notice 'ok: AUD-066 невыбранный продавец видит обезличенный итог';
end $$;
select pg_temp.as_user(1) \g /dev/null
do $$ begin
  assert public.gimmi_choice_reason_v156('seller', jsonb_build_object('request_ids', jsonb_build_array((select r from t66)))) = '[]'::jsonb, 'выбранному — не показывается';
  raise notice 'ok: AUD-066 выбранному продавцу итог «не выбран» не показывается';
end $$;
select pg_temp.as_user(4) \g /dev/null
do $$ begin
  assert public.gimmi_choice_reason_v156('seller', jsonb_build_object('request_ids', jsonb_build_array((select r from t66)))) = '[]'::jsonb, 'постороннему — пусто';
  raise notice 'ok: AUD-066 постороннему продавцу ничего не раскрывается';
end $$;

/* =================== AUD-063: оценка ГИММИ =================== */
select pg_temp.as_user(5) \g /dev/null
do $$ begin
  assert not (public.gimmi_nps_v156('state') ->> 'ask')::boolean, 'без завершённой сделки не спрашиваем';
  raise notice 'ok: AUD-063 без завершённой сделки вопроса нет';
end $$;
select pg_temp.as_user(3) \g /dev/null
do $$ declare j jsonb; d uuid; begin
  j := public.gimmi_nps_v156('state'); d := (j ->> 'deal_id')::uuid;
  assert (j ->> 'ask')::boolean and j ->> 'role' = 'buyer', 'после сделки спрашиваем: ' || j;
  assert pg_temp.fails(format($q$select public.gimmi_nps_v156('answer', jsonb_build_object('deal_id', %L, 'score', 11))$q$, d), '22023'), '0–10';
  perform public.gimmi_nps_v156('answer', jsonb_build_object('deal_id', d, 'score', 9, 'comment', 'Удобный поиск'));
  assert not (public.gimmi_nps_v156('state') ->> 'ask')::boolean, 'после ответа не спрашиваем 30 дней';
  assert pg_temp.fails(format($q$select public.gimmi_nps_v156('answer', jsonb_build_object('deal_id', %L, 'score', 5))$q$, d), '55000'), 'второй ответ в 30 дней нельзя';
  raise notice 'ok: AUD-063 вопрос после сделки, ответ 0–10, не чаще раза в 30 дней';
end $$;
select pg_temp.as_user(1) \g /dev/null
do $$ declare d uuid; begin
  d := (public.gimmi_nps_v156('state') ->> 'deal_id')::uuid;
  perform public.gimmi_nps_v156('dismiss', jsonb_build_object('deal_id', d));
  assert not (public.gimmi_nps_v156('state') ->> 'ask')::boolean, '«Не сейчас» тоже закрывает на 30 дней';
  raise notice 'ok: AUD-063 «Не сейчас» закрывает вопрос на 30 дней';
end $$;
select pg_temp.as_user(5) \g /dev/null
do $$ begin
  assert pg_temp.fails(format($q$select public.gimmi_nps_v156('answer', jsonb_build_object('deal_id', %L, 'score', 3))$q$, (select id from public.deals where buyer_id = pg_temp.u(3) limit 1)), 'P0002'), 'чужая сделка';
  assert pg_temp.fails($q$select count(*) from gimmi_v156_private.nps$q$, '42501'), 'таблица ответов закрыта';
  raise notice 'ok: AUD-063 чужая сделка и таблица ответов недоступны';
end $$;
select pg_temp.as_anon() \g /dev/null
do $$ begin
  assert pg_temp.fails($q$select public.gimmi_nps_v156('state')$q$, '42501'), 'гостю';
  raise notice 'ok: AUD-063 гость получает отказ';
end $$;

/* =================== AUD-064: отпечатки фото =================== */
select pg_temp.as_admin() \g /dev/null
set session_replication_role = replica;
create temp table t64 as select pg_temp.mk_offer(pg_temp.mk_wish(pg_temp.u(5)), pg_temp.u(1)) a, pg_temp.mk_offer(pg_temp.mk_wish(pg_temp.u(5)), pg_temp.u(6)) b;
grant select on t64 to authenticated, anon;
insert into storage.objects (id, bucket_id, name, owner) values
  (gen_random_uuid(), 'hochu-offer-images', pg_temp.u(1) || '/' || (select a from t64) || '/p1.jpg', pg_temp.u(1)),
  (gen_random_uuid(), 'hochu-offer-images', pg_temp.u(6) || '/' || (select b from t64) || '/p2.jpg', pg_temp.u(6)),
  (gen_random_uuid(), 'hochu-offer-images', pg_temp.u(6) || '/' || (select b from t64) || '/p3.jpg', pg_temp.u(6));
set session_replication_role = origin;
select pg_temp.as_user(1) \g /dev/null
do $$ begin
  perform public.gimmi_photo_hash_v156(pg_temp.u(1) || '/' || (select a from t64) || '/p1.jpg', 'f0f0f0f00f0f0f0f');
  assert pg_temp.fails(format($q$select public.gimmi_photo_hash_v156(%L, 'f0f0f0f00f0f0f0f')$q$, pg_temp.u(6) || '/' || (select b from t64) || '/p2.jpg'), 'P0002'), 'чужое фото';
  assert pg_temp.fails(format($q$select public.gimmi_photo_hash_v156(%L, 'zz')$q$, pg_temp.u(1) || '/' || (select a from t64) || '/p1.jpg'), '22023'), 'формат';
  raise notice 'ok: AUD-064 продавец сохраняет отпечаток только своего фото';
end $$;
select pg_temp.as_user(6) \g /dev/null
do $$ declare j jsonb; begin
  -- Отличие в 3 битах от фото продавца 1 — совпадение; во втором фото — далеко.
  j := public.gimmi_photo_hash_v156(pg_temp.u(6) || '/' || (select b from t64) || '/p2.jpg', 'f0f0f0f00f0f0f08');
  assert j = '{"ok": true}'::jsonb, 'продавцу результат не сообщается: ' || j;
  perform public.gimmi_photo_hash_v156(pg_temp.u(6) || '/' || (select b from t64) || '/p3.jpg', '0f0f0f0ff0f0f0f0');
  raise notice 'ok: AUD-064 продавцу результат сравнения не сообщается (не блокировка)';
end $$;
select pg_temp.as_admin() \g /dev/null
do $$ begin
  assert (select count(*) from gimmi_v156_private.photo_flags) = 1, 'одна пометка';
  assert (select distance from gimmi_v156_private.photo_flags) = 3 and (select match_owner from gimmi_v156_private.photo_flags) = pg_temp.u(1), 'расстояние и чьё фото';
  raise notice 'ok: AUD-064 совпадение (Хэмминг ≤ 6) с фото другого продавца → пометка для модерации';
end $$;

/* =================== AUD-080: источники =================== */
select pg_temp.as_anon() \g /dev/null
do $$ begin
  perform public.gimmi_visit_v156('Yandex', 'CPC', 'Зима 2027', null);
  perform public.gimmi_visit_v156(null, null, null, 'www.VK.com');
  perform public.gimmi_visit_v156(null, null, null, 'javascript:alert(1)/path?x=1');
  assert pg_temp.fails($q$select count(*) from gimmi_v156_private.visits$q$, '42501'), 'таблица визитов закрыта';
  assert pg_temp.fails($q$select public.gimmi_utm_attach_v156('a')$q$, '42501'), 'гость не привязывает источник';
  raise notice 'ok: AUD-080 гость учитывает визит, но таблицы закрыты';
end $$;
select pg_temp.as_admin() \g /dev/null
do $$ begin
  assert exists (select 1 from gimmi_v156_private.visits where source = 'yandex' and medium = 'cpc' and lower(campaign) in ('зима_2027', 'Зима_2027') and n = 1), 'метки нормализованы';
  assert exists (select 1 from gimmi_v156_private.visits where source = 'vk.com' and medium = 'referral'), 'домен реферера без www';
  assert exists (select 1 from gimmi_v156_private.visits where source = 'direct'), 'мусор вместо домена → «direct»';
  assert not exists (select 1 from gimmi_v156_private.visits where source ~ '[/?:]'), 'без путей и параметров';
  raise notice 'ok: AUD-080 метки нормализованы, домен без пути и параметров';
end $$;
select pg_temp.mk_user(7, interval '1 hour') \g /dev/null
select pg_temp.as_user(7) \g /dev/null
do $$ begin
  -- Аудит 116, п. 729: прежний вызов (страница в кэше) — без ошибки, но источник без отметки о разрешении не хранится.
  assert public.gimmi_utm_attach_v156('yandex', 'cpc', 'zima', null, now() - interval '2 hours') ->> 'saved' = 'false', 'без редакции выбора источник не сохранён';
  assert public.gimmi_utm_attach_v156('yandex', 'cpc', 'zima', null, now() - interval '2 hours', '2026-12-26', now()) ->> 'saved' = 'false', 'редакция без отдельного выбора не подходит';
  assert public.gimmi_utm_attach_v156('yandex', 'cpc', 'zima', null, now() - interval '2 hours', '2026-12-27', now() - interval '181 days') ->> 'saved' = 'false', 'выбор старше 180 дней не действует';
  assert (public.gimmi_utm_attach_v156('yandex', 'cpc', 'zima', null, now() - interval '2 hours', '2026-12-27', now() - interval '3 hours') ->> 'saved')::boolean, 'новый пользователь привязан';
  assert not (public.gimmi_utm_attach_v156('vk', null, null, null, now() - interval '2 hours', '2026-12-27', now() - interval '3 hours') ->> 'saved')::boolean, 'только первое касание';
  raise notice 'ok: AUD-080 новый пользователь привязан к источнику один раз';
end $$;
select pg_temp.as_user(1) \g /dev/null
do $$ begin
  assert not (public.gimmi_utm_attach_v156('yandex', null, null, null, now() - interval '1 hour', '2026-12-27', now() - interval '2 hours') ->> 'saved')::boolean, 'давний аккаунт не относится к источнику';
  raise notice 'ok: AUD-080 давний пользователь не приписывается к источнику';
end $$;

rollback;
\echo 'market_v156_test: все проверки пройдены'
