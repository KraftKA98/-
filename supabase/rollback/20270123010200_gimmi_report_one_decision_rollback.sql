-- Откат 20270123010200_gimmi_report_one_decision.sql (новый аудит, п. 486): прежние функции решения по жалобам. Решения и записи журнала остаются.
CREATE OR REPLACE FUNCTION public.hochu_admin_action_v10(p_action text, p_target uuid, p_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_admin uuid := auth.uid(); v_reason text := pg_catalog.btrim(coalesce(p_reason, ''));
begin
  if v_admin is null or not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  if p_target is null then raise exception 'Не указана цель действия' using errcode = '22023'; end if;
  if p_action = 'hide_request' then
    if char_length(v_reason) < 8 or char_length(v_reason) > 500 then raise exception 'Укажи причину скрытия (8–500 символов)' using errcode = '22023'; end if;
    perform gimmi_moderation.apply('request', p_target, true, null, v_reason);
  elsif p_action = 'show_request' then
    perform gimmi_moderation.apply('request', p_target, false, null, pg_catalog.left(v_reason, 500));
  elsif p_action = 'suspend_user' then
    if exists (select 1 from public.hochu_admins where user_id = p_target) then raise exception 'Нельзя заблокировать администратора'; end if;
    perform gimmi_moderation.apply('user', p_target, true, null, pg_catalog.left(coalesce(nullif(v_reason, ''), 'Нарушение правил платформы'), 500));
  elsif p_action = 'unsuspend_user' then
    perform gimmi_moderation.apply('user', p_target, false, null, '');
  elsif p_action in ('resolve_report', 'dismiss_report') then
    update public.hochu_reports set status = case p_action when 'resolve_report' then 'resolved' else 'dismissed' end, reviewed_at = now()
     where id = p_target and status is distinct from case p_action when 'resolve_report' then 'resolved' else 'dismissed' end;
    if not found then raise exception '%', case p_action when 'resolve_report' then 'Жалоба не найдена или уже рассмотрена' else 'Жалоба не найдена или уже отклонена' end; end if;
    insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details) values (v_admin, p_action, p_target, '{}'::jsonb);
  else
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.gimmi_moderate(p_kind text, p_target uuid, p_hide boolean, p_rule text DEFAULT NULL::text, p_reason text DEFAULT ''::text, p_path text DEFAULT NULL::text, p_report uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_reason text := pg_catalog.btrim(coalesce(p_reason, '')); v_closed integer := 0;
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  if p_hide then
    if not exists (select 1 from gimmi_moderation.rules r where r.code = p_rule) then raise exception 'Выбери нарушенный пункт правил' using errcode = '22023'; end if;
    if char_length(v_reason) < 8 then raise exception 'Поясни решение (8–500 символов) — пояснение увидит автор' using errcode = '22023'; end if;
  end if;
  perform gimmi_moderation.apply(p_kind, p_target, p_hide, case when p_hide then p_rule end, v_reason, p_path);
  if p_hide and p_report is not null then
    -- Жалоба и другие открытые жалобы на то же самое решены этой мерой.
    update public.hochu_reports t set status = 'resolved', reviewed_at = now()
      from public.hochu_reports s where s.id = p_report and t.target_type = s.target_type and t.target_id = s.target_id and t.status = 'new';
    get diagnostics v_closed = row_count;
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'closed', v_closed);
end $function$;

CREATE OR REPLACE FUNCTION public.gimmi_report_hide_close_v158(p_report uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_target uuid; v_type text; v_status text;
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then
    raise exception 'Доступ запрещён' using errcode = '42501';
  end if;
  select target_id, target_type, status into v_target, v_type, v_status from public.hochu_reports where id = p_report;
  if v_target is null then raise exception 'Жалоба не найдена'; end if;
  if v_type <> 'request' then raise exception 'Скрыть можно только желание'; end if;
  -- Если желание уже скрыто, жалоба просто закрывается.
  if exists (select 1 from public.requests where id = v_target and is_hidden is distinct from true) then
    perform public.hochu_admin_action_v10('hide_request', v_target, p_reason);
  end if;
  if v_status = 'new' then
    perform public.hochu_admin_action_v10('resolve_report', p_report, '');
  end if;
  -- Другие открытые жалобы на то же желание решены тем же действием.
  update public.hochu_reports set status = 'resolved', reviewed_at = now()
   where target_type = 'request' and target_id = v_target and status = 'new';
end $function$;

drop function if exists gimmi_moderation.report_open(uuid, boolean);
drop function if exists gimmi_moderation.report_close(text, uuid, text);
drop function if exists gimmi_moderation.hidden_by_staff(text, uuid);
