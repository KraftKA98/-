-- Откат ГИММИ 151 (CL-053): диспетчер фоновых задач. Удаляет только свои объекты (схему gimmi_ops_v151, RPC админки
-- и задачу pg_cron gimmi-dispatch-v151). Прежние задачи pg_cron не трогает.
-- ВНИМАНИЕ: сначала откатите 20270107129000 (переключение) и миграции других потоков, зарегистрировавшие свои задачи,
-- иначе их задачи перестанут выполняться. Пока есть переключённые задачи, откат прерывается.
do $$ begin
  if to_regclass('gimmi_ops_v151.switches') is not null and exists (select 1 from gimmi_ops_v151.switches) then
    raise exception 'Сначала выполните откат 20270107129000_gimmi_ops_switch_v151_rollback.sql';
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('cron.job') is not null then
    perform cron.unschedule('gimmi-dispatch-v151') where exists (select 1 from cron.job where jobname = 'gimmi-dispatch-v151');
  end if;
end $$;
drop function if exists public.gimmi_ops_admin_v151(text, jsonb);
drop schema if exists gimmi_ops_v151 cascade;
