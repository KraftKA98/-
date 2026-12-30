-- Аудит 994: о просроченной копии сообщаем владельцам не чаще раза в сутки.
-- Старый CONTROL/API сохраняется; никаких новых таблиц, прав клиентов или внешних получателей.
create or replace function gimmi_alerts.backup_scan()
returns integer language plpgsql security definer set search_path = '' as $fn$
declare
  v_now constant timestamptz := clock_timestamp();
  v_db timestamptz;
  v_files timestamptz;
  v_restore_at timestamptz;
  v_restore_ok boolean;
  v_last timestamptz;
  v_problem text[] := array[]::text[];
begin
  -- Диспетчер в режиме работ остановлен. Дополнительная проверка не даёт выполнить
  -- новую задачу даже если миграция зарегистрировала её во время остановки.
  if exists(select from gimmi_maintenance.state where enabled) then return 0; end if;
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('gimmi_alerts.backup_scan',0)) then return 0; end if;
  if not exists(select from public.hochu_owners) then return 0; end if;
  select made_at into v_db from gimmi_ops_v151.backups where kind='db' and ok order by made_at desc,id desc limit 1;
  select made_at into v_files from gimmi_ops_v151.backups where kind='storage' and ok order by made_at desc,id desc limit 1;
  select made_at,ok into v_restore_at,v_restore_ok from gimmi_ops_v151.backups where kind='restore_check' order by made_at desc,id desc limit 1;
  if v_db is null or v_db < v_now - interval '36 hours' then v_problem := array_append(v_problem,'копия базы'); end if;
  if v_files is null or v_files < v_now - interval '36 hours' then v_problem := array_append(v_problem,'копия файлов'); end if;
  if v_restore_ok is distinct from true or v_restore_at < v_now - interval '36 hours' then v_problem := array_append(v_problem,'проверка восстановления'); end if;
  if cardinality(v_problem)=0 then return 0; end if;
  select at into v_last from gimmi_alerts.state where key='backup';
  if v_last is not null and v_last > v_now - interval '1 day' then return 0; end if;
  perform gimmi_alerts.tell('Проверь резервные копии',
    'Нет успешного результата за 36 часов или проверка завершилась ошибкой: ' || array_to_string(v_problem,', ') ||
    '. Открой CONTROL → Здоровье → Резервные копии и GitHub → Actions → Backup weekly v156. Секреты добавляет владелец, их значения не отправляй в чат.');
  insert into gimmi_alerts.state(key,at) values('backup',v_now)
  on conflict(key) do update set at=excluded.at;
  return 1;
end $fn$;
revoke all on function gimmi_alerts.backup_scan() from public,anon,authenticated,service_role;

insert into gimmi_ops_v151.tasks(name,fn,every,priority,description)
values('backup_alerts_daily','gimmi_alerts.backup_scan()',interval '10 minutes',70,
       'Резервные копии: проверка каждые 10 минут, сигнал владельцу о просрочке 36 часов не чаще раза в сутки')
on conflict(name) do nothing;
-- После всей партии перепроверяем ограждения всех прикладных таблиц.
select gimmi_maintenance.install();
