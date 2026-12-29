-- Откат 20270130100000_gimmi_deal_way.sql: прежний вопрос о доставке. Уже записанные ответы остаются в истории условий.
-- Незакрытые ответы покупателя прежний сервер не понимает: они помечаются отозванными, строки не удаляются.
set lock_timeout = '5s';
update gimi_v122_private.term_changes t set status = 'withdrawn', decided_at = clock_timestamp()
  from public.deals d where d.id = t.deal_id and t.status = 'pending' and t.proposed_by = d.buyer_id;
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('hochu_guidance_private.outcomes_v33(text,jsonb)', $a$where t.deal_id=d.id and t.status='pending' and not(f.stage='selected' and gimmi_market.way_ask(d.id) is not null)) as pend$a$, $a$where t.deal_id=d.id and t.status='pending') as pend$a$);
select pg_temp.back('public.gimi_states_v121()', $a$             s.agreed_at,
             case when coalesce(f.stage, 'selected') = 'selected' and d.status = 'selected' then gimmi_market.way_card(d.id, a) end as way, -- п. 817
$a$, $a$             s.agreed_at,
$a$);
select pg_temp.back('gimmi_market.deal_card(uuid,uuid)', $a$    'photo', r.image_paths[1],
    -- п. 817: версия условий и ответ на «Как передадите товар?», который ждёт решения
    'rev', coalesce((select t.revision from gimi_v122_private.deal_terms t where t.deal_id = d.id), 1),
    'way', gimmi_market.way_card(d.id, p_user),
$a$, $a$    'photo', r.image_paths[1],
$a$);
select pg_temp.back('gimi_v122_private.deal_state(uuid,uuid)', $a$'decided_at', h.decided_at, 'comment', h.comment, 'by', case when h.proposed_by = d.buyer_id then 'buyer' else 'seller' end,$a$, $a$'decided_at', h.decided_at, 'comment', h.comment,$a$);
select pg_temp.back('gimi_v122_private.deal_state(uuid,uuid)', $a$v_role = 'buyer' and c.id is not null and c.proposed_by is distinct from p_uid,$a$, $a$v_role = 'buyer' and c.id is not null,$a$);
select pg_temp.back('public.gimi_deal_terms_v122(text,jsonb)', $a$raise exception 'Ответить на изменение условий может покупатель' using errcode = '42501'; end if;
  if c.proposed_by = v_uid then raise exception 'На твоё предложение отвечает вторая сторона' using errcode = '42501'; end if;
  if p_action = 'accept' and c.status = 'pending' and gimmi_market.way_ask(v_deal) is not null and coalesce(f.stage, '') in ('selected', 'agreed') then
    return gimi_v122_private.deal_way(v_deal, v_uid, p_data || '{"way": "accept"}'); -- п. 817: согласие со способом передачи сразу согласует условия
  end if;
$a$, $a$raise exception 'Ответить на изменение условий может покупатель' using errcode = '42501'; end if;
$a$);
select pg_temp.back('public.gimi_deal_terms_v122(text,jsonb)', $a$perform gimmi_market.notice_done(array[d.buyer_id, d.seller_id], d.offer_id, x) from unnest(array['Продавец предложил изменить условия сделки', 'Сделка · как передать товар']) x; -- аудит 116, п. 650
$a$, $a$perform gimmi_market.notice_done(array[d.buyer_id], d.offer_id, 'Продавец предложил изменить условия сделки'); -- аудит 116, п. 650
$a$);
select pg_temp.back('public.gimi_deal_terms_v122(text,jsonb)', $a$    if c.status <> 'pending' then raise exception 'Покупатель уже ответил на это предложение' using errcode = '40001'; end if;
    if c.proposed_by = d.buyer_id and v_role = 'seller' then raise exception 'Это предложение покупателя: ответь на него в сделке' using errcode = '42501'; end if;
$a$, $a$    if c.status <> 'pending' then raise exception 'Покупатель уже ответил на это предложение' using errcode = '40001'; end if;
$a$);
select pg_temp.back('public.gimi_deal_terms_v122(text,jsonb)', $a$    if c.proposed_by is distinct from v_uid and v_role <> 'seller' then raise exception 'Отозвать предложение может продавец'$a$, $a$    if v_role <> 'seller' then raise exception 'Отозвать предложение может продавец'$a$);
select pg_temp.back('public.gimi_deal_terms_v122(text,jsonb)', $a$  if p_action = 'way' then return gimi_v122_private.deal_way(v_deal, v_uid, p_data); end if; -- п. 817: ответ на вопрос «Как передадите товар?»
  select * into f from hochu_workspace_private.flow where deal_id = v_deal;
$a$, $a$  select * into f from hochu_workspace_private.flow where deal_id = v_deal;
$a$);
select pg_temp.back('public.gimi_deal_terms_v122(text,jsonb)', $a$'withdraw', 'agree', 'way') then$a$, $a$'withdraw', 'agree') then$a$);
drop function gimi_v122_private.deal_way(uuid, uuid, jsonb);
drop function gimmi_market.way_card(uuid, uuid);
drop function gimmi_market.way_ask(uuid);
drop function gimmi_market.way_text(text, bigint);
drop function gimmi_market.way_of(text);
