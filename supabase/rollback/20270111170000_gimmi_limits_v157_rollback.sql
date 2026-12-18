-- Откат 20270111170000_gimmi_limits_v157.sql: журнал pg_cron — 7 дней, функция удаления аккаунтов — каждый проход.
create or replace function gimmi_ops_v151.cron_log_cleanup()
returns int language plpgsql set search_path = '' as $$
declare n int := 0;
begin
  if pg_catalog.to_regclass('cron.job_run_details') is null then return 0; end if;
  execute 'delete from cron.job_run_details where ctid = any(array(select ctid from cron.job_run_details '
       || 'where end_time < now() - interval ''7 days'' limit 50000))';
  get diagnostics n = row_count;
  return n;
end $$;
update gimmi_ops_v151.tasks
   set description = 'Журнал pg_cron: удаление записей старше 7 дней порциями по 50 000 (включено в 156, AUD-028)'
 where name = 'gimmi-cron-log-cleanup-v151';
create or replace function gimmi_ops_v151.task_hochu_account_deletion_v31()
returns void language sql set search_path to 'public', 'extensions' as $f$select net.http_post(url:='https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/hochu-delete-account-v31',headers:='{"Content-Type":"application/json"}'::jsonb,body:='{"op":"tick"}'::jsonb);$f$;
revoke all on function gimmi_ops_v151.task_hochu_account_deletion_v31() from public;
update gimmi_ops_v151.tasks
   set description = 'Удаление аккаунтов: пинок серверной функции (асинхронный запрос pg_net)'
 where name = 'hochu-account-deletion-v31';
