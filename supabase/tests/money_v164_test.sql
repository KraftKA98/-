-- ГИММИ 164.3.13 (аудит, п. 242): сводка дохода и затрат на активного пользователя. Всё в транзакции и откатывается.
\set QUIET on
begin;
create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8242-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
set session_replication_role = replica;
do $$ declare n integer; r uuid; begin
  for n in 1..3 loop
    insert into auth.users (id, email, email_confirmed_at, created_at) values (pg_temp.u(n), 't242-' || n || '@example.invalid', now(), now() - interval '90 days');
    insert into public.profiles (id, display_name, city) values (pg_temp.u(n), 'Тест ' || n, 'Екатеринбург') on conflict (id) do nothing;
  end loop;
  insert into public.hochu_owners (user_id) values (pg_temp.u(1)) on conflict do nothing;
  -- до теста в этом месяце могли быть чужие строки стенда: считаем прирост
  create temp table before242 as
    select (select count(*) from public.hochu_ai_calls_v171 where created_at >= date_trunc('month', now())) as calls,
           (select coalesce(sum(amount_minor - refunded_minor), 0) from hochu_guidance_private.tariff_orders where paid_at >= date_trunc('month', now()) and not coalesce(provider_test, false)) as minor;
  insert into public.requests (buyer_id, title, category, city, budget, expires_at) values (pg_temp.u(2), 'Желание для сводки', 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days') returning id into r;
  insert into public.offers (request_id, seller_id, price, description) values (r, pg_temp.u(3), 900, 'Хорошее состояние');
  insert into public.hochu_ai_calls_v171 (user_id) values (pg_temp.u(2)), (pg_temp.u(2)), (pg_temp.u(3));
  insert into hochu_guidance_private.tariff_orders (id, user_id, items, snapshot, note, status, amount_minor, paid_at, refunded_minor, provider_test) values
    (pg_temp.u(901), pg_temp.u(3), '[]', '{}', '', 'paid', 49900, now(), 0, false),
    (pg_temp.u(902), pg_temp.u(3), '[]', '{}', '', 'paid', 19900, now(), 10000, false),
    (pg_temp.u(903), pg_temp.u(2), '[]', '{}', '', 'paid', 99900, now(), 0, true);   -- тестовая оплата не считается
end $$;
set session_replication_role = origin;
grant select on before242 to authenticated;

do $$ begin
  if has_function_privilege('anon', 'public.gimmi_money(text,jsonb)', 'execute') then raise exception 'FAIL гостю доступна сводка'; end if;
  if has_table_privilege('authenticated', 'gimmi_money.costs', 'select') then raise exception 'FAIL таблица затрат читается напрямую'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL есть столбцы с пользователем вне правил удаления'; end if;
end $$;

select pg_temp.as_user(2);
do $$ begin
  perform public.gimmi_money('get');
  raise exception 'FAIL не владелец получил сводку';
exception when insufficient_privilege then null; end $$;

select pg_temp.as_user(1);
do $$ declare j jsonb; m jsonb; b record; cur text := to_char(now(), 'YYYY-MM'); begin
  select * into b from before242;
  begin perform public.gimmi_money('set', jsonb_build_object('month', to_char(now() + interval '2 months', 'YYYY-MM'), 'infra_rub', 1)); raise exception 'FAIL принят будущий месяц';
  exception when invalid_parameter_value then null; end;
  j := public.gimmi_money('set', jsonb_build_object('month', cur, 'infra_rub', 2500, 'ai_call_rub', 0.5));
  m := j#>'{months,0}';
  if jsonb_array_length(j->'months') <> 6 or m->>'month' <> cur then raise exception 'FAIL состав сводки: %', j; end if;
  -- выручка сходится с суммой оплаченных заказов с точностью до рубля: 499 + (199 − 100) = 598
  if (m->>'revenue_rub')::numeric <> b.minor / 100.0 + 598 then raise exception 'FAIL выручка: %', m; end if;
  if (m->>'ai_calls')::int <> b.calls + 3 or (m->>'ai_rub')::numeric <> (b.calls + 3) * 0.5 then raise exception 'FAIL затраты на ИИ: %', m; end if;
  if (m->>'infra_rub')::numeric <> 2500 or (m->>'cost_rub')::numeric <> 2500 + (b.calls + 3) * 0.5 then raise exception 'FAIL затраты: %', m; end if;
  if (m->>'active')::int < 2 or (m->>'paying')::int < 1 or (m->>'cost_per_active')::numeric <> round((m->>'cost_rub')::numeric / (m->>'active')::int, 2) then raise exception 'FAIL на активного: %', m; end if;
  raise notice 'ok money_v164';
end $$;
reset role;
rollback;
