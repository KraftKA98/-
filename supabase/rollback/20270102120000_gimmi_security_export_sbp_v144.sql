-- Откат Гимми 144: вернуть прежние обёртки тарифов и телефона, убрать проверку уровня входа, выгрузку данных и способ оплаты.
-- Включённая у пользователей двухфакторная защита остаётся в Supabase Auth (вход с кодом продолжит запрашиваться только интерфейсом v144).
create or replace function public.hochu_tariff_v35(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language sql set search_path = '' as $$select hochu_guidance_private.tariff_api(p_action,p_data)$$;
create or replace function public.hochu_phone_v39(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language sql set search_path = '' as $$select hochu_calls_private.phone_api_v39(p_action,p_data)$$;
drop function if exists public.gimi_data_export_v144();
drop function if exists public.gimi_mfa_status_v144();
drop function if exists public.gimi_pay_method_v144(uuid, text);
drop function if exists gimi_v144_private.clean(jsonb);
drop function if exists gimi_v144_private.require_aal2();
drop function if exists gimi_v144_private.mfa_enabled(uuid);
drop table if exists gimi_v144_private.export_log;
drop schema if exists gimi_v144_private;
alter table hochu_guidance_private.tariff_orders drop column if exists pay_method_v144;
