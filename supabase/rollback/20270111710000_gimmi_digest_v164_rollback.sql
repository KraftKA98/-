-- Откат 20270111710000_gimmi_digest_v164.sql: сводки больше не уходят, отметки о них удаляются; сами уведомления остаются.
do $do$
declare def text; i integer; j integer;
begin
  select pg_get_functiondef('public.gimmi_growth(text,jsonb)'::regprocedure) into def;
  i := position('    ''digest'', (select' in def); j := position('    -- Расходы видит только владелец' in def);
  if i > 0 and j > i then execute left(def, i - 1) || substr(def, j); end if;
end $do$;
delete from gimmi_ops_v151.tasks where name = 'gimmi-digest';
drop function if exists public.gimmi_push_prefs(text, boolean, boolean);
CREATE OR REPLACE FUNCTION public.gimmi_push_prefs(p_tz text DEFAULT NULL::text, p_quiet boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_tz text; r gimmi_push.prefs;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if p_tz is not null and char_length(p_tz) <= 64 then
    select name into v_tz from pg_catalog.pg_timezone_names where name = p_tz;
  end if;
  insert into gimmi_push.prefs (user_id, tz, quiet) values (v_uid, coalesce(v_tz, 'Europe/Moscow'), coalesce(p_quiet, true))
  on conflict (user_id) do update set tz = coalesce(v_tz, gimmi_push.prefs.tz), quiet = coalesce(p_quiet, gimmi_push.prefs.quiet), updated_at = now()
  returning * into r;
  return jsonb_build_object('tz', r.tz, 'quiet', r.quiet);
end $function$;
revoke all on function public.gimmi_push_prefs(text, boolean) from public, anon;
grant execute on function public.gimmi_push_prefs(text, boolean) to authenticated;
alter table gimmi_push.prefs drop column if exists weekly;
drop schema if exists gimmi_digest cascade;
delete from gimmi_core.modules where schema_name = 'gimmi_digest';
