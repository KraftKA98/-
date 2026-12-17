-- ГИММИ 157.6 (CL2-DEV-01): PRO-оповещения и окончание PRO — задачами диспетчера базы.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/dev_v157_test.sql
\set QUIET on
begin;
do $$ declare st text; begin
  if (select count(*) from gimmi_ops_v151.tasks where name in ('hochu-pro-alerts-v157', 'hochu-pro-expiry-v157') and enabled) <> 2 then
    raise exception 'FAIL DEV-01: задачи PRO не заведены или выключены';
  end if;
  if (select every from gimmi_ops_v151.tasks where name = 'hochu-pro-alerts-v157') <> interval '15 minutes' then raise exception 'FAIL DEV-01: PRO-оповещения не раз в 15 минут'; end if;
  raise notice 'ok  DEV-01: задачи PRO в диспетчере (15 минут и сутки)';

  if has_function_privilege('anon', 'gimmi_ops_v151.task_pro_alerts_v157()', 'execute')
     or has_function_privilege('authenticated', 'gimmi_ops_v151.task_pro_alerts_v157()', 'execute')
     or has_function_privilege('authenticated', 'gimmi_ops_v151.task_pro_expiry_v157()', 'execute') then
    raise exception 'FAIL DEV-01: обёртку задачи может вызвать гость или вошедший';
  end if;
  raise notice 'ok  DEV-01: обёртки задач недоступны гостю и вошедшему';

  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000001"}', true);
  st := gimmi_ops_v151.run_task('hochu-pro-alerts-v157', now());
  if st not in ('ok', 'slow') then raise exception 'FAIL DEV-01: задача PRO-оповещений: % (%)', st, (select last_error from gimmi_ops_v151.tasks where name = 'hochu-pro-alerts-v157'); end if;
  st := gimmi_ops_v151.run_task('hochu-pro-expiry-v157', now());
  if st not in ('ok', 'slow') then raise exception 'FAIL DEV-01: задача окончания PRO: % (%)', st, (select last_error from gimmi_ops_v151.tasks where name = 'hochu-pro-expiry-v157'); end if;
  if current_setting('request.jwt.claims', true) is distinct from '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000001"}' then
    raise exception 'FAIL DEV-01: роль service_role осталась после задачи: %', current_setting('request.jwt.claims', true);
  end if;
  raise notice 'ok  DEV-01: задачи выполняются, роль service_role снимается после вызова';
end $$;
rollback;
