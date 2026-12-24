-- Откат 164.3.66 (п. 114): снимок аккаунта. Сайт сам вернётся к отдельным запросам (функции нет — прежний путь).
drop function if exists public.gimmi_account_snapshot();
drop function if exists public.gimmi_live_scope();
