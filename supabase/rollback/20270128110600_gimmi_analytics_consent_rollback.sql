-- Откат 20270128110600_gimmi_analytics_consent.sql. Записи «analytics» остаются в журнале (это доказательство согласия),
-- поэтому прежние ограничения возвращаются без проверки уже записанных строк.
set lock_timeout = '5s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.patch('public.gimmi_consent_revoke()', E'  perform gimmi_v157_private.gimmi_analytics_off(v);  -- п. 729: вместе с согласием уходит и источник перехода\n', '');
select pg_temp.patch('public.gimi_data_export_v144()',
  'coalesce(dr.title, case c.doc when ''analytics'' then ''Разрешение на необязательную аналитику (Политика, раздел 9)'' else c.doc end)', 'coalesce(dr.title, c.doc)');
select pg_temp.patch('public.gimi_data_export_v144()', ' when ''cookie'' then ''выбор в настройках cookie''', '');
drop function if exists public.gimmi_utm_attach_v156(text, text, text, text, timestamptz, date, timestamptz);
CREATE OR REPLACE FUNCTION public.gimmi_utm_attach_v156(p_source text DEFAULT NULL::text, p_medium text DEFAULT NULL::text, p_campaign text DEFAULT NULL::text, p_ref text DEFAULT NULL::text, p_first_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_me uuid := auth.uid(); s record; v_created timestamptz; v_first timestamptz;
begin
  if v_me is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if not gimmi_v156_private.flag('utm_sources') then return jsonb_build_object('saved', false); end if;
  select u.created_at into v_created from auth.users u where u.id = v_me;
  v_first := least(coalesce(p_first_at, now()), now());
  -- Источник относится к пользователю, только если первый визит был до регистрации (с запасом в сутки на часы устройства).
  -- Давний пользователь, впервые зашедший с нового устройства по метке, к источнику не относится.
  if v_created is null or v_created < v_first - interval '1 day' then return jsonb_build_object('saved', false); end if;
  select * into s from gimmi_v156_private.source_of(p_source, p_medium, p_campaign, p_ref);
  insert into gimmi_v156_private.user_sources (user_id, source, medium, campaign, ref_domain, first_visit_at)
  values (v_me, s.source, s.medium, s.campaign, s.ref_domain, v_first)
  on conflict (user_id) do nothing;
  return jsonb_build_object('saved', found);
end $function$

;
revoke all on function public.gimmi_utm_attach_v156(text, text, text, text, timestamptz) from public, anon;
grant execute on function public.gimmi_utm_attach_v156(text, text, text, text, timestamptz) to authenticated;
drop function if exists public.gimmi_analytics_revoke();
drop function if exists gimmi_v157_private.gimmi_analytics_off(uuid);
alter table gimmi_v157_private.consents drop constraint consents_doc_check,
  add constraint consents_doc_check check (doc in ('terms', 'rules', 'consent', 'privacy', 'publicity')) not valid;
alter table gimmi_v157_private.consents drop constraint consents_source_check,
  add constraint consents_source_check check (source in ('email', 'phone', 'vk', 'yandex', 'prompt', 'profile')) not valid;
