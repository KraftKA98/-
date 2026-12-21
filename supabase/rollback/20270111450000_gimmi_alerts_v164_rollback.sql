-- Откат п. 134: оповещения владельца о событиях безопасности.
delete from gimmi_ops_v151.tasks where name = 'security_alerts_v164';
drop schema if exists gimmi_alerts cascade;
delete from gimmi_core.modules where schema_name = 'gimmi_alerts';
