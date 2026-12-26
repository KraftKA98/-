-- Откат 20270125020100_gimmi_deal_card.sql (новый аудит, пп. 460, 468, 482, 519): deal_get снова без card, уведомления о дате
-- и об отмене — с прежними текстами.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('hochu_guidance_private.api(text,jsonb)',
  $$gimmi_market.date_notice(p_action,v_at,v_note,p_data->>'tz')$$,
  $$'Открой сделку и раздел «Дата передачи или выполнения».'$$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'Вторая сторона отменила сделку. Причина: «'||left(reason,160)||case when char_length(reason)>160 then '…' else '' end||'». Если$$,
  $$'Вторая сторона отменила сделку. Причина — в истории сделки. Если$$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'card',gimmi_market.deal_card(d.id,actor),'case',gimmi_market.deal_case(d.id,actor),$$,
  $$'case',gimmi_market.deal_case(d.id,actor),$$);

drop function gimmi_market.deal_card(uuid, uuid);
drop function gimmi_market.date_notice(text, timestamptz, text, text);
drop function gimmi_market.place_of(text);
drop function gimmi_market.date_text(timestamptz, text);
