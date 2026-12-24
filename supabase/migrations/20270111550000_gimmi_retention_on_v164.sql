-- ГИММИ 164.3.30 (аудит, п. 133): включить два готовых срока хранения.
-- Прочитанные уведомления — 90 дней, отметки просмотров желаний — 180 дней.
-- Удаление идёт задачей gimmi-retention-v157 диспетчера gimmi_ops_v151 порциями по 5 000.
-- Переписка и закрытые желания остаются выключенными: для них удаление ещё не реализовано.
update gimmi_ops_v151.retention_rules
   set enabled = true, updated_at = now()
 where key in ('notifications_read', 'wish_views') and deletes and not enabled;

insert into gimmi_v156_private.flag_log (key, enabled, actor, note)
select 'retention:' || k, true, null, 'Срок хранения включён миграцией (аудит, п. 133)'
  from unnest(array['notifications_read', 'wish_views']) k;
