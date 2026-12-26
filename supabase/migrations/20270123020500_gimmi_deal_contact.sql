-- Новый аудит, п. 477: одна сторона закрыла общение посреди сделки — сказать об этом и дать выход.
-- Было: сделка выглядела живой, а сводка передачи, чат и дата отвечали ошибкой без причины.
-- Стало: deal_get отдаёт contact — кто закрыл общение (me, other) или что второй аккаунт удаляется (gone); для чата — функция
-- gimmi_chat_closed; дату при закрытом общении окно не предлагает; ранние сообщения своей переписки по предложению читаются
-- (сами сообщения правило таблицы и так отдаёт участнику). Писать, звонить и согласовывать дату по-прежнему нельзя.
-- Совместимость: новое поле выложенный сайт не читает.
-- Откат: supabase/rollback/20270123020500_gimmi_deal_contact_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Кто закрыл общение глазами p_me: свою блокировку можно снять самому, поэтому она названа первой.
create or replace function gimmi_market.contact_closed(p_me uuid, p_other uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from hochu_deletion_private.markers m where m.user_id = p_other) then 'gone'
    when exists (select 1 from hochu_workspace_private.blocks b where b.owner_id = p_me and b.other_id = p_other) then 'me'
    when exists (select 1 from hochu_workspace_private.blocks b where b.owner_id = p_other and b.other_id = p_me) then 'other' end
$$;
revoke all on function gimmi_market.contact_closed(uuid, uuid) from public, anon, authenticated;

create or replace function public.gimmi_chat_closed(p_offer_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare a uuid := auth.uid(); v_buyer uuid; v_seller uuid;
begin
  select r.buyer_id, o.seller_id into v_buyer, v_seller from public.offers o join public.requests r on r.id = o.request_id where o.id = p_offer_id;
  if a is null or v_buyer is null or a not in (v_buyer, v_seller) then raise exception 'Переписка недоступна' using errcode = '42501'; end if;
  return coalesce(gimmi_market.contact_closed(a, case when a = v_buyer then v_seller else v_buyer end), '');
end $$;
revoke all on function public.gimmi_chat_closed(uuid) from public, anon;
grant execute on function public.gimmi_chat_closed(uuid) to authenticated;

-- Своя переписка по предложению: ответы, закреплённые и голосовые в ней видны и после того, как общение закрыто.
create or replace function gimmi_market.own_chat(p_kind text, p_offer uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_kind = 'offer' and exists (select 1 from public.offers o join public.requests r on r.id = o.request_id
    where o.id = p_offer and p_user in (o.seller_id, r.buyer_id) and not r.is_hidden)
$$;
revoke all on function gimmi_market.own_chat(text, uuid, uuid) from public, anon, authenticated;
select pg_temp.patch('hochu_comfort_private.api(text,jsonb)',
  $$ if not hochu_comfort_private.access(k,ctx,a) then raise exception 'Переписка недоступна'$$,
  $$ if not hochu_comfort_private.access(k,ctx,a) and not (p_action='chat_meta' and gimmi_market.own_chat(k,ctx,a)) then raise exception 'Переписка недоступна'$$);
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$if not hochu_comfort_private.access(k,ctx,a) then raise exception 'Переписка недоступна'$$,
  $$if not hochu_comfort_private.access(k,ctx,a) and not (p_action='voice_meta' and gimmi_market.own_chat(k,ctx,a)) then raise exception 'Переписка недоступна'$$);

select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'case',gimmi_market.deal_case(d.id,actor),$$,
  $$'case',gimmi_market.deal_case(d.id,actor),'contact',gimmi_market.contact_closed(actor,case when is_buyer then d.seller_id else d.buyer_id end),$$);
select pg_temp.patch('hochu_guidance_private.api(text,jsonb)',
  $$'active',v_deal.status not in ('completed','cancelled') and$$,
  $$'active',v_deal.status not in ('completed','cancelled') and not hochu_workspace_private.blocked(v_actor,v_other) and$$);
select pg_temp.patch('hochu_guidance_private.chat_tools_v37(text,jsonb)',
  $$or hochu_workspace_private.blocked(lo,hi) or$$,
  $$or (v_kind<>'offer' and hochu_workspace_private.blocked(lo,hi)) or$$);
