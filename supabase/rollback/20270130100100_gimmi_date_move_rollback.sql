-- Откат 20270130100100_gimmi_date_move.sql: прежние тексты о дате и прежний ответ о сделке. Данные не меняются.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('gimmi_market.deal_card(uuid,uuid)', $a$        'own', s.proposed_by = p_user,
        -- п. 818: причина переноса; kept — на перенос ответили отказом (или его отозвали), прежняя дата осталась
        'reason', case when s.agreed_at is not null then (select gimmi_market.date_reason(e.note) from hochu_guidance_private.events e
          where e.deal_id = d.id and e.kind = 'propose' and e.at = s.proposal_at and e.actor_id = s.proposed_by order by e.id desc limit 1) end,
        'kept', s.agreed_at is not null and s.proposal_at is null and coalesce((select e.kind from hochu_guidance_private.events e where e.deal_id = d.id order by e.id desc limit 1) in ('decline', 'withdraw'), false),
$a$, $a$        'own', s.proposed_by = p_user,
$a$);
select pg_temp.back('hochu_guidance_private.api(text,jsonb)', $a$gimmi_market.date_notice(p_action,v_at,v_note,p_data->>'tz',v_row.agreed_at)$a$, $a$gimmi_market.date_notice(p_action,v_at,v_note,p_data->>'tz')$a$);
select pg_temp.back('hochu_guidance_private.api(text,jsonb)', $a$  if v_row.agreed_at is not null and date_trunc('minute',v_at)=date_trunc('minute',v_row.agreed_at) then raise exception 'Вы уже договорились на эту дату и время. Выбери другие.' using errcode='22023';end if; -- аудит 119, п. 818
  if v_row.agreed_at is not null and char_length(v_note)<4 then raise exception 'Укажи причину переноса — от 4 символов';end if;
$a$, $a$  if v_row.agreed_at is not null and char_length(v_note)<4 then raise exception 'Укажи причину переноса — от 4 символов';end if;
$a$);
drop function gimmi_market.date_notice(text, timestamptz, text, text, timestamptz);
drop function gimmi_market.date_reason(text);
create FUNCTION gimmi_market.date_notice(p_action text, p_at timestamp with time zone, p_note text, p_tz text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select case p_action
    when 'propose' then 'Вторая сторона предлагает ' || gimmi_market.date_text(p_at, p_tz) || '. Открой сделку: согласиться можно одним нажатием.'
    when 'accept' then 'Договорились: ' || gimmi_market.date_text(p_at, p_tz) || '. Напомним за сутки.'
    when 'decline' then 'Дата ' || gimmi_market.date_text(p_at, p_tz) || ' второй стороне не подошла. Предложи другую в сделке.'
    when 'withdraw' then 'Вторая сторона отозвала дату ' || gimmi_market.date_text(p_at, p_tz) || '.'
    when 'delay' then 'Вторая сторона сообщила о задержке: «' || pg_catalog.left(coalesce(p_note, ''), 160) || case when pg_catalog.char_length(coalesce(p_note, '')) > 160 then '…' else '' end
      || '». Согласованная дата — ' || gimmi_market.date_text(p_at, p_tz) || '.'
    else 'Открой сделку, чтобы посмотреть дату.' end
$function$
;
revoke all on function gimmi_market.date_notice(text, timestamptz, text, text) from public, anon, authenticated;
