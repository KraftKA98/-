-- Откат 20270122040100_gimmi_once: обёртки возвращаются к прежнему виду, схема с номерами отправки удаляется
-- (в ней только номера и ответы за двое суток — данных пользователей, которых нет в основных таблицах, там нет).
CREATE OR REPLACE FUNCTION public.hochu_social_v27(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_social_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_workspace_v25(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_workspace_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_service_v30(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$begin if not hochu_deletion_private.allowed() then raise exception 'Аккаунт удаляется или удалён' using errcode='42501';end if;return hochu_service_private.api(p_action,p_data);end$function$
;

CREATE OR REPLACE FUNCTION public.hochu_growth_v26(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_growth_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_guidance_v32(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_guidance_private.api(p_action,p_data)$function$
;

delete from gimmi_core.modules where schema_name = 'gimmi_once';
drop schema if exists gimmi_once cascade;
