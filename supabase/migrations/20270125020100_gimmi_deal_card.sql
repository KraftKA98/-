-- Новый аудит, пп. 460, 468, 482, 519: данные для короткого экрана сделки и тексты двух уведомлений.
-- 1. deal_get отдаёт card — то, что стоит на экране сверху: согласованная цена (и прежняя, если была скидка), имя второй
--    стороны, категория и первое фото желания, дата передачи (согласованная и предложенная) и место встречи. Раньше экран
--    собирал это пятью отдельными запросами и дату не показывал вовсе.
-- 2. Уведомление о дате называет саму дату: «Вторая сторона предлагает 25 декабря, 18:00 по Москве». Часы — того, кто нажал
--    кнопку (сайт передаёт его часовой пояс, рядом пометка «МСК+2»); пояс не передан — по Москве.
-- 3. Уведомление об отмене сделки называет причину, а не отсылает в историю.
-- Место встречи — первая строка комментария к дате («Место: …»), новых столбцов нет.
-- Совместимость: выложенный сайт новое поле card не читает; тексты уведомлений он показывает как есть. Отказов не добавлено.
-- Откат: supabase/rollback/20270125020100_gimmi_deal_card_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- «25 декабря, 18:00 по Москве» или «25 декабря, 18:00 (МСК+2)» — по часам пояса p_tz (имя вида Asia/Yekaterinburg).
-- Пояс не назван, не найден или отличается от Москвы не на целые часы — время по Москве.
create or replace function gimmi_market.date_text(p_at timestamptz, p_tz text default null)
returns text language plpgsql stable set search_path = '' as $function$
declare v_moscow timestamp := p_at at time zone 'Europe/Moscow'; v_local timestamp := v_moscow; v_diff integer := 0;
begin
  if p_at is null then return ''; end if;
  if p_tz ~ '^[A-Za-z_]+(/[A-Za-z_]+){1,2}$' then
    begin
      v_local := p_at at time zone p_tz;
      v_diff := round(extract(epoch from (v_local - v_moscow)) / 60)::integer;
    exception when others then v_local := v_moscow; v_diff := 0;
    end;
    if v_diff % 60 <> 0 or abs(v_diff) > 840 then v_local := v_moscow; v_diff := 0; end if;
  end if;
  return extract(day from v_local)::integer || ' ' ||
    (array['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'])[extract(month from v_local)::integer] ||
    ', ' || pg_catalog.to_char(v_local, 'HH24:MI') ||
    case when v_diff = 0 then ' по Москве' else ' (МСК' || case when v_diff > 0 then '+' else '−' end || abs(v_diff / 60) || ')' end;
end $function$;
revoke all on function gimmi_market.date_text(timestamptz, text) from public, anon, authenticated;

-- Место встречи из комментария к дате: первая строка «Место: …». Нет такой строки — null.
create or replace function gimmi_market.place_of(p_note text)
returns text language sql immutable set search_path = '' as $function$
  select nullif(pg_catalog.btrim(pg_catalog.left((pg_catalog.regexp_match(coalesce(p_note, ''), '^Место:[ \t]*([^\r\n]*)'))[1], 200)), '')
$function$;
revoke all on function gimmi_market.place_of(text) from public, anon, authenticated;

-- Текст уведомления о дате для второй стороны.
create or replace function gimmi_market.date_notice(p_action text, p_at timestamptz, p_note text, p_tz text)
returns text language sql stable set search_path = '' as $function$
  select case p_action
    when 'propose' then 'Вторая сторона предлагает ' || gimmi_market.date_text(p_at, p_tz) || '. Открой сделку: согласиться можно одним нажатием.'
    when 'accept' then 'Договорились: ' || gimmi_market.date_text(p_at, p_tz) || '. Напомним за сутки.'
    when 'decline' then 'Дата ' || gimmi_market.date_text(p_at, p_tz) || ' второй стороне не подошла. Предложи другую в сделке.'
    when 'withdraw' then 'Вторая сторона отозвала дату ' || gimmi_market.date_text(p_at, p_tz) || '.'
    when 'delay' then 'Вторая сторона сообщила о задержке: «' || pg_catalog.left(coalesce(p_note, ''), 160) || case when pg_catalog.char_length(coalesce(p_note, '')) > 160 then '…' else '' end
      || '». Согласованная дата — ' || gimmi_market.date_text(p_at, p_tz) || '.'
    else 'Открой сделку, чтобы посмотреть дату.' end
$function$;
revoke all on function gimmi_market.date_notice(text, timestamptz, text, text) from public, anon, authenticated;

-- Верх экрана сделки глазами участника p_user. Чужому — null.
create or replace function gimmi_market.deal_card(p_deal uuid, p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $function$
  select jsonb_build_object(
    'price', d.offer_price,
    'was', gimmi_market.deal_was(d.id),
    'peer', coalesce((select nullif(pg_catalog.btrim(p.display_name), '') from public.profiles p
        where p.id = case when p_user = d.buyer_id then d.seller_id else d.buyer_id end),
      case when p_user = d.buyer_id then 'Продавец' else 'Покупатель' end),
    'category', r.category,
    'photo', r.image_paths[1],
    'date', (select jsonb_build_object(
        'agreed_at', s.agreed_at,
        'place', (select gimmi_market.place_of(e.note) from hochu_guidance_private.events e
          where e.deal_id = d.id and e.kind = 'propose' and e.at = s.agreed_at order by e.id desc limit 1),
        'proposal_at', s.proposal_at,
        'proposal_place', (select gimmi_market.place_of(e.note) from hochu_guidance_private.events e
          where e.deal_id = d.id and e.kind = 'propose' and e.at = s.proposal_at and e.actor_id = s.proposed_by order by e.id desc limit 1),
        'own', s.proposed_by = p_user,
        'revision', s.revision)
      from hochu_guidance_private.schedule s where s.deal_id = d.id))
  from public.deals d join public.requests r on r.id = d.request_id
  where d.id = p_deal and p_user in (d.buyer_id, d.seller_id)
$function$;
revoke all on function gimmi_market.deal_card(uuid, uuid) from public, anon, authenticated;

select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'case',gimmi_market.deal_case(d.id,actor),$$,
  $$'card',gimmi_market.deal_card(d.id,actor),'case',gimmi_market.deal_case(d.id,actor),$$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'Вторая сторона отменила сделку. Причина — в истории сделки. Если$$,
  $$'Вторая сторона отменила сделку. Причина: «'||left(reason,160)||case when char_length(reason)>160 then '…' else '' end||'». Если$$);
select pg_temp.patch('hochu_guidance_private.api(text,jsonb)',
  $$'Открой сделку и раздел «Дата передачи или выполнения».'$$,
  $$gimmi_market.date_notice(p_action,v_at,v_note,p_data->>'tz')$$);
