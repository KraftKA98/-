-- Аудит 164.3.118, п. 817: способ передачи товара спрашиваем один раз, ответ хранится в сделке, вторая сторона соглашается.
-- Было: ответ продавца становился предложением условий уже после того, как сделка ушла на подготовку, а ответ покупателя
-- оставался только в переписке — второй стороне задавали тот же вопрос.
-- Стало: ответ любой стороны — предложение условий (gimi_v122_private.term_changes), в котором меняется только способ передачи.
--  · ответил и подтвердил условия — одно действие; совпавший ответ второй стороны закрывает вопрос без повторной проверки;
--  · разошлись или появилась цена доставки — прежнее согласие второй стороны снимается: подготовка начнётся после её ответа;
--  · «Договоримся в чате» — согласие с ценой, вторая сторона видит этот ответ;
--  · по каждому шагу одно уведомление. Одновременные ответы разбираются под замком сделки: одинаковые совпадают, на разные
--    второй сначала видит ответ первого.
-- Прежний сайт работает как раньше: новых полей он не замечает, «Принять» предложенный способ сразу согласует условия.
set local lock_timeout = '2s';

-- Способ передачи из условий: pickup, ship или both и цена доставки (0 — бесплатно, null — не названа). Не указан — null.
create function gimmi_market.way_of(p_text text) returns jsonb
language sql immutable set search_path to '' as $function$
  select case when x.w is not null then jsonb_build_object('way', case x.w when 'Самовывоз' then 'pickup' when 'Доставка' then 'ship' else 'both' end,
      'cost', case when x.pay = 'Бесплатно' then 0 else x.cost::bigint end) end
    from (select (regexp_match(h.head, '(?n)^Получение товара: (Самовывоз|Доставка|Самовывоз и доставка)$'))[1] as w,
                 (regexp_match(h.head, '(?n)^Оплата доставки: (.*)$'))[1] as pay,
                 (regexp_match(h.head, '(?n)^Стоимость доставки, ₽: ([0-9]{1,10})$'))[1] as cost
            from (select case when p_text like 'Условия предложения:%' then split_part(replace(p_text, E'\r', ''), E'\n\n', 1) else '' end as head) h) x
$function$;
revoke all on function gimmi_market.way_of(text) from public, anon, authenticated;

-- Предложение, которое ждёт ответа и меняет только способ передачи. Другие предложения условий — null.
create function gimmi_market.way_ask(p_deal uuid) returns jsonb
language sql stable security definer set search_path to '' as $function$
  select gimmi_market.way_of(t.new_description) || jsonb_build_object('id', t.id, 'by', t.proposed_by)
    from gimi_v122_private.term_changes t,
         (select '{"Получение товара": null, "Оплата доставки": null, "Стоимость доставки, ₽": null}'::jsonb as k) x
   where t.deal_id = p_deal and t.status = 'pending' and t.new_price = t.old_price
     and gimmi_market.way_of(t.new_description) is not null
     and gimi_v122_private.set_lines(t.new_description, x.k) = gimi_v122_private.set_lines(t.old_description, x.k)
$function$;
revoke all on function gimmi_market.way_ask(uuid) from public, anon, authenticated;

-- То же для экрана: own — ответ мой. Вторая сторона ответила «договоримся в чате» и ждёт моего согласия — way: chat.
create function gimmi_market.way_card(p_deal uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path to '' as $function$
  select coalesce(
    (select (a.w - 'by') || jsonb_build_object('own', (a.w ->> 'by')::uuid is not distinct from p_user) from (select gimmi_market.way_ask(p_deal) as w) a where a.w is not null),
    (select jsonb_build_object('way', 'chat', 'own', false)
       from hochu_workspace_private.flow f
       join lateral (select e.note from hochu_workspace_private.events e
                      where e.deal_id = f.deal_id and e.actor_id <> p_user and e.stage = 'agreement' order by e.id desc limit 1) l on l.note = 'Как передать товар — решим в чате'
      where f.deal_id = p_deal and f.stage = 'selected' and f.buyer_agreed <> f.seller_agreed
        and not exists (select 1 from gimi_v122_private.term_changes t where t.deal_id = p_deal and t.status = 'pending')))
$function$;
revoke all on function gimmi_market.way_card(uuid, uuid) from public, anon, authenticated;

create function gimmi_market.way_text(p_way text, p_cost bigint) returns text
language sql immutable set search_path to '' as $function$
  select case p_way when 'pickup' then 'самовывоз' when 'both' then 'самовывоз или доставка' else 'доставка' end
    || case when p_way = 'pickup' or p_cost is null then '' when p_cost = 0 then ' бесплатно'
            else ' за ' || replace(to_char(p_cost, 'FM9,999,999,990'), ',', ' ') || ' ₽' end
$function$;
revoke all on function gimmi_market.way_text(text, bigint) from public, anon, authenticated;

-- Ответ на вопрос «Как передадите товар?». Строку сделки уже держит вызывающая gimi_deal_terms_v122.
create function gimi_v122_private.deal_way(p_deal uuid, p_uid uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $function$
declare
  c_title constant text := 'Сделка · как передать товар';
  v_answer text := p ->> 'way'; v_seen uuid := gimi_v122_private.as_uuid(p ->> 'change_id'); v_key uuid := gimi_v122_private.as_uuid(p ->> 'key');
  d public.deals; f hochu_workspace_private.flow; c gimi_v122_private.term_changes; v_ask jsonb; v_rev integer; v_buyer boolean; v_other uuid;
  v_price numeric; v_text text; v_new text; v_cost bigint; v_set jsonb; v_words text; v_final boolean := false; v_moved boolean := false;
begin
  select * into d from public.deals where id = p_deal;
  select * into f from hochu_workspace_private.flow where deal_id = p_deal for update;
  v_buyer := p_uid = d.buyer_id; v_other := case when v_buyer then d.seller_id else d.buyer_id end;
  if v_answer is null or v_answer not in ('pickup', 'ship', 'chat', 'accept') then raise exception 'Выбери, как передать товар' using errcode = '22023'; end if;
  if v_answer in ('pickup', 'ship') and v_key is null then raise exception 'Нет ключа запроса' using errcode = '22023'; end if;
  if coalesce(p ->> 'cost', '') <> '' then
    if v_answer <> 'ship' or (p ->> 'cost') !~ '^[0-9]{1,10}$' or (p ->> 'cost')::bigint > 1000000000 then raise exception 'Стоимость доставки — целое число рублей от 0 до 1 000 000 000' using errcode = '22023'; end if;
    v_cost := (p ->> 'cost')::bigint;
  end if;
  -- Повтор после потерянного ответа: то же самое уже записано.
  if exists (select 1 from gimi_v122_private.term_changes t where t.deal_id = p_deal and (t.client_key = v_key or (t.id = v_seen and t.status = 'accepted' and t.decided_by = p_uid))) then
    return gimi_v122_private.deal_state(p_deal, p_uid) || '{"ok": true, "repeated": true}';
  end if;
  if d.status <> 'selected' or f.stage not in ('selected', 'agreed') then raise exception 'На этом этапе условия уже не меняются' using errcode = '42501'; end if;
  if hochu_workspace_private.blocked(d.buyer_id, d.seller_id) then raise exception 'Взаимодействие с этим пользователем ограничено' using errcode = '42501'; end if;
  select revision into v_rev from gimi_v122_private.deal_terms where deal_id = p_deal;
  v_rev := coalesce(v_rev, 1);
  v_price := coalesce(d.offer_price, (select o.price from public.offers o where o.id = d.offer_id));
  v_text := coalesce(d.offer_description, (select o.description from public.offers o where o.id = d.offer_id), '');
  select * into c from gimi_v122_private.term_changes where deal_id = p_deal and status = 'pending' for update;
  v_ask := gimmi_market.way_ask(p_deal);
  if c.id is not null and v_ask is null then raise exception 'Сначала ответь на предложенное изменение условий' using errcode = '40001'; end if;
  if coalesce(p ->> 'revision', '') <> v_rev::text or (c.id is not null and (c.base_revision <> v_rev or c.old_price is distinct from v_price or c.old_description is distinct from v_text)) then
    raise exception 'Условия сделки изменились. Проверь их заново.' using errcode = '40001';
  end if;

  if v_answer in ('pickup', 'ship') then
    v_set := jsonb_build_object('Получение товара', case v_answer when 'pickup' then 'Самовывоз' else 'Доставка' end, 'Оплата доставки', null, 'Стоимость доставки, ₽', null);
    if v_answer = 'ship' then
      v_set := v_set || case when v_cost is null then '{"Оплата доставки": "По договорённости"}'::jsonb when v_cost = 0 then '{"Оплата доставки": "Бесплатно"}'::jsonb
        else jsonb_build_object('Оплата доставки', 'Фиксированная стоимость', 'Стоимость доставки, ₽', v_cost::text) end;
    end if;
    v_new := gimi_v122_private.set_lines(v_text, v_set);
    if char_length(v_new) > 2000 then raise exception 'Условия получились слишком длинными: вместе с описанием допускается 2000 символов' using errcode = '22023'; end if;
  end if;

  if c.proposed_by = p_uid then
    if v_answer = 'accept' then raise exception 'На твоё предложение отвечает вторая сторона' using errcode = '42501'; end if;
    if v_new = c.new_description then return gimi_v122_private.deal_state(p_deal, p_uid) || '{"ok": true, "repeated": true}'; end if;
    update gimi_v122_private.term_changes set status = 'withdrawn', decided_at = clock_timestamp(), decided_by = p_uid where id = c.id; -- передумал: новый ответ вместо прежнего
  elsif c.id is not null then
    -- Продавец отвечает «бесплатно» на просьбу о доставке — это согласие: хуже покупателю не стало.
    v_final := v_answer = 'accept' or v_new = c.new_description or (not v_buyer and v_ask ->> 'way' = 'ship' and v_ask ->> 'cost' is null and v_cost = 0);
    if not v_final and v_seen is distinct from c.id then raise exception 'Вторая сторона уже ответила. Посмотри её ответ.' using errcode = '40001'; end if;
    if v_final then
      v_new := coalesce(v_new, c.new_description);
      update public.deals set offer_description = v_new where id = p_deal;
      update hochu_growth_private.receipts set offer_description = v_new where deal_id = p_deal; -- чек показывает действующие условия
      insert into gimi_v122_private.deal_terms (deal_id, revision) values (p_deal, v_rev + 1)
      on conflict (deal_id) do update set revision = excluded.revision, changed_at = clock_timestamp();
    end if;
    update gimi_v122_private.term_changes set status = case when v_final then 'accepted' else 'declined' end, new_description = case when v_final then v_new else new_description end,
      decided_at = clock_timestamp(), decided_by = p_uid where id = c.id;
  elsif v_answer = 'accept' then
    raise exception 'Это предложение уже неактуально. Обнови условия сделки.' using errcode = '40001';
  elsif v_new = v_text then
    raise exception 'Этот способ передачи уже согласован. Обнови сделку.' using errcode = '40001';
  end if;
  perform gimmi_market.notice_done(array[d.buyer_id, d.seller_id], d.offer_id, x) from unnest(array[c_title, 'Продавец предложил изменить условия сделки']) x;

  v_words := case when v_answer = 'chat' then 'Как передать товар — решим в чате'
    else 'Как передать товар: ' || gimmi_market.way_text(gimmi_market.way_of(v_new) ->> 'way', (gimmi_market.way_of(v_new) ->> 'cost')::bigint) end;
  if not v_final and v_answer <> 'chat' then
    if (select count(*) from gimi_v122_private.term_changes where proposed_by = p_uid and created_at > clock_timestamp() - interval '1 hour') >= 20 then
      raise exception 'Слишком много изменений условий за час. Попробуй позже' using errcode = '42501';
    end if;
    insert into gimi_v122_private.term_changes (deal_id, base_revision, proposed_by, old_price, old_description, new_price, new_description, comment, client_key)
    values (p_deal, v_rev, p_uid, v_price, v_text, v_price, v_new, '', v_key);
  end if;

  if f.stage = 'selected' then
    -- Согласие совпало, или обе стороны решили договориться в чате, — условия согласованы; иначе ждём ответа второй стороны.
    v_moved := v_final or (v_answer = 'chat' and (case when v_buyer then f.seller_agreed else f.buyer_agreed end));
    update hochu_workspace_private.flow set stage = case when v_moved then 'agreed' else 'selected' end, buyer_agreed = v_moved or v_buyer, seller_agreed = v_moved or not v_buyer,
      revision = revision + 1, updated_at = clock_timestamp() where deal_id = p_deal;
    insert into hochu_workspace_private.events (deal_id, actor_id, stage, note) values (p_deal, p_uid, case when v_moved then 'agreed' else 'agreement' end, v_words);
  end if;

  if v_moved then
    perform gimi_v122_private.note(v_other, p_deal, 'Условия сделки согласованы', v_words || case when v_buyer then '. Твой шаг: приступай к заказу и отметь это в сделке.' else '. Продавец готовит заказ. Сообщим, когда он будет готов.' end);
  elsif v_final then
    perform gimi_v122_private.note(v_other, p_deal, case when v_buyer then 'Покупатель' else 'Продавец' end || ' принял новые условия', v_words || '.');
  elsif v_answer = 'chat' then
    perform gimi_v122_private.note(v_other, p_deal, case when f.stage = 'selected' then 'Вторая сторона согласилась с условиями' else c_title end, v_words || '. Открой сделку, чтобы продолжить.');
  else
    perform gimi_v122_private.note(v_other, p_deal, c_title, case when v_buyer and v_answer = 'pickup' then 'Покупатель хочет забрать сам. Если подходит — нажми «Согласен» в сделке.'
      when v_buyer then 'Покупатель просит доставку. Укажи цену или предложи другое в сделке.'
      else 'Продавец предлагает: ' || gimmi_market.way_text(v_answer, v_cost) || '. Если подходит — нажми «Согласен» в сделке.' end);
  end if;
  return gimi_v122_private.deal_state(p_deal, p_uid) || '{"ok": true, "repeated": false}';
end $function$;
revoke all on function gimi_v122_private.deal_way(uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimi_deal_terms_v122(text,jsonb)', $a$'withdraw', 'agree') then$a$, $a$'withdraw', 'agree', 'way') then$a$);
select pg_temp.patch('public.gimi_deal_terms_v122(text,jsonb)', $a$  select * into f from hochu_workspace_private.flow where deal_id = v_deal;
$a$, $a$  if p_action = 'way' then return gimi_v122_private.deal_way(v_deal, v_uid, p_data); end if; -- п. 817: ответ на вопрос «Как передадите товар?»
  select * into f from hochu_workspace_private.flow where deal_id = v_deal;
$a$);
-- Ответ покупателя тоже бывает предложением: отзывает и решает не роль, а сторона.
select pg_temp.patch('public.gimi_deal_terms_v122(text,jsonb)', $a$    if v_role <> 'seller' then raise exception 'Отозвать предложение может продавец'$a$,
  $a$    if c.proposed_by is distinct from v_uid and v_role <> 'seller' then raise exception 'Отозвать предложение может продавец'$a$);
select pg_temp.patch('public.gimi_deal_terms_v122(text,jsonb)', $a$    if c.status <> 'pending' then raise exception 'Покупатель уже ответил на это предложение' using errcode = '40001'; end if;
$a$, $a$    if c.status <> 'pending' then raise exception 'Покупатель уже ответил на это предложение' using errcode = '40001'; end if;
    if c.proposed_by = d.buyer_id and v_role = 'seller' then raise exception 'Это предложение покупателя: ответь на него в сделке' using errcode = '42501'; end if;
$a$);
select pg_temp.patch('public.gimi_deal_terms_v122(text,jsonb)', $a$perform gimmi_market.notice_done(array[d.buyer_id], d.offer_id, 'Продавец предложил изменить условия сделки'); -- аудит 116, п. 650
$a$, $a$perform gimmi_market.notice_done(array[d.buyer_id, d.seller_id], d.offer_id, x) from unnest(array['Продавец предложил изменить условия сделки', 'Сделка · как передать товар']) x; -- аудит 116, п. 650
$a$);
select pg_temp.patch('public.gimi_deal_terms_v122(text,jsonb)', $a$raise exception 'Ответить на изменение условий может покупатель' using errcode = '42501'; end if;
$a$, $a$raise exception 'Ответить на изменение условий может покупатель' using errcode = '42501'; end if;
  if c.proposed_by = v_uid then raise exception 'На твоё предложение отвечает вторая сторона' using errcode = '42501'; end if;
  if p_action = 'accept' and c.status = 'pending' and gimmi_market.way_ask(v_deal) is not null and coalesce(f.stage, '') in ('selected', 'agreed') then
    return gimi_v122_private.deal_way(v_deal, v_uid, p_data || '{"way": "accept"}'); -- п. 817: согласие со способом передачи сразу согласует условия
  end if;
$a$);
select pg_temp.patch('gimi_v122_private.deal_state(uuid,uuid)', $a$v_role = 'buyer' and c.id is not null,$a$, $a$v_role = 'buyer' and c.id is not null and c.proposed_by is distinct from p_uid,$a$);
select pg_temp.patch('gimi_v122_private.deal_state(uuid,uuid)', $a$'decided_at', h.decided_at, 'comment', h.comment,$a$,
  $a$'decided_at', h.decided_at, 'comment', h.comment, 'by', case when h.proposed_by = d.buyer_id then 'buyer' else 'seller' end,$a$);
select pg_temp.patch('gimmi_market.deal_card(uuid,uuid)', $a$    'photo', r.image_paths[1],
$a$, $a$    'photo', r.image_paths[1],
    -- п. 817: версия условий и ответ на «Как передадите товар?», который ждёт решения
    'rev', coalesce((select t.revision from gimi_v122_private.deal_terms t where t.deal_id = d.id), 1),
    'way', gimmi_market.way_card(d.id, p_user),
$a$);
select pg_temp.patch('public.gimi_states_v121()', $a$             s.agreed_at,
$a$, $a$             s.agreed_at,
             case when coalesce(f.stage, 'selected') = 'selected' and d.status = 'selected' then gimmi_market.way_card(d.id, a) end as way, -- п. 817
$a$);
-- «Нужно сделать»: ответ о способе передачи — это шаг в самой сделке, а не отдельное окно «было → стало».
select pg_temp.patch('hochu_guidance_private.outcomes_v33(text,jsonb)', $a$where t.deal_id=d.id and t.status='pending') as pend$a$,
  $a$where t.deal_id=d.id and t.status='pending' and not(f.stage='selected' and gimmi_market.way_ask(d.id) is not null)) as pend$a$);
