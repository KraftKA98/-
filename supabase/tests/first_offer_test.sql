-- ГИММИ · новый аудит, п. 412: скорость ответа продавцов считается одинаково в «Воронке», «Продавцах» и «Рынке».
-- Запуск на стенде: psql -X -q -v ON_ERROR_STOP=1 -d <база> -f supabase/tests/first_offer_test.sql
-- Всё в одной транзакции и откатывается. Каждая проверка печатает «ok: …»; любая ошибка останавливает файл.
\set QUIET on
begin;
set client_min_messages = notice;

create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8412-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.mk_user(n integer, name text) returns uuid language plpgsql as $$ begin
  insert into auth.users (id, email, created_at) values (pg_temp.u(n), 'fo412-' || n || '@example.invalid', now() - interval '100 days');
  insert into public.profiles (id, display_name, city) values (pg_temp.u(n), name, 'Екатеринбург') on conflict (id) do update set display_name = excluded.display_name;
  return pg_temp.u(n); end $$;
create function pg_temp.mk_wish(buyer uuid, age interval, state text default 'open', hidden boolean default false) returns uuid language plpgsql as $$ declare r uuid; begin
  insert into public.requests (buyer_id, title, category, city, budget, expires_at, created_at, status, is_hidden)
  values (buyer, 'Желание 412', 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days', now() - age, state, hidden) returning id into r; return r; end $$;
create function pg_temp.mk_offer(r uuid, seller uuid, after interval) returns uuid language plpgsql as $$ declare o uuid; begin
  insert into public.offers (request_id, seller_id, price, description, created_at)
  select r, seller, 900, 'Предложение', q.created_at + after from public.requests q where q.id = r returning id into o; return o; end $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
create function pg_temp.as_admin() returns void language plpgsql as $$ begin
  perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;
-- Три раздела за один срок (8 недель): воронка, продавцы, рынок.
create function pg_temp.three() returns table (funnel jsonb, sellers jsonb, market jsonb, sellers_all jsonb, funnel_all jsonb, market_all jsonb)
language plpgsql as $$ begin
  funnel_all := public.gimmi_control('funnel', '{"weeks":8}');
  sellers_all := public.gimmi_control('sellers');
  market_all := public.gimmi_northstar_v158(8);
  funnel := funnel_all -> 'total' -> 'first_offer'; sellers := sellers_all -> 'first_offer'; market := market_all -> 'first_offer';
  return next; end $$;

set session_replication_role = replica;
do $$ declare r uuid; begin
  perform pg_temp.mk_user(1, 'Владелец');
  perform pg_temp.mk_user(3, 'Покупатель'); perform pg_temp.mk_user(4, 'Продавец А'); perform pg_temp.mk_user(5, 'Продавец Б'); perform pg_temp.mk_user(6, 'Продавец В');
  insert into public.hochu_owners (user_id) values (pg_temp.u(1));
  -- Желание из карточки аудита: предложения через 1, 50 и 100 часов.
  r := pg_temp.mk_wish(pg_temp.u(3), interval '110 hours');
  perform pg_temp.mk_offer(r, pg_temp.u(4), interval '1 hour');
  perform pg_temp.mk_offer(r, pg_temp.u(5), interval '50 hours');
  perform pg_temp.mk_offer(r, pg_temp.u(6), interval '100 hours');
end $$;
set session_replication_role = origin;

/* =================== 1. Одно желание: везде 1 час =================== */
select pg_temp.as_user(1) \g /dev/null
do $$ declare t record; begin
  select * into t from pg_temp.three();
  assert (t.funnel ->> 'median_minutes')::int = 60, 'воронка: ' || t.funnel::text;
  assert (t.sellers ->> 'median_minutes')::int = 60, 'продавцы: ' || t.sellers::text;
  assert (t.market ->> 'median_minutes')::int = 60, 'рынок: ' || t.market::text;
  -- прежние поля, которые читает выложенный сайт
  assert (t.funnel_all -> 'total' ->> 'median_mins')::int = 60, 'воронка, прежнее поле: ' || (t.funnel_all -> 'total')::text;
  assert (t.sellers_all ->> 'median_minutes')::int = 60, 'продавцы, прежнее поле (раньше было 50 ч — середина всех трёх): ' || t.sellers_all::text;
  assert (t.sellers_all ->> 'answered_2h')::int = 100, 'продавцы: желание получило первый ответ за 2 часа: ' || t.sellers_all::text;
  assert (select max((w ->> 'median_first_min')::int) from jsonb_array_elements(t.market_all -> 'weeks') w) = 60
     and (select count(*) from jsonb_array_elements(t.market_all -> 'weeks') w where w ->> 'median_first_min' is not null) = 1, 'рынок, неделя желания: ' || (t.market_all -> 'weeks')::text;
  assert (select max((c ->> 'median_mins')::int) from jsonb_array_elements(t.funnel_all -> 'cohorts') c) = 60, 'воронка, неделя желания';
  raise notice 'ok: п. 412 желание с предложениями через 1, 50 и 100 ч даёт 1 ч во всех трёх разделах';
end $$;

/* =================== 2. Несколько желаний: число одно, ждущие не теряются =================== */
select pg_temp.as_admin() \g /dev/null
set session_replication_role = replica;
do $$ declare r uuid; begin
  r := pg_temp.mk_wish(pg_temp.u(3), interval '30 hours'); perform pg_temp.mk_offer(r, pg_temp.u(4), interval '5 hours');   -- ответ через 5 ч
  perform pg_temp.mk_wish(pg_temp.u(3), interval '3 hours');                                                                -- ждёт
  perform pg_temp.mk_wish(pg_temp.u(3), interval '40 hours', 'closed');                                                     -- закрыто без ответа
  r := pg_temp.mk_wish(pg_temp.u(3), interval '20 hours', 'open', true); perform pg_temp.mk_offer(r, pg_temp.u(4), interval '10 minutes'); -- скрыто: не считается
  r := pg_temp.mk_wish(pg_temp.u(3), interval '26 hours'); perform pg_temp.mk_offer(r, pg_temp.u(3), interval '1 minute');  -- ответ самому себе: ждёт
  perform pg_temp.mk_wish(pg_temp.u(3), interval '90 days');                                                                -- вне срока
end $$;
set session_replication_role = origin;
select pg_temp.as_user(1) \g /dev/null
do $$ declare t record; begin
  select * into t from pg_temp.three();
  assert t.funnel = t.sellers and t.sellers = t.market, format('три раздела расходятся: %s / %s / %s', t.funnel, t.sellers, t.market);
  assert (t.funnel ->> 'wishes')::int = 5 and (t.funnel ->> 'answered')::int = 2, 'желаний и с ответом: ' || t.funnel::text;
  assert (t.funnel ->> 'waiting')::int = 2 and (t.funnel ->> 'closed')::int = 1, 'ждут ответа и закрыты без ответа: ' || t.funnel::text;
  assert (t.funnel ->> 'median_minutes')::int = 60, 'медиана — нижняя из 1 ч и 5 ч: ' || t.funnel::text;
  assert (t.funnel ->> 'answered_2h')::int = 1 and (t.funnel ->> 'mature_2h')::int = 5, 'ответ за 2 часа: ' || t.funnel::text;
  assert (t.funnel ->> 'answered_24h')::int = 2 and (t.funnel ->> 'mature_24h')::int = 4, 'ответ за сутки: ' || t.funnel::text;
  assert (t.funnel ->> 'weeks')::int = 8, 'срок подписан: ' || t.funnel::text;
  -- недели в сумме дают тот же счёт, что и срок целиком
  assert (select sum((c -> 'first_offer' ->> 'wishes')::int) from jsonb_array_elements(t.funnel_all -> 'cohorts') c) = 5, 'воронка по неделям';
  assert (select sum((w ->> 'wishes')::int) from jsonb_array_elements(t.market_all -> 'weeks') w) = 5
     and (select sum((w ->> 'waiting')::int) from jsonb_array_elements(t.market_all -> 'weeks') w) = 2, 'рынок по неделям: ' || (t.market_all -> 'weeks')::text;
  assert (t.sellers_all ->> 'answered_2h')::int = 20, 'продавцы: 1 из 5 желаний с ответом за 2 часа: ' || t.sellers_all::text;
  assert t.sellers_all ->> 'first_offer_since' is not null, 'дата смены расчёта';
  raise notice 'ok: п. 412 за один срок число в трёх разделах одно; ждущие и закрытые без ответа посчитаны отдельно';
end $$;

/* =================== 3. Права =================== */
select pg_temp.as_admin() \g /dev/null
do $$ begin
  assert not has_function_privilege('authenticated', 'gimmi_core.first_offer(timestamptz, timestamptz)', 'execute')
     and not has_function_privilege('anon', 'gimmi_core.first_offer(timestamptz, timestamptz)', 'execute'), 'общая функция закрыта от сайта';
  raise notice 'ok: п. 412 общую функцию вызывают только разделы CONTROL после проверки прав';
end $$;
select pg_temp.as_user(3) \g /dev/null
do $$ begin
  begin perform public.gimmi_control('sellers'); raise exception 'FAIL покупатель видит раздел «Продавцы»';
  exception when insufficient_privilege then null; end;
  begin perform public.gimmi_northstar_v158(8); raise exception 'FAIL покупатель видит раздел «Рынок»';
  exception when insufficient_privilege then null; end;
  raise notice 'ok: п. 412 разделы по-прежнему только администраторам';
end $$;

rollback;
\echo 'first_offer_test: все проверки пройдены'
