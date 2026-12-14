-- Откат ГИММИ 151 (CL-053), 128500: снимает задачу pg_cron диспетчера. Прежние задачи pg_cron не трогает.
-- Применять только после отката 129000 (переключения), иначе перенесённые задачи останутся без запуска.
do $$ begin
  if to_regclass('cron.job') is not null and to_regprocedure('cron.unschedule(text)') is not null then
    perform cron.unschedule('gimmi-dispatch-v151') where exists (select 1 from cron.job where jobname = 'gimmi-dispatch-v151');
  end if;
end $$;
