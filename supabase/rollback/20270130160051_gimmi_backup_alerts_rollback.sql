-- Откат фоновой функции; уже доставленные уведомления и отметка времени остаются.
delete from gimmi_ops_v151.tasks where name='backup_alerts_daily';
drop function if exists gimmi_alerts.backup_scan();
