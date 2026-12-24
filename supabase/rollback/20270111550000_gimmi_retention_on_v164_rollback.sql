-- Откат 164.3.30 (п. 133): снова выключить сроки хранения уведомлений и просмотров.
-- Уже удалённые по сроку записи не восстанавливаются.
update gimmi_ops_v151.retention_rules
   set enabled = false, updated_at = now()
 where key in ('notifications_read', 'wish_views');

insert into gimmi_v156_private.flag_log (key, enabled, actor, note)
select 'retention:' || k, false, null, 'Срок хранения выключен откатом (аудит, п. 133)'
  from unnest(array['notifications_read', 'wish_views']) k;
