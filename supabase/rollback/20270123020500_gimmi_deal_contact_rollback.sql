-- Откат 20270123020500_gimmi_deal_contact.sql (новый аудит, п. 477): сделка и чат снова не говорят, что общение закрыто.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('hochu_guidance_private.chat_tools_v37(text,jsonb)',
  $$or (v_kind<>'offer' and hochu_workspace_private.blocked(lo,hi)) or$$,
  $$or hochu_workspace_private.blocked(lo,hi) or$$);
select pg_temp.patch('hochu_guidance_private.api(text,jsonb)',
  $$'active',v_deal.status not in ('completed','cancelled') and not hochu_workspace_private.blocked(v_actor,v_other) and$$,
  $$'active',v_deal.status not in ('completed','cancelled') and$$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'case',gimmi_market.deal_case(d.id,actor),'contact',gimmi_market.contact_closed(actor,case when is_buyer then d.seller_id else d.buyer_id end),$$,
  $$'case',gimmi_market.deal_case(d.id,actor),$$);
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$if not hochu_comfort_private.access(k,ctx,a) and not (p_action='voice_meta' and gimmi_market.own_chat(k,ctx,a)) then raise exception 'Переписка недоступна'$$,
  $$if not hochu_comfort_private.access(k,ctx,a) then raise exception 'Переписка недоступна'$$);
select pg_temp.patch('hochu_comfort_private.api(text,jsonb)',
  $$ if not hochu_comfort_private.access(k,ctx,a) and not (p_action='chat_meta' and gimmi_market.own_chat(k,ctx,a)) then raise exception 'Переписка недоступна'$$,
  $$ if not hochu_comfort_private.access(k,ctx,a) then raise exception 'Переписка недоступна'$$);

drop function public.gimmi_chat_closed(uuid);
drop function gimmi_market.own_chat(text, uuid, uuid);
drop function gimmi_market.contact_closed(uuid, uuid);
