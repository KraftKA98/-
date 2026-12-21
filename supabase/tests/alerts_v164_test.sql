-- ГИММИ 164.3.6 (аудит, п. 134): оповещения владельца о событиях безопасности.
do $$
declare ow uuid := gen_random_uuid(); ad uuid := gen_random_uuid(); bad uuid := gen_random_uuid(); n integer; t integer;
  cnt constant text := 'select count(*) from public.notifications where recipient_id = $1 and title = $2';
begin
  insert into auth.users (id, email, created_at) values (ow, 'al-o-' || ow || '@example.test', now() - interval '2 days'),
    (ad, 'al-a-' || ad || '@example.test', now() - interval '2 days'), (bad, 'al-b-' || bad || '@example.test', now() - interval '2 days');
  insert into public.hochu_owners (user_id) values (ow);
  delete from gimmi_alerts.state;

  t := gimmi_alerts.scan();
  if t <> 0 then raise exception 'FAIL первый запуск должен только запомнить состояние, сообщил %', t; end if;
  t := gimmi_alerts.scan();
  if t <> 0 then raise exception 'FAIL без событий сигналов быть не должно, сообщил %', t; end if;

  -- назначен администратор
  insert into public.hochu_admins (user_id) values (ad);
  t := gimmi_alerts.scan();
  execute cnt into n using ow, 'Изменился состав администраторов';
  if n <> 1 then raise exception 'FAIL нет уведомления о назначении администратора (%)', n; end if;
  t := gimmi_alerts.scan();
  execute cnt into n using ow, 'Изменился состав администраторов';
  if n <> 1 then raise exception 'FAIL повторный сигнал о том же составе'; end if;

  -- переключатель: чужое изменение — сообщаем, своё — нет
  insert into gimmi_v156_private.flag_log (key, enabled, actor, at) values ('alerts_test_flag', true, ad, clock_timestamp());
  insert into gimmi_v156_private.flag_log (key, enabled, actor, at) values ('alerts_own_flag', false, ow, clock_timestamp());
  t := gimmi_alerts.scan();
  execute cnt into n using ow, 'Изменён переключатель';
  if n <> 1 then raise exception 'FAIL уведомлений о переключателе %, ожидалось 1', n; end if;

  -- блокировка
  insert into public.hochu_suspensions (user_id, reason, created_at) values (bad, 'Проверка оповещения', clock_timestamp());
  t := gimmi_alerts.scan();
  execute cnt into n using ow, 'Заблокирован пользователь';
  if n <> 1 then raise exception 'FAIL нет уведомления о блокировке'; end if;

  -- недельная сводка
  update gimmi_alerts.state set at = now() - interval '8 days' where key = 'weekly';
  t := gimmi_alerts.scan();
  execute cnt into n using ow, 'Сводка безопасности за неделю';
  if n <> 1 then raise exception 'FAIL нет недельной сводки'; end if;

  if has_function_privilege('authenticated', 'gimmi_alerts.scan()', 'execute') or has_function_privilege('anon', 'gimmi_alerts.scan()', 'execute') then raise exception 'FAIL scan доступна пользователю'; end if;
  if has_table_privilege('authenticated', 'gimmi_alerts.state', 'select') then raise exception 'FAIL состояние читается пользователем'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL deletion_gaps не пуст'; end if;
  delete from gimmi_v156_private.flag_log where key in ('alerts_test_flag', 'alerts_own_flag');
  delete from auth.users where id in (ow, ad, bad);
  delete from gimmi_alerts.state;
  raise notice 'ok alerts_v164';
end $$;
