-- Откат 20270125030400_gimmi_tasks_waiting.sql (новый аудит, пп. 469, 476, 503, 454): прежний список дел
-- (без просьбы об условиях, задач сотрудника и числа непрочитанных переписок). Данные не меняются.
CREATE OR REPLACE FUNCTION hochu_guidance_private.outcomes_v33(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();r public.requests%rowtype;rid uuid;result jsonb;off integer:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),1000000));
begin
 if a is null or not public.hochu_account_active_v10() then raise exception 'Войди в доступный аккаунт' using errcode='42501';end if;
 if p_action in ('seen','watch_get','watch_set') then
  rid:=(p_data->>'id')::uuid;select * into r from public.requests where id=rid;
  if not found or r.is_hidden or hochu_workspace_private.blocked(a,r.buyer_id) or exists(select 1 from public.hochu_suspensions where user_id=r.buyer_id) or (r.buyer_id<>a and (r.status<>'open' or (r.expires_at is not null and r.expires_at<=now()))) then raise exception 'Желание недоступно' using errcode='42501';end if;
  if p_action='seen' then
   if r.buyer_id<>a and (exists(select 1 from public.offers where seller_id=a) or exists(select 1 from public.profiles where id=a and seller_type='business')) then insert into hochu_guidance_private.seller_views(request_id,viewer_id) values(r.id,a) on conflict do nothing;end if;return '{}'::jsonb;
  end if;
  if r.buyer_id<>a then raise exception 'Только владелец желания' using errcode='42501';end if;
  if p_action='watch_set' then insert into hochu_guidance_private.offer_watches(request_id,buyer_id,enabled) values(r.id,a,coalesce((p_data->>'enabled')::boolean,false)) on conflict(request_id) do update set buyer_id=excluded.buyer_id,enabled=excluded.enabled,updated_at=now();end if;
  return jsonb_build_object('enabled',coalesce((select enabled from hochu_guidance_private.offer_watches where request_id=r.id and buyer_id=a),true),'viewers',(select count(*) from hochu_guidance_private.seller_views v where request_id=r.id and not hochu_workspace_private.blocked(a,v.viewer_id) and not exists(select 1 from public.hochu_suspensions where user_id=v.viewer_id)));
 elsif p_action='prior' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>100 then raise exception 'До 100 предложений';end if;
  return coalesce((select jsonb_agg(o.id) from public.offers o join public.requests q on q.id=o.request_id where o.id in(select value::uuid from jsonb_array_elements_text(p_data->'ids')) and q.buyer_id=a and not q.is_hidden and not hochu_workspace_private.blocked(a,o.seller_id) and not exists(select 1 from public.hochu_suspensions where user_id=o.seller_id) and exists(select 1 from public.deals d where d.buyer_id=a and d.seller_id=o.seller_id and d.status='completed')),'[]'::jsonb);
 elsif p_action='actions' then
  with base as(select d.id,d.request_id,d.offer_id,q.title,d.buyer_id=a as buyer,coalesce(f.stage,case when d.status in ('completed','cancelled') then d.status else 'selected' end) as stage,coalesce(f.buyer_agreed,false) as ba,coalesce(f.seller_agreed,false) as sa,s.proposal_at,s.proposed_by,s.agreed_at,d.selected_at,
    exists(select 1 from hochu_growth_private.cases c where c.deal_id=d.id and c.status='open' and c.opened_by=d.buyer_id) as held,d.buyer_id=a and gimmi_market.deal_ask(d.id) as ask
   from public.deals d join public.requests q on q.id=d.request_id left join hochu_workspace_private.flow f on f.deal_id=d.id left join hochu_guidance_private.schedule s on s.deal_id=d.id
   where a in(d.buyer_id,d.seller_id) and d.status not in('completed','cancelled') and not q.is_hidden and not hochu_workspace_private.blocked(d.buyer_id,d.seller_id) and not exists(select 1 from public.hochu_suspensions where user_id in(d.buyer_id,d.seller_id))),items as(
  select id,request_id,offer_id,title,'date'::text as kind,0 as priority,proposal_at as at from base where proposal_at>now() and proposed_by<>a and stage not in('received','completed','cancelled')
  union all select id,request_id,offer_id,title,case when stage='selected' then 'agree' when not buyer and stage='agreed' then 'handover' when not buyer and stage='started' then 'work_done' when buyer and stage='received' then 'complete' when buyer then 'receive' end,1,selected_at from base where (stage='selected' and not(case when buyer then ba else sa end)) or (not buyer and stage in('agreed','started')) or (buyer and not held and (ask or stage in('ready','shipped','work_done','received')))
  -- п. 452: открытый спор — дело обеих сторон, в том числе по завершённой сделке.
  union all select d.id,d.request_id,d.offer_id,q.title,'case',0,c.created_at from hochu_growth_private.cases c join public.deals d on d.id=c.deal_id join public.requests q on q.id=d.request_id where c.status='open' and a in(d.buyer_id,d.seller_id) and not q.is_hidden
  union all select c.id,null::uuid,null::uuid,'Личный чат: непрочитанные сообщения','chat',0,min(m.created_at) from public.hochu_direct_chats_v237 c join public.hochu_direct_messages_v237 m on m.chat_id=c.id and m.sender_id<>a and m.read_at is null where a in(c.user_low,c.user_high) and not hochu_workspace_private.blocked(c.user_low,c.user_high) and not exists(select 1 from public.hochu_suspensions where user_id in(c.user_low,c.user_high)) group by c.id
  union all select id,request_id,offer_id,title,'due',2,agreed_at from base where agreed_at<=now() and stage not in('received','completed','cancelled')),
  paged as(select * from items order by priority,at,id,kind offset off limit 31)
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select * from paged order by priority,at,id,kind limit 30)x),'[]'::jsonb),'more',(select count(*)>30 from paged)) into result;return result;
 end if;
 raise exception 'Неизвестное действие';
end$function$;
