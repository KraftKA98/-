-- ГИММИ 157.4.0 (CL2-DB-01, CL2-DB-02, CL2-DB-06): журнал копий, сроки хранения, индексы внешних ключей.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/ops_v157_test.sql
\set QUIET on
begin;
do $$ declare o uuid; a uuid; u uuid; r uuid; n bigint; j jsonb; ok boolean; begin
  insert into auth.users (email) values ('o-ops157@test.local') returning id into o;
  insert into auth.users (email) values ('a-ops157@test.local') returning id into a;
  insert into auth.users (email) values ('u-ops157@test.local') returning id into u;
  insert into public.profiles (id, display_name) values (o, 'O'), (a, 'A'), (u, 'U') on conflict (id) do nothing;
  insert into public.hochu_owners (user_id) values (o);
  insert into public.hochu_admins (user_id) values (a);

  -- DB-06: у внешних ключей gimmi_v156_private есть индексы.
  select count(*) into n from pg_constraint c
   where c.contype = 'f' and c.connamespace = 'gimmi_v156_private'::regnamespace
     and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1]);
  if n <> 0 then raise exception 'FAIL DB-06: внешних ключей без индекса: %', n; end if;
  raise notice 'ok  DB-06: внешние ключи gimmi_v156_private с индексами';

  -- DB-02: правила без реализованного удаления выключены; выключенное правило только считает.
  -- С 164.3.30 (аудит, п. 133) уведомления и просмотры включены миграцией — на время проверки выключаем.
  if exists (select 1 from gimmi_ops_v151.retention_rules where enabled and not deletes) then raise exception 'FAIL DB-02: включено правило без удаления'; end if;
  update gimmi_ops_v151.retention_rules set enabled = false;
  insert into public.notifications (recipient_id, title, body, read_at, created_at) values
    (u, 'старое прочитанное', 'x', now() - interval '100 days', now() - interval '120 days'),
    (u, 'старое непрочитанное', 'x', null, now() - interval '120 days'),
    (u, 'свежее прочитанное', 'x', now() - interval '5 days', now() - interval '6 days');
  perform gimmi_ops_v151.task_gimmi_retention_v157();
  if (select candidates from gimmi_ops_v151.retention_rules where key = 'notifications_read') < 1 then raise exception 'FAIL DB-02: кандидат не посчитан'; end if;
  if not exists (select 1 from public.notifications where recipient_id = u and title = 'старое прочитанное') then raise exception 'FAIL DB-02: удалено при выключенном правиле'; end if;
  raise notice 'ok  DB-02: выключенное правило только считает';

  -- Включить может только владелец; правило «только подсчёт» включить нельзя.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  j := public.gimmi_ops_admin('state');
  if (j ->> 'can_manage')::boolean then raise exception 'FAIL: администратор может менять сроки'; end if;
  begin perform public.gimmi_ops_admin('rule', '{"key":"notifications_read","enabled":true}'); ok := false; exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'FAIL: администратор включил правило'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  begin perform public.gimmi_ops_admin('state'); ok := false; exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'FAIL: обычный пользователь видит сводку'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  -- 164.3.88 (аудит, п. 192): удаление готово у всех правил, но сроки желаний и переписки ждут новой Политики.
  begin perform public.gimmi_ops_admin('rule', '{"key":"requests_closed","enabled":true}'); ok := false; exception when others then ok := sqlerrm like 'Сначала новая редакция Политики%'; end;
  if not ok then raise exception 'FAIL: срок хранения желаний включён до новой Политики'; end if;
  update gimmi_ops_v151.retention_rules set deletes = false, needs_edition = false where key = 'requests_closed';
  begin perform public.gimmi_ops_admin('rule', '{"key":"requests_closed","enabled":true}'); ok := false; exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'FAIL: включено правило без удаления'; end if;
  perform public.gimmi_ops_admin('rule', '{"key":"notifications_read","enabled":true}');
  perform gimmi_ops_v151.task_gimmi_retention_v157();
  if exists (select 1 from public.notifications where recipient_id = u and title = 'старое прочитанное') then raise exception 'FAIL DB-02: старое прочитанное не удалено'; end if;
  if (select count(*) from public.notifications where recipient_id = u and title in ('старое непрочитанное', 'свежее прочитанное')) <> 2 then raise exception 'FAIL DB-02: удалено лишнее'; end if;
  if not exists (select 1 from gimmi_v156_private.flag_log where key = 'retention:notifications_read' and actor = o) then raise exception 'FAIL: включение не в журнале'; end if;
  update gimmi_ops_v151.retention_rules set enabled = true where key in ('notifications_read', 'wish_views');
  raise notice 'ok  DB-02: включает только владелец, удаляется только старое прочитанное, запись в журнале';

  -- DB-01: журнал копий в сводке; таблица закрыта для клиентов.
  insert into gimmi_ops_v151.backups (kind, bytes, sha256, run_id) values ('db', 12345, repeat('a', 64), '1');
  j := public.gimmi_ops_admin('state');
  if (j -> 'last_db' ->> 'bytes')::bigint <> 12345 then raise exception 'FAIL DB-01: нет последней копии в сводке'; end if;
  set local role authenticated;
  begin perform 1 from gimmi_ops_v151.backups; ok := false; exception when insufficient_privilege then ok := true; end;
  reset role;
  if not ok then raise exception 'FAIL DB-01: журнал копий читается напрямую'; end if;
  raise notice 'ok  DB-01: последняя копия в сводке CONTROL, журнал закрыт';
end $$;
rollback;
