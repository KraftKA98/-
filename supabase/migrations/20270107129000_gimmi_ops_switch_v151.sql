-- ГИММИ 151 (CL-053): переключение перенесённых задач pg_cron на диспетчер gimmi_ops_v151. Применяется ПОСЛЕДНЕЙ.
-- Для каждой перенесённой задачи (tasks.source_cron):
--   * если pg_cron есть: задача pg_cron с этим именем ВЫКЛЮЧАЕТСЯ cron.alter_job(jobid, active := false) — не удаляется,
--     поэтому откат возвращает её одной командой; затем tasks.enabled = true. Переключение записывается в switches.
--     Если команда задачи в cron.job отличается от перенесённой (её успели изменить) — задача НЕ переключается
--     (остаётся в pg_cron), выводится предупреждение. Если задачи pg_cron с таким именем нет — тоже не переключается.
--   * если pg_cron нет (тестовый стенд): дублировать нечего — задача просто включается в диспетчере.
-- Следующий запуск ставится в ближайший слот прежнего расписания (без немедленного «догоняющего» запуска).
-- Без запущенного диспетчера (задача gimmi-dispatch-v151) переключение не выполняется, чтобы задачи не остановились.
do $switch$
declare
  r record; j record;
  v_cron boolean := to_regprocedure('cron.alter_job(bigint,text,text,text,text,boolean)') is not null
                    and to_regclass('cron.job') is not null;
  v_dispatch boolean;
begin
  if to_regclass('gimmi_ops_v151.tasks') is null then
    raise exception 'Сначала примените 20270107121000_gimmi_ops_v151.sql';
  end if;
  if v_cron then
    execute $q$select exists (select 1 from cron.job where jobname = 'gimmi-dispatch-v151' and active
                and command = 'call gimmi_ops_v151.dispatch()')$q$ into v_dispatch;
    if not v_dispatch then
      raise exception 'Задача pg_cron gimmi-dispatch-v151 не найдена или выключена — переключение отменено';
    end if;
  end if;
  for r in select * from gimmi_ops_v151.tasks t
           where t.source_cron is not null and not exists (select 1 from gimmi_ops_v151.switches s where s.task = t.name)
           order by t.name loop
    if v_cron then
      execute 'select jobid, command, active from cron.job where jobname = $1' into j using r.source_cron;
      if j.jobid is null then
        raise warning 'gimmi_ops_v151: задачи pg_cron «%» нет — не переключаю', r.source_cron;
        continue;
      end if;
      if j.command is distinct from r.source_command then
        raise warning 'gimmi_ops_v151: команда задачи pg_cron «%» изменилась после переноса — не переключаю', r.source_cron;
        continue;
      end if;
      execute 'select cron.alter_job(job_id := $1, active := false)' using j.jobid;
      insert into gimmi_ops_v151.switches (task, jobid) values (r.name, j.jobid);
    else
      insert into gimmi_ops_v151.switches (task, jobid) values (r.name, null);
    end if;
    update gimmi_ops_v151.tasks set enabled = true, fail_count = 0, updated_at = now(),
      next_run_at = gimmi_ops_v151.next_slot(anchor_at, every, now())
    where name = r.name;
  end loop;
end $switch$;
