-- Откат 20270111670000_gimmi_growth_v164.sql: пропадут накопленные суммы шагов и введённые расходы на рекламу.
-- Перед откатом на рабочей базе сохрани их: select * from gimmi_growth.steps; select * from gimmi_growth.ad_costs;
drop function if exists public.gimmi_step(text[], text, text, text, text, text);
drop function if exists public.gimmi_growth(text, jsonb);
drop function if exists public.gimmi_growth_cost(text, text, text, numeric);
drop schema if exists gimmi_growth cascade;
delete from gimmi_core.modules where schema_name = 'gimmi_growth';
