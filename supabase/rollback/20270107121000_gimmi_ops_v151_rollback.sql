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
-- Данные не удаляются: схема gimmi_ops_v151 переименовывается в архивную (gimmi_ops_v151_archive_<дата>), доступ клиентов к ней закрыт.
-- Повторное применение миграции создаст новую пустую схему; данные остаются в архиве до решения владельца.
do $$ declare a text := 'gimmi_ops_v151_archive_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS'); begin
  if exists (select 1 from pg_namespace where nspname = 'gimmi_ops_v151') then
    execute pg_catalog.format('alter schema %I rename to %I', 'gimmi_ops_v151', a);
    execute pg_catalog.format('revoke all on schema %I from public, anon, authenticated', a);
  end if;
end $$;
