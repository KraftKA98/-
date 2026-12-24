-- Откат п. 242: сводка дохода и затрат убирается вместе с введёнными затратами.
drop function if exists public.gimmi_money(text, jsonb);
drop table if exists gimmi_money.costs;
delete from gimmi_core.modules where schema_name = 'gimmi_money';
drop schema if exists gimmi_money;
