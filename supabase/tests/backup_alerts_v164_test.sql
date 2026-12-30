-- Аудит 994: нет копий, отдельно просроченные файлы/база, 36 часов, ограничение 24 часа, только владелец.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid(); mod_id uuid:=gen_random_uuid(); customer uuid := gen_random_uuid();
  k constant text := 'Проверь резервные копии'; message text;
begin
  if to_regprocedure('public.stand_select_offer(uuid,numeric,text)') is null then raise exception 'Только синтетическая база'; end if;
  insert into auth.users(id,email) values (owner_id,'backup-o-'||owner_id||'@test.local'),(mod_id,'backup-m-'||mod_id||'@test.local'),(customer,'backup-u-'||customer||'@test.local');
  insert into public.hochu_owners(user_id) values(owner_id);
  insert into public.hochu_admins(user_id) values(mod_id);
  delete from gimmi_ops_v151.backups;
  delete from gimmi_alerts.state where key='backup';
  if gimmi_alerts.backup_scan()<>1 then raise exception 'FAIL отсутствует первый сигнал'; end if;
  if gimmi_alerts.backup_scan()<>0 then raise exception 'FAIL дубль сигнала'; end if;
  if (select count(*) from public.notifications where recipient_id=owner_id and title=k)<>1 then raise exception 'FAIL не одна строка владельцу'; end if;
  if exists(select from public.notifications where recipient_id in (mod_id,customer) and title=k) then raise exception 'FAIL уведомление попало постороннему'; end if;
  if has_function_privilege('anon','gimmi_alerts.backup_scan()','execute') or has_function_privilege('authenticated','gimmi_alerts.backup_scan()','execute') or has_function_privilege('service_role','gimmi_alerts.backup_scan()','execute') then raise exception 'FAIL функция доступна клиенту'; end if;
  if not exists(select from gimmi_ops_v151.tasks where name='backup_alerts_daily' and fn='gimmi_alerts.backup_scan()' and enabled) then raise exception 'FAIL задачи нет'; end if;
  update gimmi_alerts.state set at=now()-interval '25 hours' where key='backup';
  insert into gimmi_ops_v151.backups(kind,made_at,ok) values ('db',now()-interval '35 hours',true),('storage',now()-interval '37 hours',true),('restore_check',now(),true);
  if gimmi_alerts.backup_scan()<>1 then raise exception 'FAIL не замечены просроченные файлы'; end if;
  select body into message from public.notifications where recipient_id=owner_id and title=k and body like '%копия файлов%' and body not like '%копия базы%' limit 1;
  if message is null then raise exception 'FAIL предупреждение не различает базу и файлы'; end if;
  if gimmi_alerts.backup_scan()<>0 then raise exception 'FAIL второе предупреждение в сутки'; end if;
  update gimmi_alerts.state set at=now()-interval '25 hours' where key='backup';
  insert into gimmi_ops_v151.backups(kind,made_at,ok) values ('storage',now(),true);
  if gimmi_alerts.backup_scan()<>0 then raise exception 'FAIL ложное предупреждение при свежих копиях'; end if;
  update gimmi_ops_v151.backups set made_at=now()-interval '37 hours' where kind='db';
  insert into gimmi_ops_v151.backups(kind,made_at,ok) values ('db',now(),false);
  -- Недавняя неудачная попытка не заменяет последнюю удачную копию.
  if gimmi_alerts.backup_scan()<>1 then raise exception 'FAIL просроченная база скрыта неудачной попыткой'; end if;
  if not exists(select from public.notifications where recipient_id=owner_id and title=k and body like '%копия базы%' and body not like '%копия файлов%') then raise exception 'FAIL нет отдельного сигнала базы'; end if;
  update gimmi_alerts.state set at=now()-interval '25 hours' where key='backup';
  update gimmi_maintenance.state set enabled=true,until_at=now()+interval '1 hour';
  if gimmi_alerts.backup_scan()<>0 then raise exception 'FAIL запись во время работ'; end if;
  update gimmi_maintenance.state set enabled=false,until_at=null;
  insert into gimmi_ops_v151.backups(kind,made_at,ok) values ('db',now(),true),('restore_check',now()+interval '1 second',false);
  if gimmi_alerts.backup_scan()<>1 then raise exception 'FAIL неудачная проверка восстановления проигнорирована'; end if;
  if not exists(select from public.notifications where recipient_id=owner_id and title=k and body like '%проверка восстановления%' and body not like '%копия базы%' and body not like '%копия файлов%') then raise exception 'FAIL нет отдельного сообщения о восстановлении'; end if;
  if (select count(*) from public.notifications where recipient_id=owner_id and title=k)<>4 then raise exception 'FAIL лишние сообщения'; end if;
  raise notice 'ok: 36 часов, база и файлы раздельно, раз в сутки, без ложной тревоги после восстановления, только владелец, без записи в режиме работ';
end $$;
rollback;
