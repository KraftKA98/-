-- ГИММИ 151 (CL-053): постановка задачи pg_cron диспетчера gimmi-dispatch-v151.
-- Исправляет 121000_gimmi_ops_v151: там проверка to_regproc('cron.schedule') возвращает NULL, потому что у cron.schedule
-- несколько вариантов (перегрузка), и задача не ставилась. Здесь проверяется точная сигнатура.
-- Без pg_cron (тестовый стенд) ничего не делает. Диспетчер в теневом режиме: перенесённые задачи выключены до 129000.
-- Повторное применение безопасно: cron.schedule с тем же именем обновляет задачу.
do $$ begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null and to_regnamespace('gimmi_ops_v151') is not null then
    perform cron.schedule('gimmi-dispatch-v151', '* * * * *', 'call gimmi_ops_v151.dispatch()');
  end if;
end $$;
