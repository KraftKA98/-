-- ГИММИ 164 (новый аудит, пп. 469, 476, 503, 454): «Нужно сделать» показывает всё, что ждёт именно этого человека.
--   • п. 476: просьба продавца изменить условия — дело покупателя, пока он не ответил (а не только уведомление);
--     спор стоит первым, а «Указать передачу» у продавца не показывается, пока идёт спор, открытый покупателем;
--   • п. 503: задача сотрудника магазина (подготовить, выдать) — в его «Моих делах», только по своему действующему назначению;
--   • п. 469: у строки есть раздел и первое фото желания, у предложенной даты и у шага сделки — номер версии
--     (чтобы согласиться на дату или подтвердить получение прямо из списка; сервер сверяет его, как и раньше);
--   • п. 454: ключ chats — непрочитанные сообщения в переписках по предложениям (число у «Чатов»).
-- Уже выложенный сайт: строки незнакомого вида (terms, staff) и новые ключи он пропускает; из прежних строк пропали
-- «Подтвердить условия» у покупателя с неотвеченной просьбой и «Указать передачу» у продавца при споре покупателя.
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
  -- Новый аудит, пп. 469, 476, 503, 454: у строки есть раздел и первое фото желания (category, photo) и подробности (info);
  -- новые дела: terms — продавец просит изменить условия (покупателю, пока не ответит), staff — задача сотрудника магазина;
  -- chats — непрочитанное в переписках по предложениям. Прежний сайт незнакомые строки и ключи пропускает.
  with base as(select d.id,d.request_id,d.offer_id,q.title,q.category,q.image_paths[1] as photo,d.buyer_id=a as buyer,coalesce(f.stage,case when d.status in ('completed','cancelled') then d.status else 'selected' end) as stage,coalesce(f.buyer_agreed,false) as ba,coalesce(f.seller_agreed,false) as sa,s.proposal_at,s.proposed_by,s.agreed_at,s.revision as srev,coalesce(f.revision,0) as frev,d.selected_at,
    exists(select 1 from hochu_growth_private.cases c where c.deal_id=d.id and c.status='open' and c.opened_by=d.buyer_id) as held,d.buyer_id=a and gimmi_market.deal_ask(d.id) as ask,
    (select jsonb_build_object('change',t.id,'old',t.old_price,'new',t.new_price,'at',t.created_at) from gimi_v122_private.term_changes t where t.deal_id=d.id and t.status='pending') as pend
   from public.deals d join public.requests q on q.id=d.request_id left join hochu_workspace_private.flow f on f.deal_id=d.id left join hochu_guidance_private.schedule s on s.deal_id=d.id
   where a in(d.buyer_id,d.seller_id) and d.status not in('completed','cancelled') and not q.is_hidden and not hochu_workspace_private.blocked(d.buyer_id,d.seller_id) and not exists(select 1 from public.hochu_suspensions where user_id in(d.buyer_id,d.seller_id))),items as(
  select id,request_id,offer_id,title,category,photo,'date'::text as kind,0 as priority,proposal_at as at,jsonb_build_object('rev',srev) as info from base where proposal_at>now() and proposed_by<>a and stage not in('received','completed','cancelled')
  -- п. 476: пока покупатель не ответил на просьбу об условиях, «Подтвердить условия» ему не показываем (сервер всё равно откажет);
  -- пока идёт спор, открытый покупателем, продавцу не показываем «Указать передачу» — сначала спор.
  union all select id,request_id,offer_id,title,category,photo,case when stage='selected' then 'agree' when not buyer and stage='agreed' then 'handover' when not buyer and stage='started' then 'work_done' when buyer and stage='received' then 'complete' when buyer then 'receive' end,1,selected_at,jsonb_build_object('rev',frev) from base where (stage='selected' and not(case when buyer then ba else sa end) and not(buyer and pend is not null)) or (not buyer and not held and stage in('agreed','started')) or (buyer and not held and (ask or stage in('ready','shipped','work_done','received')))
  union all select id,request_id,offer_id,title,category,photo,'terms',0,(pend->>'at')::timestamptz,pend-'at' from base where buyer and pend is not null and stage in('selected','agreed','ready','shipped','started','work_done')
  -- п. 452: открытый спор — дело обеих сторон, в том числе по завершённой сделке; п. 476: он стоит первым.
  union all select d.id,d.request_id,d.offer_id,q.title,q.category,q.image_paths[1],'case',-1,c.created_at,jsonb_build_object('mine',c.opened_by=a,'by',case when c.opened_by=d.buyer_id then 'buyer' else 'seller' end) from hochu_growth_private.cases c join public.deals d on d.id=c.deal_id join public.requests q on q.id=d.request_id where c.status='open' and a in(d.buyer_id,d.seller_id) and not q.is_hidden
  union all select c.id,null::uuid,null::uuid,'Личный чат: непрочитанные сообщения',null::text,null::text,'chat',0,min(m.created_at),null::jsonb from public.hochu_direct_chats_v237 c join public.hochu_direct_messages_v237 m on m.chat_id=c.id and m.sender_id<>a and m.read_at is null where a in(c.user_low,c.user_high) and not hochu_workspace_private.blocked(c.user_low,c.user_high) and not exists(select 1 from public.hochu_suspensions where user_id in(c.user_low,c.user_high)) group by c.id
  union all select id,request_id,offer_id,title,category,photo,'due',2,agreed_at,null::jsonb from base where agreed_at<=now() and stage not in('received','completed','cancelled')
  -- п. 503: задача сотрудника магазина — только своё действующее назначение (те же условия, что у gimi_v120_private.assigned)
  -- и только пока по ней есть что отметить (те же шаги, что в окне сотрудника, gimi_v120_private.employee_view).
  union all select dl.id,dl.request_id,dl.offer_id,rq.title,rq.category,rq.image_paths[1],'staff',1,g.assigned_at,jsonb_build_object('shop',sh.name,'step',w.step)
   from gimi_v120_private.assignments g
   join public.deals dl on dl.id=g.deal_id and dl.status='selected'
   join public.requests rq on rq.id=dl.request_id
   join hochu_growth_private.shops sh on sh.id=g.shop_id and sh.owner_id=dl.seller_id
   join hochu_workspace_private.flow fl on fl.deal_id=g.deal_id
   left join hochu_workspace_private.category_map cm on cm.category=rq.category
   cross join lateral(select case
     when 'prepare'=any(g.tasks) and fl.stage='agreed' then case when coalesce(cm.service,false) then 'started' else 'ready' end
     when 'handout'=any(g.tasks) and not coalesce(cm.service,false) and fl.stage in('agreed','ready') then 'shipped'
     when 'handout'=any(g.tasks) and coalesce(cm.service,false) and fl.stage='started' then 'work_done' end as step) w
   where g.employee_id=a and g.ended_at is null and a not in(dl.buyer_id,dl.seller_id) and gimi_v120_private.member_ok(g.shop_id,a) and w.step is not null),
  paged as(select * from items order by priority,at,id,kind offset off limit 31)
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select * from paged order by priority,at,id,kind limit 30)x),'[]'::jsonb),'more',(select count(*)>30 from paged),'chats',gimmi_market.chat_unread(a)) into result;return result;
 end if;
 raise exception 'Неизвестное действие';
end$function$;
