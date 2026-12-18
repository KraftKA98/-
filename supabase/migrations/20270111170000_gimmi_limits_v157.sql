-- ГИММИ 157.9 (CL2-ADM-07): бережём лимиты бесплатного тарифа.
-- 1) Журнал pg_cron хранится 3 дня вместо 7 — он занимал около половины базы.
-- 2) Функция удаления аккаунтов вызывается через pg_net только когда в очереди есть незавершённая заявка:
--    раньше каждые 5 минут уходил запрос к функции даже при пустой очереди.
-- Откат: supabase/rollback/20270111170000_gimmi_limits_v157_rollback.sql

create or replace function gimmi_ops_v151.cron_log_cleanup()
returns int language plpgsql set search_path = '' as $$
declare n int := 0;
begin
  if pg_catalog.to_regclass('cron.job_run_details') is null then return 0; end if;
  execute 'delete from cron.job_run_details where ctid = any(array(select ctid from cron.job_run_details '
       || 'where end_time < now() - interval ''3 days'' limit 50000))';
  get diagnostics n = row_count;
  return n;
end $$;

update gimmi_ops_v151.tasks
   set description = 'Журнал pg_cron: удаление записей старше 3 дней порциями по 50 000 (3 дня с 157.9, CL2-ADM-07)'
 where name = 'gimmi-cron-log-cleanup-v151';

create or replace function gimmi_ops_v151.task_hochu_account_deletion_v31()
returns void language sql set search_path to 'public', 'extensions' as $f$
  select net.http_post(url:='https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/hochu-delete-account-v31',
                       headers:='{"Content-Type":"application/json"}'::jsonb, body:='{"op":"tick"}'::jsonb)
   where exists (select 1 from hochu_deletion_private.jobs where stage <> 'done');
$f$;
revoke all on function gimmi_ops_v151.task_hochu_account_deletion_v31() from public;

update gimmi_ops_v151.tasks
   set description = 'Удаление аккаунтов: пинок серверной функции, только если в очереди есть заявка (CL2-ADM-07)'
 where name = 'hochu-account-deletion-v31';
