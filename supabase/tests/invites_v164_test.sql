-- ГИММИ 164.3.79 (аудит, п. 256): приглашения продавцов. Одна транзакция, в конце откат.
\set QUIET on
begin;
create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8256-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', case when n is null then '{"role":"anon"}' else json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text end, true);
  perform set_config('role', case when n is null then 'anon' else 'authenticated' end, true); end $$;
create function pg_temp.sum() returns jsonb language sql as $$ select public.gimi_wish_views_v143(array[pg_temp.u(100)]) #> array['invites', pg_temp.u(100)::text] $$;
set session_replication_role = replica;
-- 1 — автор желания, 2 — приглашённый продавец, 3 — посторонний
do $$ declare n integer; begin
  for n in 1..3 loop
    insert into auth.users (id, email, email_confirmed_at, created_at) values (pg_temp.u(n), 't256-' || n || '@example.invalid', now(), now() - interval '9 days');
    insert into public.profiles (id, display_name, city) values (pg_temp.u(n), 'Тест ' || n, 'Екатеринбург') on conflict (id) do nothing;
  end loop;
  insert into public.requests (id, buyer_id, title, category, city, budget, expires_at) values (pg_temp.u(100), pg_temp.u(1), 'Желание', 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days');
end $$;
set session_replication_role = origin;

do $$ begin
  if has_function_privilege('anon', 'public.gimmi_invite(text,uuid,text)', 'execute') then raise exception 'FAIL гость создаёт приглашения'; end if;
  if has_table_privilege('authenticated', 'gimmi_invites.links', 'select') or has_schema_privilege('anon', 'gimmi_invites', 'usage') then raise exception 'FAIL таблица приглашений открыта'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL есть столбцы с пользователем вне правил удаления'; end if;
end $$;

select pg_temp.as_user(3);
do $$ begin perform public.gimmi_invite('create', pg_temp.u(100), 'abcdefghij01'); raise exception 'FAIL чужое желание: приглашение создано';
exception when insufficient_privilege then null; end $$;
select pg_temp.as_user(1);
do $$ begin
  if public.gimi_wish_views_v143(array[pg_temp.u(100)]) ? 'invites' then raise exception 'FAIL без приглашений есть ключ invites'; end if;
  begin perform public.gimmi_invite('create', pg_temp.u(100), 'Плохой код'); raise exception 'FAIL неверный код принят';
  exception when invalid_parameter_value then null; end;
  perform public.gimmi_invite('create', pg_temp.u(100), 'abcdefghij01');
  perform public.gimmi_invite('create', pg_temp.u(100), 'abcdefghij02');
  perform public.gimmi_invite('drop', pg_temp.u(100), 'abcdefghij02');
  -- автор сам открыл свою ссылку — не считается
  perform public.gimmi_invite_open('abcdefghij01');
  if pg_temp.sum() is distinct from '{"sent": 1, "opened": 0, "answered": 0}'::jsonb then raise exception 'FAIL после отправки: %', pg_temp.sum(); end if;
end $$;
select pg_temp.as_user(null);
select public.gimmi_invite_open('abcdefghij01'), public.gimmi_invite_open('zzzzzzzzzz99'), public.gimmi_invite_open(null), public.gimmi_invite_open(''' or 1=1') \g /dev/null
select pg_temp.as_user(1);
do $$ begin
  if pg_temp.sum() is distinct from '{"sent": 1, "opened": 1, "answered": 0}'::jsonb then raise exception 'FAIL после открытия гостем: %', pg_temp.sum(); end if;
  -- открытую ссылку отменить нельзя
  perform public.gimmi_invite('drop', pg_temp.u(100), 'abcdefghij01');
  if pg_temp.sum() is null then raise exception 'FAIL открытое приглашение удалено'; end if;
end $$;
select pg_temp.as_user(2);
select public.gimmi_invite_open('abcdefghij01') \g /dev/null
do $$ begin
  -- посторонний и приглашённый чужих чисел не видят
  if public.gimi_wish_views_v143(array[pg_temp.u(100)]) <> '{}'::jsonb then raise exception 'FAIL числа видны не автору'; end if;
end $$;
reset role;
do $$ begin if exists (select 1 from gimmi_invites.links where answered_at is not null) then raise exception 'FAIL ответ отмечен без предложения'; end if; end $$;
set session_replication_role = replica;
insert into public.offers (request_id, seller_id, price, description) values (pg_temp.u(100), pg_temp.u(2), 900, 'Хорошее состояние');
set session_replication_role = origin;
select pg_temp.as_user(2);
select public.gimmi_invite_open('abcdefghij01') \g /dev/null
select pg_temp.as_user(1);
do $$ begin
  if pg_temp.sum() is distinct from '{"sent": 1, "opened": 1, "answered": 1}'::jsonb then raise exception 'FAIL после предложения: %', pg_temp.sum(); end if;
end $$;
reset role;
delete from public.requests where id = pg_temp.u(100);
do $$ begin
  if exists (select 1 from gimmi_invites.links) then raise exception 'FAIL приглашение осталось после удаления желания'; end if;
  raise notice 'ok invites_v164';
end $$;
rollback;
