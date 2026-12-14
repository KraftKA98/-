-- Откат ГИММИ 151 (CL-053), переключение: задачи pg_cron, выключенные миграцией 129000, снова включаются
-- (cron.alter_job active := true), а их двойники в диспетчере выключаются. Порядок внутри одной транзакции:
-- сначала выключаем в диспетчере, затем включаем pg_cron — двойного запуска нет.
do $rollback$
declare r record;
  v_cron boolean := to_regprocedure('cron.alter_job(bigint,text,text,text,text,boolean)') is not null;
begin
  if to_regclass('gimmi_ops_v151.switches') is null then return; end if;
  for r in select s.task, s.jobid from gimmi_ops_v151.switches s order by s.task loop
    update gimmi_ops_v151.tasks set enabled = false, updated_at = now() where name = r.task;
    if v_cron and r.jobid is not null then
      execute 'select cron.alter_job(job_id := $1, active := true)' using r.jobid;
    end if;
    delete from gimmi_ops_v151.switches where task = r.task;
  end loop;
end $rollback$;
