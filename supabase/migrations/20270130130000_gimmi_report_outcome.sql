-- Аудит 164.3.118, п. 804: человек узнаёт итог своей жалобы, каким бы путём её ни закрыли.
-- Было: сообщение «Мы проверили твою жалобу» уходило только с кнопок списка. Мера из окна «Материал и меры» и из разбора
-- по одной (желание скрыто, автор ограничен) и возврат публикации закрывали жалобу молча.
-- Стало: одно сообщение на жалобу во всех случаях — его ставит gimmi_moderation.report_told. Мера закрывает и другие открытые
-- жалобы на то же самое: каждый заявитель получает своё сообщение (две открытые жалобы одного человека на одно и то же
-- невозможны — п. 706). Жалобу пересмотрели и решили так же — второе такое же сообщение не уходит.
-- Автору о жалобах и заявителях ничего нового не говорится. Подписи и права прежних функций не меняются.
-- Откат: supabase/rollback/20270130130000_gimmi_report_outcome_rollback.sql

create function gimmi_moderation.report_told(p_rep public.hochu_reports, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_body text;
begin
  if p_rep.reporter_id is null or p_rep.reporter_id = auth.uid() then return; end if;
  -- Кого и как наказали — не раскрываем (новый аудит, п. 473).
  v_body := 'Жалоба на ' || case p_rep.target_type when 'request' then 'желание' when 'seller' then 'продавца' when 'offer' then 'предложение' when 'meet' then 'встречу'
      when 'crowd' then 'совместную покупку' when 'review' then 'отзыв' else 'переписку' end || ' от ' || gimmi_market.day_text(p_rep.created_at) || ': '
    || case when p_ok then 'приняты меры. Спасибо, что помогаешь держать ГИММИ честным.'
       else 'нарушений не нашли. Если есть новые подробности, напиши в поддержку.' end;
  if exists (select 1 from public.notifications n where n.recipient_id = p_rep.reporter_id and n.kind = 'reported' and n.ref = p_rep.id and n.body = v_body) then return; end if;
  perform gimmi_outbox.tell(p_rep.reporter_id, 'reported', p_rep.id, 'Мы проверили твою жалобу', v_body);
end $function$;
comment on function gimmi_moderation.report_told(public.hochu_reports, boolean) is 'Аудит 118, п. 804: сообщение заявителю об итоге жалобы — одно на решение.';
revoke all on function gimmi_moderation.report_told(public.hochu_reports, boolean) from public, anon, authenticated;

-- Закрыть все открытые жалобы на материал одной мерой: каждая — в журнал, каждому заявителю — итог.
create or replace function gimmi_moderation.report_close(p_type text, p_target uuid, p_measure text)
returns integer language plpgsql security definer set search_path = '' as $function$
declare v public.hochu_reports; v_n integer := 0;
begin
  for v in update public.hochu_reports set status = 'resolved', reviewed_at = now()
            where target_type = p_type and target_id = p_target and status = 'new' returning * loop
    insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details)
    values (auth.uid(), 'resolve_report', v.id, pg_catalog.jsonb_build_object('measure', p_measure));
    perform gimmi_moderation.report_told(v, true);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $function$;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Публикацию вернули из жалобы: нарушений не нашли — так и говорим.
select pg_temp.patch('public.gimmi_moderate(text,uuid,boolean,text,text,text,uuid)',
  $q$'measure', 'show_' || p_kind));
    v_closed := 1;$q$,
  $q$'measure', 'show_' || p_kind));
    perform gimmi_moderation.report_told(v_rep, false);   -- п. 804
    v_closed := 1;$q$);
-- Кнопки списка: тот же текст из общей функции.
select pg_temp.patch('public.hochu_admin_action_v10(text,uuid,text)',
  $q$    -- Новый аудит, п. 473: заявитель узнаёт итог; кого и как наказали — не раскрываем.
    if v_rep.reporter_id <> v_admin then
      perform gimmi_outbox.tell(v_rep.reporter_id, 'reported', p_target, 'Мы проверили твою жалобу',
        'Жалоба на ' || case v_rep.target_type when 'request' then 'желание' when 'seller' then 'продавца' when 'offer' then 'предложение' when 'meet' then 'встречу'
          when 'crowd' then 'совместную покупку' when 'review' then 'отзыв' else 'переписку' end || ' от ' || gimmi_market.day_text(v_rep.created_at) || ': '
        || case p_action when 'resolve_report' then 'приняты меры. Спасибо, что помогаешь держать ГИММИ честным.'
           else 'нарушений не нашли. Если есть новые подробности, напиши в поддержку.' end);
    end if;
$q$,
  $q$    -- Новый аудит, п. 473; 164.3.118, п. 804: заявитель узнаёт итог, каким бы путём жалобу ни закрыли.
    perform gimmi_moderation.report_told(v_rep, p_action = 'resolve_report');
$q$);
