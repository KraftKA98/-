-- Откат 157.4.0 (gimmi_ops_v157). Индексы и таблицы журнала копий и правил сроков хранения остаются
-- (данных пользователей в них нет, удаление таблиц — только по согласованию); снимаются функция CONTROL и задача.
-- Запуск: psql -1 -v ON_ERROR_STOP=1 -f supabase/rollback/20270111140000_gimmi_ops_v157_rollback.sql
update gimmi_ops_v151.retention_rules set enabled = false;
delete from gimmi_ops_v151.tasks where name = 'gimmi-retention-v157';
drop function if exists gimmi_ops_v151.task_gimmi_retention_v157();
drop function if exists public.gimmi_ops_admin_v157(text, jsonb);
