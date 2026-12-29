-- Откат 20270130130000_gimmi_report_outcome.sql: сообщение заявителю — только с кнопок списка.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('public.gimmi_moderate(text,uuid,boolean,text,text,text,uuid)',
  $q$
    perform gimmi_moderation.report_told(v_rep, false);   -- п. 804$q$, '');
select pg_temp.back('public.hochu_admin_action_v10(text,uuid,text)',
  $q$    -- Новый аудит, п. 473; 164.3.118, п. 804: заявитель узнаёт итог, каким бы путём жалобу ни закрыли.
    perform gimmi_moderation.report_told(v_rep, p_action = 'resolve_report');
$q$,
  $q$    -- Новый аудит, п. 473: заявитель узнаёт итог; кого и как наказали — не раскрываем.
    if v_rep.reporter_id <> v_admin then
      perform gimmi_outbox.tell(v_rep.reporter_id, 'reported', p_target, 'Мы проверили твою жалобу',
        'Жалоба на ' || case v_rep.target_type when 'request' then 'желание' when 'seller' then 'продавца' when 'offer' then 'предложение' when 'meet' then 'встречу'
          when 'crowd' then 'совместную покупку' when 'review' then 'отзыв' else 'переписку' end || ' от ' || gimmi_market.day_text(v_rep.created_at) || ': '
        || case p_action when 'resolve_report' then 'приняты меры. Спасибо, что помогаешь держать ГИММИ честным.'
           else 'нарушений не нашли. Если есть новые подробности, напиши в поддержку.' end);
    end if;
$q$);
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
drop function gimmi_moderation.report_told(public.hochu_reports, boolean);
