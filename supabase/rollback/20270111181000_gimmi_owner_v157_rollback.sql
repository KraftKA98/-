-- Откат 20270111181000_gimmi_owner_v157: убирает счётчик лимитов, задачу сверки и пилотную нишу.
drop function if exists public.gimmi_owner_v157(text, jsonb);
delete from gimmi_ops_v151.tasks where name = 'gimmi-limits-v157';
delete from gimmi_ops_v151.alerts where key in ('limits-db-v157', 'limits-storage-v157');
drop schema if exists gimmi_own157_private cascade;
