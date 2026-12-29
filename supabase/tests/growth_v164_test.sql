-- ГИММИ 164.3.76 (аудит, п. 272): своя статистика без cookie и личных данных. Стенд: сквозные миграции, без данных.
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.ok(c boolean, n text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', n; end if; raise notice 'ok %', n; end $$;
create or replace function pg_temp.act(u uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u, 'role', 'authenticated')::text end, true); end $$;
create or replace function pg_temp.fails(q text, want text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return sqlerrm like '%' || want || '%' or sqlstate = want; end $$;

insert into auth.users(id, email, created_at) values
  ('00000000-0000-4000-8000-000000005001', 'owner@example.test', now() - interval '200 days'),
  ('00000000-0000-4000-8000-000000005002', 'moder@example.test', now() - interval '200 days'),
  ('00000000-0000-4000-8000-000000005003', 'buyer@example.test', now()),
  ('00000000-0000-4000-8000-000000005004', 'seller@example.test', now()),
  ('00000000-0000-4000-8000-000000005005', 'other@example.test', now());
insert into public.profiles(id, display_name, city) select id, split_part(email, '@', 1), 'Пермь' from auth.users where id::text like '00000000-0000-4000-8000-00000000500%' on conflict (id) do nothing;
insert into public.hochu_owners(user_id) values ('00000000-0000-4000-8000-000000005001') on conflict do nothing;
insert into public.hochu_admins(user_id) values ('00000000-0000-4000-8000-000000005002') on conflict do nothing;
delete from gimmi_growth.steps;

-- 1. Что хранится: только суммы
select pg_temp.ok((select array_agg(column_name::text order by ordinal_position) from information_schema.columns where table_schema = 'gimmi_growth' and table_name = 'steps') = array['day', 'step', 'device', 'source', 'n'], 'в таблице шагов — день, шаг, устройство, источник, сумма; пользователя и адреса нет');
select pg_temp.ok(not exists (select 1 from information_schema.columns where table_schema = 'gimmi_growth' and (data_type in ('uuid', 'inet', 'jsonb') or column_name ~ 'user|ip|email|phone')), 'в схеме нет столбцов с пользователем, адресом или номером');

-- 2. Счётчик
set local role anon;
select public.gimmi_step(array['open', 'look', 'look', 'form', 'взлом', null], 'phone', 'VK', 'cpc', 'zima');
select public.gimmi_step(array['open'], 'phone', 'vk');
select public.gimmi_step(array['open'], 'телевизор', null, null, null, 'https://www.example.org/x');
select public.gimmi_step(array['open'], 'desktop', null, null, null, 'example.org');
select public.gimmi_step(array[]::text[], 'phone');
select public.gimmi_step(null, 'phone');
select pg_temp.ok(pg_temp.fails('select * from gimmi_growth.steps', '42501'), 'гость не читает суммы');
select pg_temp.ok(pg_temp.fails('select public.gimmi_growth(''get'')', '42501'), 'гость не вызывает сводку');
reset role;
select pg_temp.ok((select n from gimmi_growth.steps where step = 'open' and device = 'phone' and source = 'vk') = 2, 'метка источника в одном виде, повторы складываются');
select pg_temp.ok((select count(*) from gimmi_growth.steps where source = 'vk') = 3 and (select n from gimmi_growth.steps where source = 'vk' and step = 'look') = 1, 'шаг считается один раз за вызов, незнакомые шаги пропущены');
-- Новый аудит, п. 509: «поделился желанием» и «пришёл по ссылке из „Поделиться“» — такие же суммы без человека.
select public.gimmi_step(array['share', 'shared', 'shared'], 'phone', 'vk');
select public.gimmi_step(array['shared'], 'desktop', 'vk');
select pg_temp.ok((select n from gimmi_growth.steps where source = 'vk' and step = 'share' and device = 'phone') = 1 and (select sum(n) from gimmi_growth.steps where source = 'vk' and step = 'shared') = 2, 'шаги «поделился» и «пришёл по ссылке» считаются');
-- Аудит 119, п. 862: «открыли вход» и «зарегистрировались» — такие же суммы без человека.
select public.gimmi_step(array['login', 'signup', 'login'], 'phone', 'vk');
select public.gimmi_step(array['login'], 'desktop', 'vk');
select pg_temp.ok((select sum(n) from gimmi_growth.steps where source = 'vk' and step = 'login') = 2 and (select sum(n) from gimmi_growth.steps where source = 'vk' and step = 'signup') = 1, 'шаги «открыли вход» и «зарегистрировались» считаются');
select pg_temp.ok((select n from gimmi_growth.steps where step = 'open' and device = 'desktop' and source = 'example.org') = 1 and (select n from gimmi_growth.steps where step = 'open' and device = 'desktop' and source = 'direct') = 1, 'сайт-источник — только домен; адрес страницы не сохраняется, незнакомое устройство — компьютер');
do $$ begin for i in 1..130 loop perform public.gimmi_step(array['open'], 'phone', 'spam' || i); end loop; end $$;
select pg_temp.ok((select count(distinct source) from gimmi_growth.steps) <= 101 and (select n from gimmi_growth.steps where source = 'other' and step = 'open') >= 30, 'не больше 100 источников в день, остальные — в «other»');
update gimmi_v156_private.flags set enabled = false where key = 'utm_sources';
select public.gimmi_step(array['choose'], 'phone', 'vk');
select pg_temp.ok(not exists (select 1 from gimmi_growth.steps where step = 'choose'), 'переключатель «источники» выключает и шаги');
update gimmi_v156_private.flags set enabled = true where key = 'utm_sources';

-- 3. Воронка продавца и стоимость привлечения
insert into gimmi_v156_private.user_sources(user_id, source, medium, campaign) values
  ('00000000-0000-4000-8000-000000005003', 'vk', 'cpc', 'zima'), ('00000000-0000-4000-8000-000000005004', 'vk', 'cpc', 'zima'), ('00000000-0000-4000-8000-000000005005', 'vk', '', '');
set local session_replication_role = replica;
insert into public.requests(id, buyer_id, title, description, category, city, budget, status) values ('00000000-0000-4000-8000-000000005011', '00000000-0000-4000-8000-000000005003', 'Стул', '', 'Мебель', 'Пермь', 5000, 'closed');
insert into public.offers(id, request_id, seller_id, price, description, created_at) values ('00000000-0000-4000-8000-000000005021', '00000000-0000-4000-8000-000000005011', '00000000-0000-4000-8000-000000005004', 4500, 'Новый', now() + interval '3 hours');
insert into public.deals(id, request_id, offer_id, buyer_id, seller_id, status) values ('00000000-0000-4000-8000-000000005031', '00000000-0000-4000-8000-000000005011', '00000000-0000-4000-8000-000000005021', '00000000-0000-4000-8000-000000005003', '00000000-0000-4000-8000-000000005004', 'completed');
set local session_replication_role = origin;

select pg_temp.act('00000000-0000-4000-8000-000000005003');
set local role authenticated;
select pg_temp.ok(pg_temp.fails('select public.gimmi_growth(''get'')', '42501') and pg_temp.fails('select public.gimmi_growth_cost(''2026-12'', ''vk'', '''', 1)', '42501'), 'обычный пользователь не видит сводку и не вводит расходы');
reset role;
select pg_temp.act('00000000-0000-4000-8000-000000005002');
set local role authenticated;
select pg_temp.ok((public.gimmi_growth('get') ->> 'can_manage') = 'false' and public.gimmi_growth('get') -> 'channels' = 'null'::jsonb, 'модератор видит шаги, но не расходы');
select pg_temp.ok(pg_temp.fails('select public.gimmi_growth_cost(''2026-12'', ''vk'', '''', 1)', '42501'), 'модератор расходы не вводит');
reset role;
select pg_temp.act('00000000-0000-4000-8000-000000005001');
set local role authenticated;
select pg_temp.ok((g #>> '{steps,open,phone}')::int >= 32 and (g #>> '{steps,open,desktop}')::int = 2 and (g #>> '{steps,form,n}')::int = 1 and jsonb_array_length(g -> 'by_week') = 1 and jsonb_array_length(g -> 'by_source') = 12, 'шаги: сумма, устройства, недели и источники') from (select public.gimmi_growth('get', '{"weeks":4}') g) x;
select pg_temp.ok((g #>> '{steps,share,n}')::int = 1 and (g #>> '{steps,shared,n}')::int = 2 and (g #>> '{steps,shared,desktop}')::int = 1, 'владелец видит, сколько раз поделились и пришли по ссылке: ' || (g -> 'steps')::text) from (select public.gimmi_growth('get') as g) x;
select pg_temp.ok(g -> 'sellers' = '{"registered":3,"sellers":1,"offered":1,"chosen":1,"completed":1,"median_hours":3.0}'::jsonb, 'воронка продавца: регистрация → предложение → выбран → сделка: ' || (g -> 'sellers')::text) from (select public.gimmi_growth('get', '{"weeks":4}') g) x;
select public.gimmi_growth_cost(to_char(now() at time zone 'Asia/Yekaterinburg', 'YYYY-MM'), ' VK ', 'Zima', 1000);
select pg_temp.ok(jsonb_array_length(c) = 2 and c #>> '{0,campaign}' = 'zima' and (c #>> '{0,signups}')::int = 2 and (c #>> '{0,wishers}')::int = 1 and (c #>> '{0,cac}')::numeric = 500 and c -> 1 -> 'cac' = 'null'::jsonb, 'кампания: 1000 ₽ на 2 регистрации — 500 ₽; без расхода стоимость не выдумывается') from (select public.gimmi_growth('get') -> 'channels' c) x;
select public.gimmi_growth_cost(to_char(now() at time zone 'Asia/Yekaterinburg', 'YYYY-MM'), 'vk', '', 1500);
select pg_temp.ok(c #>> '{0,campaign}' = '' and (c #>> '{0,signups}')::int = 3 and (c #>> '{0,cac}')::numeric = 500, 'расход без кампании делится на все регистрации источника') from (select public.gimmi_growth('get') -> 'channels' c) x;
select public.gimmi_growth_cost(to_char(now() at time zone 'Asia/Yekaterinburg', 'YYYY-MM'), 'vk', 'zima', 0);
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.gimmi_growth('get') -> 'channels') e where e ->> 'campaign' = 'zima' and e -> 'rub' <> 'null'::jsonb), 'ноль убирает расход');
select pg_temp.ok(pg_temp.fails('select public.gimmi_growth_cost(''2099-01'', ''vk'', '''', 1)', 'не позже текущего') and pg_temp.fails('select public.gimmi_growth_cost(''12.2026'', ''vk'', '''', 1)', 'ГГГГ-ММ') and pg_temp.fails('select public.gimmi_growth_cost(''2026-12'', ''  '', '''', 1)', 'источник') and pg_temp.fails('select public.gimmi_growth_cost(''2026-12'', ''vk'', '''', -1)', 'Сумма'), 'неверные месяц, источник и сумма отклоняются');
-- Аудит 119, п. 863: у скольких регистраций месяца известен источник. Ещё 7 человек без разрешения на аналитику — 3 из 10.
reset role;
insert into auth.users(id, email, created_at) select ('00000000-0000-4000-8000-0000000051' || lpad(i::text, 2, '0'))::uuid, 'quiet' || i || '@example.test', now() from generate_series(1, 7) i;
set local role authenticated;
select pg_temp.ok(jsonb_array_length(c) > 0 and not exists (select 1 from jsonb_array_elements(c) e where (e ->> 'registered')::int <> 10 or (e ->> 'known')::int <> 3), 'источник известен у 3 из 10 регистраций месяца: ' || c::text) from (select public.gimmi_growth('get') -> 'channels' c) x;
select pg_temp.ok(c::text !~ 'example.test|user_id|00000000-', 'в строках расходов людей нет') from (select public.gimmi_growth('get') -> 'channels' c) x;
reset role;
select pg_temp.ok((select count(*) from gimmi_core.deletion_gaps()) = 0, 'удаление аккаунта: новых столбцов с пользователем нет');
rollback;
