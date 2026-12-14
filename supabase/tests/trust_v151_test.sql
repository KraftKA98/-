-- ГИММИ 151: SQL-тесты потока trust (CL-004 доверие к продавцам, CL-024 аналитика желания).
-- Запуск на стенде: PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres psql -X -q -v ON_ERROR_STOP=1 -d gimi_trust -f supabase/tests/trust_v151_test.sql
-- Всё выполняется в одной транзакции и откатывается. Каждая проверка печатает «ok: …»; любая ошибка останавливает файл.
\set QUIET on
begin;
set client_min_messages = notice;

/* ---------- Вспомогательные функции (только для теста) ---------- */
create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8151-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.mk_user(n integer, age interval, phone boolean default false, email boolean default true, business boolean default false) returns uuid
language plpgsql as $$ begin
  insert into auth.users (id, email, email_confirmed_at, phone, phone_confirmed_at, created_at)
  values (pg_temp.u(n), 't151-' || n || '@example.invalid', case when email then now() end, case when phone then '+7900151' || lpad(n::text, 4, '0') end, case when phone then now() end, now() - age);
  insert into public.profiles (id, display_name, city, seller_type) values (pg_temp.u(n), 'Тест ' || n, 'Екатеринбург', case when business then 'business' else 'individual' end)
  on conflict (id) do update set seller_type = excluded.seller_type;
  return pg_temp.u(n); end $$;
create function pg_temp.mk_wish(buyer uuid) returns uuid language plpgsql as $$ declare r uuid; begin
  insert into public.requests (buyer_id, title, category, city, budget, expires_at) values (buyer, 'Тестовое желание', 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days') returning id into r; return r; end $$;
create function pg_temp.mk_offer(r uuid, seller uuid) returns uuid language plpgsql as $$ declare o uuid; begin
  insert into public.offers (request_id, seller_id, price, description) values (r, seller, 900, 'Хорошее состояние') returning id into o; return o; end $$;
-- Завершённая сделка: dur — время от выбора до завершения; rating — отзыв (null — без отзыва).
create function pg_temp.mk_deal(seller uuid, buyer uuid, dur interval default interval '2 days', rating integer default null, st text default 'completed') returns uuid
language plpgsql as $$ declare r uuid; o uuid; d uuid; begin
  r := pg_temp.mk_wish(buyer); o := pg_temp.mk_offer(r, seller);
  insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at)
  values (r, o, buyer, seller, st, now() - interval '10 days', case when st = 'completed' then now() - interval '10 days' + dur end) returning id into d;
  if rating is not null then insert into public.seller_reviews (deal_id, buyer_id, seller_id, rating, comment) values (d, buyer, seller, rating, 'тест'); end if;
  return d; end $$;
create function pg_temp.factor(j jsonb, k text) returns jsonb language sql immutable as $$ select f from jsonb_array_elements(j->'factors') f where f->>'key' = k $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
create function pg_temp.as_anon() returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true); end $$;

/* ---------- Данные (триггеры сайта на время вставки отключены, чтобы не зависеть от бизнес-правил сделок) ---------- */
set session_replication_role = replica;
do $$ declare b integer; begin
  -- 10: опытный продавец (телефон подтверждён), 6 сделок с 6 разными покупателями, отзывы 5.
  perform pg_temp.mk_user(10, interval '400 days', true);
  for b in 101..106 loop perform pg_temp.mk_user(b, interval '300 days'); perform pg_temp.mk_deal(pg_temp.u(10), pg_temp.u(b), interval '2 days', 5); end loop;
  -- 20: накрутка — 6 сделок с одним покупателем, все закрыты за 5 минут, покупатель создан за час до сделок.
  perform pg_temp.mk_user(20, interval '400 days', true);
  perform pg_temp.mk_user(201, interval '10 days' + interval '1 hour');
  for b in 1..6 loop perform pg_temp.mk_deal(pg_temp.u(20), pg_temp.u(201), interval '5 minutes', 5); end loop;
  -- 30: новичок — аккаунт 2 дня, телефон подтверждён, одно предложение, сделок нет.
  perform pg_temp.mk_user(30, interval '2 days', true);
  perform pg_temp.mk_offer(pg_temp.mk_wish(pg_temp.u(101)), pg_temp.u(30));
  -- 40: отзыв без завершённой сделки (сделка в работе) + 3 завершённые без отзывов.
  perform pg_temp.mk_user(40, interval '400 days');
  perform pg_temp.mk_deal(pg_temp.u(40), pg_temp.u(101), interval '2 days', 1, 'selected');
  for b in 102..104 loop perform pg_temp.mk_deal(pg_temp.u(40), pg_temp.u(b)); end loop;
  -- 50: пользователь без предложений (не публичный продавец).
  perform pg_temp.mk_user(50, interval '400 days');
end $$;
set session_replication_role = origin;

/* =================== CL-004: доверие =================== */
select pg_temp.as_anon();
do $$ declare j jsonb; t text; begin
  j := public.gimmi_trust_v151(pg_temp.u(10)); t := j::text;
  assert j->>'level' in ('high', 'good', 'basic'), 'опытный продавец получает оценку: ' || t;
  assert (j->>'score')::integer between 0 and 100, 'оценка 0..100';
  assert jsonb_typeof(j->'factors') = 'array' and jsonb_array_length(j->'factors') >= 8, 'факторы с объяснениями';
  assert not exists (select 1 from jsonb_array_elements(j->'factors') f where coalesce(f->>'label', '') = '' or coalesce(f->>'hint', '') = ''), 'у каждого фактора есть подпись и подсказка';
  assert t not like '%+7900151%' and t not like '%@example.invalid%', 'гость не видит телефон и почту';
  assert t not like '%' || pg_temp.u(101)::text || '%', 'гость не видит покупателей';
  assert (pg_temp.factor(j, 'phone')->>'ok')::boolean, 'телефон — булев признак';
  raise notice 'ok: гость видит только агрегаты и объяснения';
end $$;

do $$ begin
  begin perform public.gimmi_trust_v151(pg_temp.u(50)); assert false, 'не продавец не должен находиться';
  exception when sqlstate 'P0002' then null; end;
  raise notice 'ok: RPC нельзя использовать как каталог аккаунтов (не продавец → P0002)';
end $$;

do $$ declare j jsonb; begin
  j := public.gimmi_trust_v151(pg_temp.u(30));
  assert j->>'level' = 'insufficient' and j->'score' = 'null'::jsonb, 'новичок: недостаточно данных, без оценки: ' || j::text;
  assert (pg_temp.factor(j, 'phone')->>'ok')::boolean, 'проверочные сигналы новичка показываются';
  raise notice 'ok: новичок без истории — «Недостаточно данных», а не низкая оценка; телефон показан';
end $$;

do $$ declare honest jsonb; farm jsonb; begin
  honest := pg_temp.factor(public.gimmi_trust_v151(pg_temp.u(10)), 'deals');
  farm := pg_temp.factor(public.gimmi_trust_v151(pg_temp.u(20)), 'deals');
  assert (farm->>'effective')::numeric <= 0.35, 'накрутка: один покупатель, быстрые сделки, свежий аккаунт: ' || farm::text;
  assert (honest->>'effective')::numeric >= 5.9, '6 разных покупателей ≈ 6: ' || honest::text;
  assert (farm->>'points')::numeric < (honest->>'points')::numeric / 5, 'вклад накрученных сделок мал';
  assert (farm->>'reduced')::integer = 6, 'все 6 сделок со сниженным весом';
  assert (public.gimmi_trust_v151(pg_temp.u(20))->>'level') = 'insufficient', 'один покупатель не даёт 3 сигналов истории';
  raise notice 'ok: накрутка (один покупатель, сделки за 5 минут, свежий аккаунт) почти не влияет';
end $$;

do $$ declare j jsonb; begin
  j := public.gimmi_trust_v151(pg_temp.u(40));
  assert pg_temp.factor(j, 'reviews')->>'value' = 'Нет данных' and not (pg_temp.factor(j, 'reviews')->>'counted')::boolean, 'отзыв без завершённой сделки не учитывается: ' || j::text;
  raise notice 'ok: отзыв без завершённой сделки не учитывается';
end $$;

-- Неподтверждённая жалоба не влияет, подтверждённая (fraud, resolved) — предупреждение.
reset role;
insert into public.hochu_reports (reporter_id, target_type, target_id, reason, status) values (pg_temp.u(101), 'seller', pg_temp.u(10), 'fraud', 'new');
select pg_temp.as_anon();
do $$ begin
  assert public.gimmi_trust_v151(pg_temp.u(10))->>'level' <> 'warning', 'неподтверждённая жалоба не влияет';
  raise notice 'ok: неподтверждённая жалоба не влияет';
end $$;
reset role;
-- Кэш: запись есть, решение по жалобе помечает её устаревшей (триггер).
do $$ begin assert exists (select 1 from gimmi_v151_trust.cache where seller_id = pg_temp.u(10) and not dirty), 'кэш заполнен'; end $$;
update public.hochu_reports set status = 'resolved', reviewed_at = now() where target_id = pg_temp.u(10);
do $$ begin assert (select dirty from gimmi_v151_trust.cache where seller_id = pg_temp.u(10)), 'триггер пометил кэш'; raise notice 'ok: решение по жалобе помечает кэш устаревшим'; end $$;
select pg_temp.as_anon();
do $$ declare j jsonb; begin
  j := public.gimmi_trust_v151(pg_temp.u(10));
  assert j->>'level' = 'warning' and jsonb_array_length(j->'warnings') = 1, 'подтверждённая жалоба → предупреждение: ' || j::text;
  assert (pg_temp.factor(j, 'violations')->>'points')::numeric = -15, 'штраф 15';
  raise notice 'ok: подтверждённая жалоба на мошенничество → «Есть предупреждения»';
end $$;

-- Новый отзыв/сделка помечают кэш устаревшим.
reset role;
update gimmi_v151_trust.cache set dirty = false where seller_id = pg_temp.u(40);
-- Прочие триггеры сделок требуют сессию пользователя; включаем только свой триггер в режиме реплики (откатится).
alter table public.deals enable always trigger zz_trust_dirty_v151;
set session_replication_role = replica;
do $$ begin perform pg_temp.mk_deal(pg_temp.u(40), pg_temp.u(105)); end $$;
set session_replication_role = origin;
do $$ begin assert (select dirty from gimmi_v151_trust.cache where seller_id = pg_temp.u(40)), 'новая сделка пометила кэш'; raise notice 'ok: новая сделка помечает кэш устаревшим'; end $$;

-- Пакетный ответ: лёгкий, без факторов, не продавцы пропускаются.
select pg_temp.as_user(101);
do $$ declare j jsonb; begin
  j := public.gimmi_trust_many_v151(array[pg_temp.u(10), pg_temp.u(30), pg_temp.u(50)]);
  assert j ? pg_temp.u(10)::text and j ? pg_temp.u(30)::text and not j ? pg_temp.u(50)::text, 'пакет: ' || j::text;
  assert not (j->pg_temp.u(10)::text) ? 'factors', 'пакетный ответ лёгкий';
  assert (select count(*) from jsonb_object_keys(public.gimmi_trust_many_v151(array(select pg_temp.u(10) from generate_series(1, 500))))) = 1, 'повторы схлопываются';
  raise notice 'ok: пакетный ответ для карточек лёгкий, не продавцы пропускаются';
end $$;

-- Клиент не может читать или подделать кэш.
do $$ begin
  begin perform 1 from gimmi_v151_trust.cache; assert false, 'кэш доступен клиенту';
  exception when insufficient_privilege then null; end;
  begin perform gimmi_v151_trust.compute(pg_temp.u(10)); assert false, 'внутренняя функция доступна клиенту';
  exception when insufficient_privilege then null; end;
  raise notice 'ok: кэш и расчёт закрыты для клиента (показатель считается только на сервере)';
end $$;

/* =================== CL-024: аналитика желания =================== */
reset role;
set session_replication_role = replica;
do $$ declare r uuid; begin
  perform pg_temp.mk_user(300, interval '100 days');            -- автор
  perform pg_temp.mk_user(301, interval '100 days'); perform pg_temp.mk_user(302, interval '100 days'); perform pg_temp.mk_user(303, interval '100 days');
  perform pg_temp.mk_user(304, interval '100 days'); perform pg_temp.mk_user(305, interval '100 days');
  r := pg_temp.mk_wish(pg_temp.u(300));
  create temp table w151 as select r as id;
  grant select on w151 to anon, authenticated;
end $$;
set session_replication_role = origin;

select pg_temp.as_anon();
do $$ begin
  begin perform public.gimmi_wish_track_v151((select id from w151), 'impression'); assert false, 'гость учтён';
  exception when insufficient_privilege then null; end;
  begin perform public.gimmi_wish_insight_v151((select id from w151)); assert false, 'гость видит статистику';
  exception when insufficient_privilege then null; end;
  raise notice 'ok: гость не учитывается и не видит статистику';
end $$;

select pg_temp.as_user(300);
do $$ begin
  assert not (public.gimmi_wish_track_v151((select id from w151), 'open')->>'counted')::boolean, 'автор не учитывается';
  begin perform public.gimmi_wish_track_v151((select id from w151), 'hack'); assert false; exception when sqlstate '22023' then null; end;
  raise notice 'ok: автор не учитывается, неизвестный вид события отклоняется';
end $$;

select pg_temp.as_user(301);
do $$ begin
  assert (public.gimmi_wish_track_v151((select id from w151), 'impression')->>'counted')::boolean, 'первый показ засчитан';
  assert not (public.gimmi_wish_track_v151((select id from w151), 'impression')->>'counted')::boolean, 'повтор не засчитан';
  assert (public.gimmi_wish_track_many_v151(array[(select id from w151), (select id from w151)], 'impression')->>'counted')::integer = 0, 'пакетный повтор не засчитан';
  assert (public.gimmi_wish_track_v151((select id from w151), 'open')->>'counted')::boolean, 'открытие засчитано';
  raise notice 'ok: одно событие каждого вида на пару (желание, пользователь)';
end $$;
reset role;
do $$ begin
  assert (select count(*) from gimmi_v151_insight.events where request_id = (select id from w151) and user_id = pg_temp.u(301)) = 2, 'в базе ровно 2 события';
  begin insert into gimmi_v151_insight.events (request_id, user_id, kind) values ((select id from w151), pg_temp.u(301), 'impression'); assert false;
  exception when unique_violation then null; end;
  raise notice 'ok: уникальность на уровне базы (первичный ключ)';
end $$;

-- Лимит частоты: 600 новых событий за час на пользователя.
set session_replication_role = replica;
do $$ declare i integer; r uuid; begin
  for i in 1..600 loop r := pg_temp.mk_wish(pg_temp.u(300)); insert into gimmi_v151_insight.events (request_id, user_id, kind) values (r, pg_temp.u(305), 'impression'); end loop;
end $$;
set session_replication_role = origin;
select pg_temp.as_user(305);
do $$ begin
  assert not (public.gimmi_wish_track_v151((select id from w151), 'impression')->>'counted')::boolean, 'лимит частоты';
  raise notice 'ok: лимит частоты событий';
end $$;

-- Действия продавцов: 302 — интерес, вопрос и предложение; 303 — открыл и отказался (бюджет); 304 — отказался.
reset role;
insert into hochu_questions_private.questions (request_id, author_id, body, question_key) values ((select id from w151), pg_temp.u(302), 'Какой цвет?', 'какой цвет');
select pg_temp.as_user(302);
do $$ begin perform public.gimmi_wish_track_v151((select id from w151), 'interest'); end $$;
reset role;
set session_replication_role = replica;
select pg_temp.mk_offer((select id from w151), pg_temp.u(302)) is not null as offer_created \gset
set session_replication_role = origin;

select pg_temp.as_user(302);
do $$ begin
  begin perform public.gimmi_wish_decline_v151((select id from w151), 'budget'); assert false, 'отказ после предложения';
  exception when insufficient_privilege then null; end;
  assert not (public.gimmi_wish_decline_v151((select id from w151), null)->>'available')::boolean, 'кнопка недоступна отправившему предложение';
  raise notice 'ok: отправивший предложение не может указать причину отказа';
end $$;

select pg_temp.as_user(303);
do $$ begin
  assert public.gimmi_wish_decline_v151((select id from w151), 'info')->>'reason' = 'info';
  assert public.gimmi_wish_decline_v151((select id from w151), 'budget')->>'reason' = 'budget', 'причину можно изменить';
  assert public.gimmi_wish_decline_v151((select id from w151), null)->>'reason' = 'budget', 'своя причина читается';
  begin perform public.gimmi_wish_decline_v151((select id from w151), 'spam'); assert false; exception when sqlstate '22023' then null; end;
  raise notice 'ok: одна причина на пару, можно изменить, неизвестная отклоняется';
end $$;

-- Одна причина: автор видит только общее число, без разбивки.
select pg_temp.as_user(300);
do $$ declare j jsonb; begin
  j := public.gimmi_wish_insight_v151((select id from w151));
  assert (j#>>'{declines,total}')::integer = 1 and j#>'{declines,by}' = 'null'::jsonb, 'одна причина — без разбивки: ' || j::text;
  raise notice 'ok: при одной причине разбивка не показывается';
end $$;

select pg_temp.as_user(304);
do $$ begin perform public.gimmi_wish_decline_v151((select id from w151), 'budget'); end $$;
select pg_temp.as_user(300);
do $$ declare j jsonb; t text; begin
  j := public.gimmi_wish_insight_v151((select id from w151)); t := j::text;
  assert (j#>>'{declines,total}')::integer = 2 and (j#>>'{declines,by,budget}')::integer = 2, 'две причины — разбивка: ' || t;
  assert exists (select 1 from jsonb_array_elements(j->'recommendations') x where x->>'key' = 'budget'), 'рекомендация про бюджет';
  assert t not like '%' || pg_temp.u(303)::text || '%' and t not like '%' || pg_temp.u(304)::text || '%' and t not like '%' || pg_temp.u(302)::text || '%', 'нет идентификаторов продавцов';
  -- Воронка: 301 (показ+открытие), 302 (интерес, вопрос, предложение), 303 и 304 (открыли через отказ). 305 упёрся в лимит.
  assert (j#>>'{stages,seen}')::integer = 4, 'увидели 4: ' || t;
  assert (j#>>'{stages,opened}')::integer = 4, 'открыли 4: ' || t;
  assert (j#>>'{stages,interested}')::integer = 1 and (j#>>'{stages,asked}')::integer = 1 and (j#>>'{stages,offered}')::integer = 1, 'интерес/вопросы/предложения: ' || t;
  raise notice 'ok: автор видит воронку и агрегаты причин, но не видит, кто отказался';
end $$;

select pg_temp.as_user(301);
do $$ begin
  begin perform public.gimmi_wish_insight_v151((select id from w151)); assert false, 'чужой видит статистику';
  exception when insufficient_privilege then null; end;
  begin perform 1 from gimmi_v151_insight.declines; assert false; exception when insufficient_privilege then null; end;
  raise notice 'ok: чужой пользователь не видит статистику и таблицы причин';
end $$;

-- Приостановленный продавец исключается из воронки и причин.
reset role;
insert into public.hochu_suspensions (user_id, reason) values (pg_temp.u(304), 'тест');
select pg_temp.as_user(300);
do $$ declare j jsonb; begin
  j := public.gimmi_wish_insight_v151((select id from w151));
  assert (j#>>'{declines,total}')::integer = 1 and j#>'{declines,by}' = 'null'::jsonb and (j#>>'{stages,seen}')::integer = 3, 'приостановленный исключён: ' || j::text;
  raise notice 'ok: приостановленные аккаунты не учитываются';
end $$;

reset role;
rollback;
\echo trust_v151_test: все проверки пройдены
