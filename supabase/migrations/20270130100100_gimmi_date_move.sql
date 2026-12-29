-- Аудит 164.3.118, п. 818: перенос согласованной даты виден целиком — было, стало, причина и что действует сейчас.
-- Было: просьба о переносе приходила как «Вторая сторона предлагает …», без прежней даты и причины; после отказа не говорилось,
-- что прежняя договорённость осталась; «перенос» на ту же дату принимался.
-- Прежний сайт работает как раньше: новых полей в ответе он не замечает.
set local lock_timeout = '2s';

-- Слова к дате без первой строки «Место: …».
create function gimmi_market.date_reason(p_note text) returns text
language sql immutable set search_path to '' as $function$
  select nullif(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_note, ''), '^Место:[^\r\n]*\r?\n?', ''), E' \t\r\n'), '')
$function$;

-- Прежний вид (четыре параметра) убираем: с новым необязательным параметром вызов стал бы неоднозначным. Вызывает её только hochu_guidance_private.api.
drop function gimmi_market.date_notice(text, timestamptz, text, text);
create function gimmi_market.date_notice(p_action text, p_at timestamptz, p_note text, p_tz text, p_was timestamptz default null) returns text
language sql stable set search_path to '' as $function$
  select case
    when p_action = 'propose' and p_was is not null then 'Вторая сторона просит перенести: было ' || pg_catalog.regexp_replace(gimmi_market.date_text(p_was, p_tz), ' (по Москве|\(МСК.*\))$', '')
      || ' → стало ' || gimmi_market.date_text(p_at, p_tz) || '.' || coalesce(' Причина: «' || pg_catalog.left(x.why, 160) || case when pg_catalog.char_length(x.why) > 160 then '…' else '' end || '».', '')
      || case when p_was > now() then ' Пока ты не ответишь, действует прежняя дата.' else '' end
    when p_action = 'decline' and p_was is not null then 'Перенос на ' || gimmi_market.date_text(p_at, p_tz) || ' второй стороне не подошёл. Остаётся прежняя дата — ' || gimmi_market.date_text(p_was, p_tz) || '.'
    when p_action = 'withdraw' and p_was is not null then 'Вторая сторона передумала переносить. Остаётся прежняя дата — ' || gimmi_market.date_text(p_was, p_tz) || '.'
    when p_action = 'propose' then 'Вторая сторона предлагает ' || gimmi_market.date_text(p_at, p_tz) || '. Открой сделку: согласиться можно одним нажатием.'
    when p_action = 'accept' then 'Договорились: ' || gimmi_market.date_text(p_at, p_tz) || '. Напомним за сутки.'
    when p_action = 'decline' then 'Дата ' || gimmi_market.date_text(p_at, p_tz) || ' второй стороне не подошла. Предложи другую в сделке.'
    when p_action = 'withdraw' then 'Вторая сторона отозвала дату ' || gimmi_market.date_text(p_at, p_tz) || '.'
    when p_action = 'delay' then 'Вторая сторона сообщила о задержке: «' || pg_catalog.left(coalesce(p_note, ''), 160) || case when pg_catalog.char_length(coalesce(p_note, '')) > 160 then '…' else '' end
      || '». Согласованная дата — ' || gimmi_market.date_text(p_at, p_tz) || '.'
    else 'Открой сделку, чтобы посмотреть дату.' end
    from (select gimmi_market.date_reason(p_note) as why) x
$function$;
revoke all on function gimmi_market.date_notice(text, timestamptz, text, text, timestamptz) from public, anon, authenticated;
revoke all on function gimmi_market.date_reason(text) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('hochu_guidance_private.api(text,jsonb)', $a$  if v_row.agreed_at is not null and char_length(v_note)<4 then raise exception 'Укажи причину переноса — от 4 символов';end if;
$a$, $a$  if v_row.agreed_at is not null and date_trunc('minute',v_at)=date_trunc('minute',v_row.agreed_at) then raise exception 'Вы уже договорились на эту дату и время. Выбери другие.' using errcode='22023';end if; -- аудит 119, п. 818
  if v_row.agreed_at is not null and char_length(v_note)<4 then raise exception 'Укажи причину переноса — от 4 символов';end if;
$a$);
select pg_temp.patch('hochu_guidance_private.api(text,jsonb)', $a$gimmi_market.date_notice(p_action,v_at,v_note,p_data->>'tz')$a$, $a$gimmi_market.date_notice(p_action,v_at,v_note,p_data->>'tz',v_row.agreed_at)$a$);
select pg_temp.patch('gimmi_market.deal_card(uuid,uuid)', $a$        'own', s.proposed_by = p_user,
$a$, $a$        'own', s.proposed_by = p_user,
        -- п. 818: причина переноса; kept — на перенос ответили отказом (или его отозвали), прежняя дата осталась
        'reason', case when s.agreed_at is not null then (select gimmi_market.date_reason(e.note) from hochu_guidance_private.events e
          where e.deal_id = d.id and e.kind = 'propose' and e.at = s.proposal_at and e.actor_id = s.proposed_by order by e.id desc limit 1) end,
        'kept', s.agreed_at is not null and s.proposal_at is null and coalesce((select e.kind from hochu_guidance_private.events e where e.deal_id = d.id order by e.id desc limit 1) in ('decline', 'withdraw'), false),
$a$);
