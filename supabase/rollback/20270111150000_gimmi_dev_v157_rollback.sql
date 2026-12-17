-- Откат 20270111150000_gimmi_dev_v157.sql: задачи PRO-оповещений снимаются с диспетчера.
-- После отката вернуть расписания в .github/workflows/hochu-pro-alerts-v192.yml и hochu-pro-expiry-v193.yml.
delete from gimmi_ops_v151.tasks where name in ('hochu-pro-alerts-v157', 'hochu-pro-expiry-v157');
drop function if exists gimmi_ops_v151.task_pro_alerts_v157();
drop function if exists gimmi_ops_v151.task_pro_expiry_v157();
