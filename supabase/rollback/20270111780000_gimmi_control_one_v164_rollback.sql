-- Откат 164.3.85 (п. 113): прежние функции не менялись, достаточно убрать общие.
drop function if exists public.gimmi_control(text, jsonb);
drop function if exists public.gimmi_ops_admin(text, jsonb);
