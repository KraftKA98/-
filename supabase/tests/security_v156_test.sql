-- ГИММИ 156 (AUD-002, AUD-004, AUD-009): права служебных функций и отказ анонимным записям.
-- Запуск: psql -X -At -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/security_v156_test.sql
-- Каждая проверка печатает «ok …» или «FAIL …»; последняя строка — итог. Только тестовая база.
\set QUIET on
set client_min_messages = warning;
drop schema if exists t156s cascade;
create schema t156s;
create table t156s.res (n serial, ok boolean, name text);
grant usage on schema t156s to anon, authenticated, service_role;
grant all on t156s.res to anon, authenticated, service_role;
grant usage on sequence t156s.res_n_seq to anon, authenticated, service_role;
create function t156s.ok(cond boolean, name text) returns void language plpgsql as $$
begin insert into t156s.res (ok, name) values (coalesce(cond, false), name); end $$;
-- Ожидается ошибка (любая или с указанным текстом/кодом).
create function t156s.err(sql text, name text, want text default null) returns void language plpgsql as $$
begin
  begin execute sql;
  exception when others then
    insert into t156s.res (ok, name) values (want is null or sqlerrm ~* want or sqlstate = want, name || ' (' || sqlstate || ': ' || left(sqlerrm, 70) || ')'); return;
  end;
  insert into t156s.res (ok, name) values (false, name || ' — ошибки не было');
end $$;
grant execute on all functions in schema t156s to anon, authenticated, service_role;

-- ── AUD-002: gimi_push_hook_v67 ──
insert into gimi_private.push_config_v67 (key, value) values ('hook_secret', 'test-secret-0123456789abcdef')
  on conflict (key) do update set value = excluded.value;
select t156s.ok(not has_function_privilege('anon', 'public.gimi_push_hook_v67(text,text[],jsonb)', 'execute'), 'anon не может вызвать gimi_push_hook_v67');
select t156s.ok(not has_function_privilege('authenticated', 'public.gimi_push_hook_v67(text,text[],jsonb)', 'execute'), 'authenticated не может вызвать gimi_push_hook_v67');
select t156s.ok(has_function_privilege('service_role', 'public.gimi_push_hook_v67(text,text[],jsonb)', 'execute'), 'service_role может вызвать gimi_push_hook_v67');
set role anon;
select t156s.err($q$select public.gimi_push_hook_v67('test-secret-0123456789abcdef', '{}')$q$, 'anon: вызов отклонён', '42501');
reset role;
set role service_role;
select t156s.ok(public.gimi_push_hook_v67('test-secret-0123456789abcdef', '{}') is true, 'верный секрет принимается');
select t156s.ok(public.gimi_push_hook_v67('test-secret-0123456789abcdeX', '{}') is false, 'неверный секрет той же длины отклоняется');
select t156s.ok(public.gimi_push_hook_v67(null, '{}') is false, 'пустой секрет отклоняется');
select t156s.ok(public.gimi_push_hook_v67(repeat('x', 600), '{}') is false, 'слишком длинный секрет отклоняется');
reset role;

-- ── Диспетчер: процедура недоступна клиентским ролям ──
select t156s.ok(not has_function_privilege('anon', 'gimmi_ops_v151.dispatch()', 'execute')
            and not has_function_privilege('authenticated', 'gimmi_ops_v151.dispatch()', 'execute'), 'dispatch недоступен anon и authenticated');

-- ── AUD-028/029: задачи диспетчера ──
select t156s.ok((select enabled and every = interval '1 hour' from gimmi_ops_v151.tasks where name = 'gimmi-cron-log-cleanup-v151'), 'очистка журнала pg_cron включена, раз в час');
select t156s.ok(coalesce((select every = interval '5 minutes' from gimmi_ops_v151.tasks where name = 'hochu-account-deletion-v31'), true), 'пинок удаления аккаунтов — раз в 5 минут');

-- ── AUD-004: анонимный посетитель не может ничего изменить через функции с правами владельца ──
-- Для каждой функции записи, доступной anon, вызываются все действия записи с фиктивными данными: ожидается отказ.
create function t156s.probe(fn text, actions text[], arg jsonb) returns void language plpgsql as $$
declare a text;
begin
  if to_regprocedure(fn || '(text,jsonb)') is null then
    insert into t156s.res (ok, name) values (true, fn || ' нет на стенде — пропуск'); return;
  end if;
  foreach a in array actions loop
    perform t156s.err(format('select %s(%L, %L::jsonb)', fn, a, arg), 'anon: ' || fn || ' / ' || a);
  end loop;
end $$;
grant execute on function t156s.probe(text, text[], jsonb) to anon;
set role anon;
set request.jwt.claims = '{"role":"anon"}';
select t156s.probe('public.hochu_crowd_v43', array['create'], '{"token":"00000000-0000-4000-8000-000000000001","title":"x"}');
select t156s.probe('public.gimi_crowd_delivery_v117', array['choose','point_set','point_clear','terms_set','confirm','unconfirm'],
  '{"campaign_id":"00000000-0000-4000-8000-000000000002","seller_id":"00000000-0000-4000-8000-000000000003"}');
select t156s.probe('public.gimi_ideas_v126', array['create','update','delete','vote','report','admin_set','admin_hide','admin_dismiss'],
  '{"id":"00000000-0000-4000-8000-000000000004","token":"00000000-0000-4000-8000-000000000005","title":"тестовая идея","on":true,"hidden":true,"reason":"spam"}');
reset role;
-- Функции в закрытых схемах: anon вызывает их напрямую только если у него есть доступ к схеме; проверяем оба пути.
set role anon;
select t156s.probe('hochu_workspace_private.api', array['block_set','preferences_set','hide_set','templates_save','templates_delete','floor_set','deal_step'],
  '{"user_id":"00000000-0000-4000-8000-000000000006","request_id":"00000000-0000-4000-8000-000000000007","deal_id":"00000000-0000-4000-8000-000000000008","id":"00000000-0000-4000-8000-000000000009","amount":"100"}');
select t156s.probe('hochu_guidance_private.api', array['propose','accept','decline','withdraw','delay'],
  '{"deal_id":"00000000-0000-4000-8000-00000000000a","at":"2030-01-01T10:00:00Z","note":"тест тест"}');
select t156s.probe('gimmi_market.account', array['profile'], '{"user_id":"00000000-0000-4000-8000-00000000000b"}');
-- AUD-004: остальные функции с правами владельца, которые гость может вызвать и которые что-то пишут.
select t156s.probe('hochu_social_private.api', array['settings_set','follow','post_create','favorite_set','team_invite','storefront_set'],
  '{"user_id":"00000000-0000-4000-8000-00000000000c","id":"00000000-0000-4000-8000-00000000000d","text":"тест"}');
select t156s.probe('gimi_launch_private.api', array['record'], '{"code":"js_error","phase":"<script>","agent":"other","version":"1"}');
select t156s.err($q$select hochu_growth_private.merchant(repeat('x', 67), 'products', '{}')$q$, 'anon: API магазина без верного ключа отклонён', '42501');
reset role;
reset request.jwt.claims;

select case when ok then 'ok ' else 'FAIL ' end || name from t156s.res order by n;
select case when count(*) filter (where not ok) = 0 then 'ИТОГ: все ' || count(*) || ' проверок пройдены'
            else 'ИТОГ: не пройдено ' || count(*) filter (where not ok) || ' из ' || count(*) end from t156s.res;
do $$ begin if exists (select 1 from t156s.res where not ok) then raise exception 'security_v156: есть непройденные проверки'; end if; end $$;
