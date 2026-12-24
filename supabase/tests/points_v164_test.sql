-- ГИММИ 164.3.86 (аудит, п. 258 и 278): табличка магазина и счётчик вопросов. Одна транзакция, в конце откат.
\set QUIET on
begin;
create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8258-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', case when n is null then '{"role":"anon"}' else json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text end, true);
  perform set_config('role', case when n is null then 'anon' else 'authenticated' end, true); end $$;
create function pg_temp.must_fail(q text, state text, note text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then
    if sqlstate = state then return; end if; raise exception 'FAIL %: код % (%)', note, sqlstate, sqlerrm; end;
  raise exception 'FAIL %: выполнено', note; end $$;
set session_replication_role = replica;
-- 1 — покупатель, 2 — владелец магазина, 3 — посторонний
do $$ declare n integer; begin
  for n in 1..3 loop
    insert into auth.users (id, email, email_confirmed_at, created_at) values (pg_temp.u(n), 't258-' || n || '@example.invalid', now(), now() - interval '9 days');
    insert into public.profiles (id, display_name, city) values (pg_temp.u(n), 'Тест ' || n, 'Екатеринбург') on conflict (id) do nothing;
  end loop;
  insert into hochu_growth_private.shops (id, owner_id, name, url) values (pg_temp.u(50), pg_temp.u(2), 'Лавка', 'https://example.invalid/');
  insert into public.requests (id, buyer_id, title, category, city, budget, expires_at, created_at) values
    (pg_temp.u(100), pg_temp.u(1), 'Кофемолка', 'Электроника', 'Екатеринбург', 1000, now() + interval '30 days', now()),
    (pg_temp.u(101), pg_temp.u(1), 'Старое', 'Электроника', 'Екатеринбург', 1000, now() + interval '30 days', now() - interval '3 days'),
    (pg_temp.u(102), pg_temp.u(2), 'Своё', 'Электроника', 'Екатеринбург', 1000, now() + interval '30 days', now()),
    (pg_temp.u(103), pg_temp.u(1), 'На проверке', 'Электроника', 'Екатеринбург', 1000, now() + interval '30 days', now());
  update public.requests set is_hidden = true where id = pg_temp.u(103);
end $$;
set session_replication_role = origin;

do $$ begin
  if has_function_privilege('anon', 'public.gimmi_point(text,jsonb)', 'execute') then raise exception 'FAIL гость вызывает gimmi_point'; end if;
  if not has_function_privilege('anon', 'public.gimmi_point_name(text)', 'execute') then raise exception 'FAIL гость не видит название магазина'; end if;
  if has_table_privilege('authenticated', 'gimmi_points.signs', 'select') or has_schema_privilege('anon', 'gimmi_points', 'usage') then raise exception 'FAIL таблицы табличек открыты'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL есть столбцы с пользователем вне правил удаления'; end if;
end $$;

select pg_temp.as_user(3);
select pg_temp.must_fail($q$select public.gimmi_point('create', jsonb_build_object('shop_id', pg_temp.u(50)))$q$, '42501', 'чужой магазин');
do $$ begin if public.gimmi_point('list') <> '[]'::jsonb then raise exception 'FAIL посторонний видит чужие магазины'; end if; end $$;

select pg_temp.as_user(2);
do $$ declare a jsonb; b jsonb; l jsonb; begin
  l := public.gimmi_point('list');
  if jsonb_array_length(l) <> 1 or l #>> '{0,code}' is not null then raise exception 'FAIL список до создания: %', l; end if;
  a := public.gimmi_point('create', jsonb_build_object('shop_id', pg_temp.u(50)));
  b := public.gimmi_point('create', jsonb_build_object('shop_id', pg_temp.u(50)));
  if a ->> 'code' !~ '^[0-9a-f]{12}$' or a <> b then raise exception 'FAIL код таблички: % %', a, b; end if;
  perform set_config('t.code', a ->> 'code', true);
  if public.gimmi_point('wish', jsonb_build_object('code', a ->> 'code', 'request_id', pg_temp.u(102))) <> '{"noted":false}'::jsonb then raise exception 'FAIL своё желание засчитано'; end if;
end $$;

select pg_temp.as_user(null);
do $$ begin
  if public.gimmi_point_name(current_setting('t.code')) is distinct from 'Лавка' then raise exception 'FAIL название магазина гостю'; end if;
  if public.gimmi_point_name('000000000000') is not null or public.gimmi_point_name(null) is not null then raise exception 'FAIL неизвестный код'; end if;
end $$;

select pg_temp.as_user(3);
select pg_temp.must_fail($q$select public.gimmi_point('wish', jsonb_build_object('code', current_setting('t.code'), 'request_id', pg_temp.u(100)))$q$, '42501', 'чужое желание');
select pg_temp.as_user(1);
select pg_temp.must_fail($q$select public.gimmi_point('wish', jsonb_build_object('code', current_setting('t.code'), 'request_id', pg_temp.u(101)))$q$, '42501', 'старое желание');
select pg_temp.must_fail($q$select public.gimmi_point('wish', jsonb_build_object('code', 'плохой', 'request_id', pg_temp.u(100)))$q$, '22023', 'неверный код');
select pg_temp.must_fail($q$select public.gimmi_point('нет')$q$, '22023', 'неизвестное действие');
do $$ declare q jsonb := jsonb_build_object('code', current_setting('t.code'), 'request_id', pg_temp.u(100)); begin
  if public.gimmi_point('wish', q) <> '{"noted":true}'::jsonb then raise exception 'FAIL желание не отмечено'; end if;
  if public.gimmi_point('wish', q) <> '{"noted":false}'::jsonb then raise exception 'FAIL повторная отметка'; end if;
  if public.gimmi_point('wish', q || jsonb_build_object('request_id', pg_temp.u(103))) <> '{"noted":true}'::jsonb then raise exception 'FAIL желание на проверке не отмечено'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.notifications n where n.recipient_id = pg_temp.u(2) and n.request_id = pg_temp.u(100) and n.title = 'Желание по твоей табличке') <> 1 then raise exception 'FAIL магазин не узнал о желании'; end if;
  if exists (select 1 from public.notifications n where n.recipient_id = pg_temp.u(2) and n.request_id = pg_temp.u(103)) then raise exception 'FAIL магазин узнал о желании на проверке'; end if;
end $$;
select pg_temp.as_user(2);
do $$ declare l jsonb := public.gimmi_point('list'); begin
  if (l #>> '{0,wishes}')::int <> 2 or (l #>> '{0,month}')::int <> 2 then raise exception 'FAIL счёт желаний: %', l; end if;
end $$;

-- Блокировка: заблокированный магазин о желании не узнаёт
reset role;
delete from gimmi_points.wishes where request_id = pg_temp.u(100);
do $$ begin
  create or replace function hochu_workspace_private.blocked(a uuid, b uuid) returns boolean language sql stable security definer set search_path = '' as 'select true';
end $$;
select pg_temp.as_user(1);
do $$ begin if public.gimmi_point('wish', jsonb_build_object('code', current_setting('t.code'), 'request_id', pg_temp.u(100))) <> '{"noted":false}'::jsonb then raise exception 'FAIL заблокированный магазин узнал о желании'; end if; end $$;

-- П. 278: шаги «увидели вопросы» и «ответили» принимаются, посторонние — нет
select pg_temp.as_user(null);
select public.gimmi_step(array['ask', 'asked', 'лишний'], 'phone', 't258');
reset role;
do $$ begin
  if (select string_agg(t.step, ',' order by t.step) from gimmi_growth.steps t where t.source = 't258') is distinct from 'ask,asked' then raise exception 'FAIL шаги вопросов'; end if;
  delete from auth.users where id = pg_temp.u(1);
  if exists (select 1 from gimmi_points.wishes) then raise exception 'FAIL после удаления аккаунта осталась отметка желания'; end if;
end $$;
rollback;
\echo points_v164: все проверки пройдены
