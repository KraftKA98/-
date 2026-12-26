-- Новый аудит, п. 486: два модератора — одно решение по жалобе.
-- 1. Решить можно только открытую жалобу. Второй модератор получает «Уже рассмотрел другой модератор: принята, 14:05 по Москве»,
--    и ничего не меняется — в том числе желание не скрывается, если жалобу уже решили.
-- 2. Передумать — отдельное действие reopen_report с причиной: жалоба снова открыта, прежнее решение и причина — в журнале.
-- 3. Мера и решение по жалобе — одно действие; отклонить жалобу, пока публикация скрыта модератором, нельзя.
-- Кто решил, берётся из журнала модерации: в саму жалобу номер модератора не пишется — её строку читает заявитель.
-- Прежние подписи функций и права не меняются. Откат: supabase/rollback/20270123010200_gimmi_report_one_decision_rollback.sql

-- Открытая жалоба под блокировкой. Все жалобы на тот же материал блокируются в одном порядке: два модератора,
-- решающие соседние жалобы, ждут друг друга, а не мешают. p_own — своё же решение «принята» не мешает следующей мере по ней.
create or replace function gimmi_moderation.report_open(p_report uuid, p_own boolean default false)
returns public.hochu_reports language plpgsql security definer set search_path = '' as $function$
declare v public.hochu_reports; v_by uuid; v_at timestamp;
begin
  select * into v from public.hochu_reports where id = p_report;
  if v.id is null then raise exception 'Жалоба не найдена' using errcode = 'P0002'; end if;
  perform 1 from public.hochu_reports t where t.target_type = v.target_type and t.target_id = v.target_id order by t.id for update;
  select * into v from public.hochu_reports where id = p_report;
  if v.id is null then raise exception 'Жалоба не найдена' using errcode = 'P0002'; end if;
  if v.status = 'new' then return v; end if;
  select a.admin_id into v_by from public.hochu_admin_audit_v16 a
   where a.target_id = p_report and a.action in ('resolve_report', 'dismiss_report') order by a.id desc limit 1;
  if p_own and v.status = 'resolved' and v_by = auth.uid() then return v; end if;
  v_at := v.reviewed_at at time zone 'Europe/Moscow';
  raise exception '%', case when v_by is null then 'Жалоба уже рассмотрена: ' when v_by = auth.uid() then 'По этой жалобе уже есть твоё решение: '
      else 'Уже рассмотрел другой модератор: ' end || case v.status when 'resolved' then 'принята' else 'отклонена' end
      || coalesce(', ' || pg_catalog.to_char(v_at, case when v_at::date = (now() at time zone 'Europe/Moscow')::date then 'HH24:MI' else 'DD.MM, HH24:MI' end) || ' по Москве', '')
    using hint = 'report_decided';
end $function$;

-- Закрыть все открытые жалобы на материал одной мерой; каждая попадает в журнал с автором решения.
create or replace function gimmi_moderation.report_close(p_type text, p_target uuid, p_measure text)
returns integer language plpgsql security definer set search_path = '' as $function$
declare v_n integer;
begin
  with done as (
    update public.hochu_reports set status = 'resolved', reviewed_at = now()
     where target_type = p_type and target_id = p_target and status = 'new' returning id)
  insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details)
  select auth.uid(), 'resolve_report', d.id, pg_catalog.jsonb_build_object('measure', p_measure) from done d;
  get diagnostics v_n = row_count;
  return v_n;
end $function$;

-- Скрыто сейчас и последнее решение по материалу — «скрыть», принятое модератором (а не проверкой текста).
create or replace function gimmi_moderation.hidden_by_staff(p_type text, p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select coalesce(case p_type
      when 'request' then exists (select 1 from public.requests r where r.id = p_id and r.is_hidden)
      when 'offer' then exists (select 1 from public.offers o where o.id = p_id) and not public.gimmi_offer_visible_v151(p_id)
      when 'review' then exists (select 1 from public.seller_reviews s where s.id = p_id and s.hidden_at is not null)
      else false end, false)
    and coalesce((select a.action = 'hide_' || p_type from public.hochu_admin_audit_v16 a
                   where a.target_id = p_id and a.action in ('hide_' || p_type, 'show_' || p_type) order by a.id desc limit 1), false);
$function$;
revoke all on function gimmi_moderation.report_open(uuid, boolean), gimmi_moderation.report_close(text, uuid, text),
  gimmi_moderation.hidden_by_staff(text, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.hochu_admin_action_v10(p_action text, p_target uuid, p_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_admin uuid := auth.uid(); v_reason text := pg_catalog.btrim(coalesce(p_reason, '')); v_rep public.hochu_reports;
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
    v_rep := gimmi_moderation.report_open(p_target);
    if p_action = 'dismiss_report' and gimmi_moderation.hidden_by_staff(v_rep.target_type, v_rep.target_id) then
      raise exception 'Это скрыто модератором. Чтобы отклонить жалобу, сначала верни публикацию в окне «Материал и меры»' using hint = 'report_hidden';
    end if;
    update public.hochu_reports set status = case p_action when 'resolve_report' then 'resolved' else 'dismissed' end, reviewed_at = now() where id = p_target;
    insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details) values (v_admin, p_action, p_target, '{}'::jsonb);
  elsif p_action = 'reopen_report' then
    if char_length(v_reason) < 8 or char_length(v_reason) > 500 then raise exception 'Укажи, почему решение пересматривается (8–500 символов)' using errcode = '22023'; end if;
    select * into v_rep from public.hochu_reports where id = p_target for update;
    if v_rep.id is null then raise exception 'Жалоба не найдена' using errcode = 'P0002'; end if;
    if v_rep.status = 'new' then raise exception 'Жалоба уже открыта' using hint = 'report_decided'; end if;
    update public.hochu_reports set status = 'new', reviewed_at = null where id = p_target;
    insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details)
    values (v_admin, p_action, p_target, pg_catalog.jsonb_build_object('reason', v_reason, 'was', v_rep.status));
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
declare v_reason text := pg_catalog.btrim(coalesce(p_reason, '')); v_closed integer := 0; v_rep public.hochu_reports;
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  if p_hide then
    if not exists (select 1 from gimmi_moderation.rules r where r.code = p_rule) then raise exception 'Выбери нарушенный пункт правил' using errcode = '22023'; end if;
    if char_length(v_reason) < 8 then raise exception 'Поясни решение (8–500 символов) — пояснение увидит автор' using errcode = '22023'; end if;
  end if;
  -- Мера и решение по жалобе — одно действие: жалобу уже решил другой модератор — мера не применяется.
  if p_report is not null then v_rep := gimmi_moderation.report_open(p_report, p_hide); end if;
  perform gimmi_moderation.apply(p_kind, p_target, p_hide, case when p_hide then p_rule end, v_reason, p_path);
  if p_hide and p_report is not null then
    -- Жалоба и другие открытые жалобы на то же самое решены этой мерой.
    v_closed := gimmi_moderation.report_close(v_rep.target_type, v_rep.target_id, 'hide_' || p_kind);
  elsif p_report is not null then
    -- Публикацию вернули из этой жалобы — жалоба отклонена этим же действием.
    update public.hochu_reports set status = 'dismissed', reviewed_at = now() where id = p_report;
    insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details)
    values (auth.uid(), 'dismiss_report', p_report, pg_catalog.jsonb_build_object('measure', 'show_' || p_kind));
    v_closed := 1;
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'closed', v_closed);
end $function$;

create or replace function public.gimmi_report_hide_close_v158(p_report uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_rep public.hochu_reports;
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then
    raise exception 'Доступ запрещён' using errcode = '42501';
  end if;
  v_rep := gimmi_moderation.report_open(p_report);
  if v_rep.target_type <> 'request' then raise exception 'Скрыть можно только желание'; end if;
  -- Если желание уже скрыто, жалоба просто закрывается.
  if exists (select 1 from public.requests where id = v_rep.target_id and is_hidden is distinct from true) then
    perform public.hochu_admin_action_v10('hide_request', v_rep.target_id, p_reason);
  end if;
  -- Другие открытые жалобы на то же желание решены тем же действием.
  perform gimmi_moderation.report_close('request', v_rep.target_id, 'hide_request');
end $function$;
