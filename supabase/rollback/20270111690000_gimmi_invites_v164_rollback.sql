-- Откат 20270111690000_gimmi_invites_v164.sql: пропадут отметки об отправленных приглашениях; сами ссылки продолжат открывать желание.
do $do$
declare def text; i integer; j integer;
begin
  select pg_get_functiondef('public.gimmi_growth(text,jsonb)'::regprocedure) into def;
  i := position('    ''invites'', (select' in def); j := position('    -- Расходы видит только владелец' in def);
  if i > 0 and j > i then execute left(def, i - 1) || substr(def, j); end if;
end $do$;
CREATE OR REPLACE FUNCTION public.gimi_wish_views_v143(p_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(pg_catalog.jsonb_object_agg(q.id::text, (select count(*) from gimi_v143_private.wish_views w where w.request_id = q.id)), '{}'::jsonb)
  from public.requests q
  where q.id = any ((coalesce(p_ids, '{}'::uuid[]))[1:100]) and q.buyer_id = auth.uid()
$function$

;
drop function if exists public.gimmi_invite(text, uuid, text);
drop function if exists public.gimmi_invite_open(text);
drop schema if exists gimmi_invites cascade;
delete from gimmi_core.modules where schema_name = 'gimmi_invites';
