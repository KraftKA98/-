-- ГИММИ (новый аудит, п. 564): предложение, не прошедшее проверку, не доходит до покупателя и до сделки.
-- Задержанное или отклонённое модератором предложение пропадало из списка покупателя (правило доступа к offers),
-- но функции с правами владельца отдавали его дальше: условия и цену (gimi_selection_v122), счётчик, наличие,
-- «персональную скидку» и сообщение продавца с уведомлениями, а согласие и выбор создавали сделку. После этого
-- модератор уже не мог его скрыть.
--   1. Три сторожа на записи (их не обойти ни одной функцией): сделка, сообщение, скидка/автоторг по предложению,
--      которое не прошло проверку, — отказ с понятным текстом. В начатой сделке переписка продолжается.
--   2. Автору желания не уходит ни одно уведомление о таком предложении (скидка, сообщение, наличие и любые будущие).
--   3. Чтение: условия, наличие, список скидок, счётчики — без предложений на проверке.
--   4. Модератор может скрыть предложение и при начатой сделке; сделка не отменяется, обе стороны предупреждены.
--      Покупатель этой сделки по-прежнему видит предложение и переписку (иначе сделка для него «исчезает»: правила
--      доступа к сообщениям читают offers). Отменят сделку — предложение скрывается и у него.
-- «Прошло проверку» везде одно и то же: public.gimmi_offer_visible_v151; «можно показывать покупателю» —
-- gimmi_market.offer_open: прошло проверку либо по нему есть неотменённая сделка.

create or replace function gimmi_market.offer_open(p_offer uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select public.gimmi_offer_visible_v151(p_offer)
      or exists (select 1 from public.deals d where d.offer_id = p_offer and d.status <> 'cancelled')
$function$;
revoke all on function gimmi_market.offer_open(uuid) from public, anon, authenticated;

-- Правило доступа: к прежним трём случаям (продавец, администратор, прошло проверку) добавлен покупатель своей
-- неотменённой сделки. Раньше такого состояния не было: предложение со сделкой скрыть было нельзя.
alter policy gimmi_safety_hold_v151 on public.offers using (
  seller_id = (select auth.uid()) or (select public.hochu_is_admin()) or public.gimmi_offer_visible_v151(id)
  or exists (select 1 from public.deals d where d.offer_id = offers.id and d.buyer_id = (select auth.uid()) and d.status <> 'cancelled'));

create or replace function gimmi_market.offer_review_guard()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if new.offer_id is null or public.gimmi_offer_visible_v151(new.offer_id) then return new; end if;
  if tg_table_name = 'deals' then
    raise exception 'Предложение на проверке: выбрать его можно после решения модератора' using errcode = '55000', hint = 'offer_on_review';
  elsif tg_table_name = 'messages' then
    -- В начатой сделке стороны продолжают переписку; служебные записи (без пользователя) не трогаем.
    if auth.uid() is null or gimmi_market.offer_open(new.offer_id) then return new; end if;
    raise exception 'Предложение на проверке: написать по нему можно после решения модератора' using errcode = '55000', hint = 'offer_on_review';
  elsif tg_table_name = 'quotes' then
    -- Закрыть, отклонить или просрочить вариант можно; создать новый, согласиться и выбрать — нет.
    if tg_op = 'UPDATE' and not ((new.status in ('approved', 'selecting', 'selected') and new.status is distinct from old.status)
        or (new.buyer_ok and not old.buyer_ok) or (new.seller_ok and not old.seller_ok)) then return new; end if;
    raise exception 'Предложение на проверке: скидка и автоторг будут доступны после решения модератора' using errcode = '55000', hint = 'offer_on_review';
  end if;
  return new;
end $function$;
revoke all on function gimmi_market.offer_review_guard() from public, anon, authenticated;

drop trigger if exists a_offer_review_guard on public.deals;
create trigger a_offer_review_guard before insert on public.deals
  for each row execute function gimmi_market.offer_review_guard();
drop trigger if exists a10_offer_review_guard on public.messages;
create trigger a10_offer_review_guard before insert on public.messages
  for each row execute function gimmi_market.offer_review_guard();
drop trigger if exists a_offer_review_guard on hochu_growth_private.quotes;
create trigger a_offer_review_guard before insert or update on hochu_growth_private.quotes
  for each row execute function gimmi_market.offer_review_guard();

-- Уведомление автору желания о предложении, которое он не видит, не создаётся (строка молча пропускается).
-- Продавец, модераторы и стороны начатой сделки получают свои уведомления как раньше.
create or replace function gimmi_market.offer_review_notice()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if new.offer_id is null or gimmi_market.offer_open(new.offer_id) then return new; end if;
  if exists (select 1 from public.offers o join public.requests r on r.id = o.request_id
              where o.id = new.offer_id and r.buyer_id = new.recipient_id and o.seller_id <> new.recipient_id)
     and not exists (select 1 from public.hochu_admins a where a.user_id = new.recipient_id) then
    return null;
  end if;
  return new;
end $function$;
revoke all on function gimmi_market.offer_review_notice() from public, anon, authenticated;

drop trigger if exists a_offer_review_notice on public.notifications;
create trigger a_offer_review_notice before insert on public.notifications
  for each row execute function gimmi_market.offer_review_notice();

-- Чтение и действия: тела функций — со стенда, добавлена только проверка «прошло проверку».

CREATE OR REPLACE FUNCTION public.gimi_selection_v122(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_offer uuid := gimi_v122_private.as_uuid(p_data ->> 'offer_id');
  o public.offers%rowtype;
  r public.requests%rowtype;
  d public.deals%rowtype;
  v_now jsonb;
  v_state jsonb;
begin
  if v_uid is null or not public.hochu_account_active_v10() then raise exception 'Войди в доступный аккаунт' using errcode = '42501'; end if;
  -- Новый аудит, п. 558: пустое действие отклоняется сразу («null not in (…)» не даёт «да», и проверка молчала).
  if p_action is null or p_action not in ('terms', 'select') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  select * into o from public.offers where id = v_offer;
  if not found then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  if p_action = 'select' then
    select * into r from public.requests where id = o.request_id for update;   -- общий замок выбора, ставок и правок желания
  else
    select * into r from public.requests where id = o.request_id;
  end if;
  if not found or v_uid not in (r.buyer_id, o.seller_id) then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  if p_action = 'select' and v_uid <> r.buyer_id then raise exception 'Выбрать предложение может только покупатель' using errcode = '42501'; end if;

  select * into d from public.deals where request_id = r.id;
  if p_action = 'select' and d.id is not null then
    if d.offer_id = o.id and d.buyer_id = v_uid then
      return jsonb_build_object('ok', true, 'repeated', true, 'deal_id', d.id);
    end if;
    raise exception 'Продавец уже выбран' using errcode = '23505';
  end if;
  if p_action = 'select' then select * into o from public.offers where id = v_offer for update; end if;
  -- Новый аудит, п. 564: пока предложение не прошло проверку, покупателю не отдаются ни цена, ни условия, выбрать его нельзя.
  if v_uid <> o.seller_id and not gimmi_market.offer_open(o.id) then
    raise exception 'Предложение на проверке' using errcode = '55000', hint = 'offer_on_review';
  end if;

  v_now := gimi_v122_private.offer_version(o.id);
  v_state := jsonb_build_object(
    'offer_id', o.id, 'request_id', r.id, 'version', v_now,
    'unit', gimi_v122_private.unit(o.price, o.description, null),
    'title', r.title, 'category', r.category, 'is_buyer', v_uid = r.buyer_id,
    'seller_name', coalesce((select p.display_name from public.profiles p where p.id = o.seller_id), 'Продавец'),
    'deal_id', d.id,
    'blockers', gimi_v122_private.blockers(o.id));
  if p_action = 'terms' then return v_state; end if;

  if jsonb_typeof(p_data -> 'expected') is distinct from 'object' or (p_data -> 'expected') <> v_now then
    return v_state || jsonb_build_object('ok', false, 'changed', true);
  end if;
  perform gimi_buyer_private.select_offer(o.id, o.price, o.description);
  select * into d from public.deals where request_id = r.id;
  return jsonb_build_object('ok', true, 'repeated', false, 'deal_id', d.id);
end $function$;

CREATE OR REPLACE FUNCTION hochu_growth_private.quote_api(p_action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare actor uuid:=auth.uid();id uuid;o public.offers%rowtype;r public.requests%rowtype;q hochu_growth_private.quotes%rowtype;amount numeric;maximum numeric;minimum numeric;deadline timestamptz;deal uuid;result jsonb;
begin
 if p_action='quotes_list' then
  return coalesce((select jsonb_agg(x) from(select _sql_q.id,_sql_q.offer_id,_sql_q.origin,_sql_q.price,_sql_q.base_price,_sql_q.expires_at,_sql_q.buyer_ok,_sql_q.seller_ok,case when _sql_q.expires_at<=clock_timestamp() and _sql_q.status in ('offered','approved') then 'expired' else _sql_q.status end as status,_sql_q.deal_id,_sql_q.created_at,_sql_r.title,_sql_r.id as request_id,(_sql_r.buyer_id=actor) as is_buyer,_sql_pr.display_name as seller_name from hochu_growth_private.quotes _sql_q join public.offers _sql_o on _sql_o.id=_sql_q.offer_id join public.requests _sql_r on _sql_r.id=_sql_o.request_id left join public.profiles _sql_pr on _sql_pr.id=_sql_o.seller_id where actor in (_sql_o.seller_id,_sql_r.buyer_id) and (actor=_sql_o.seller_id or public.gimmi_offer_visible_v151(_sql_o.id)) order by _sql_q.created_at desc limit 100)x),'[]'::jsonb);
 end if;
 if p_action in ('quote_accept','quote_select','quote_decline') then
  id:=(p->>'quote_id')::uuid;select * into q from hochu_growth_private.quotes where quotes.id=id;
  select * into o from public.offers where offers.id=q.offer_id;select * into r from public.requests where requests.id=o.request_id for update;
  if r.id is null or actor not in (o.seller_id,r.buyer_id) then raise exception 'Предложение недоступно' using errcode='42501';end if;
  select * into q from hochu_growth_private.quotes where quotes.id=id for update;
 else
  id:=(p->>'offer_id')::uuid;select * into o from public.offers where offers.id=id;select * into r from public.requests where requests.id=o.request_id for update;
  if r.id is null or actor not in (o.seller_id,r.buyer_id) then raise exception 'Предложение недоступно' using errcode='42501';end if;
 end if;
 select * into o from public.offers where offers.id=o.id for update;
 -- Новый аудит, п. 564: по предложению, не прошедшему проверку, нет ни скидок, ни автоторга, ни согласия с условиями.
 -- Продавец может только посмотреть свои настройки и отозвать свой вариант.
 if not public.gimmi_offer_visible_v151(o.id) and not (actor=o.seller_id and p_action in ('auto_get','quote_decline')) then
  raise exception 'Предложение на проверке: скидка и автоторг будут доступны после решения модератора' using errcode='55000',hint='offer_on_review';
 end if;
 if p_action='auto_get' then
  return jsonb_build_object('offer_id',o.id,'request_id',r.id,'is_buyer',actor=r.buyer_id,'enabled',case when actor=r.buyer_id then coalesce((select enabled from hochu_growth_private.auto_buyers where request_id=r.id),false) else coalesce((select enabled from hochu_growth_private.auto_sellers where offer_id=o.id),false) end,'own_limit',case when actor=r.buyer_id then (select a.maximum from hochu_growth_private.auto_buyers a where request_id=r.id) else (select ff.amount from hochu_workspace_private.floors ff where ff.offer_id=o.id) end,'own_price',o.price);
 end if;
 if r.status<>'open' or r.is_hidden or (r.expires_at is not null and r.expires_at<=clock_timestamp()) or exists(select 1 from public.deals where request_id=r.id) or hochu_workspace_private.blocked(r.buyer_id,o.seller_id) or exists(select 1 from public.hochu_suspensions where user_id in (r.buyer_id,o.seller_id)) then raise exception 'Желание больше не принимает предложения' using errcode='42501';end if;
 if exists(select 1 from hochu_auction_private.auctions where request_id=r.id) then raise exception 'Закрытые соглашения доступны вне аукционов. В торгах используй обычную ставку';end if;
 if p_action='auto_set' then
  amount:=nullif(p->>'amount','')::numeric;
  if amount is null or amount<1 or amount>1000000000 or amount<>round(amount,2) then raise exception 'Укажи предел от 1 до 1 000 000 000 ₽';end if;
  if actor=r.buyer_id then
   insert into hochu_growth_private.auto_buyers(request_id,maximum,enabled) values(r.id,amount,coalesce((p->>'enabled')::boolean,true)) on conflict(request_id) do update set maximum=excluded.maximum,enabled=excluded.enabled;
   update hochu_growth_private.quotes set status='expired' where origin='auto' and status in ('offered','approved') and offer_id in(select offers.id from public.offers where request_id=r.id);
  else
   perform hochu_workspace_private.api('floor_set',jsonb_build_object('offer_id',o.id,'amount',amount));
   insert into hochu_growth_private.auto_sellers(offer_id,enabled) values(o.id,coalesce((p->>'enabled')::boolean,true)) on conflict(offer_id) do update set enabled=excluded.enabled;
   update hochu_growth_private.quotes set status='expired' where origin='auto' and status in ('offered','approved') and offer_id=o.id;
  end if;return hochu_growth_private.quote_api('auto_get',jsonb_build_object('offer_id',o.id));
 elsif p_action in ('auto_compute','discount_create') then
  if p_action='auto_compute' then
   select a.maximum into maximum from hochu_growth_private.auto_buyers a where request_id=r.id and enabled;
   select f.amount into minimum from hochu_workspace_private.floors f join hochu_growth_private.auto_sellers a using(offer_id) where f.offer_id=o.id and a.enabled;
   if maximum is null or minimum is null then return jsonb_build_object('matched',false,'message','Обе стороны должны включить автоторг');end if;
   if maximum<minimum then return jsonb_build_object('matched',false,'message','Совместимого варианта пока нет');end if;
   select max(round(o.price*n/20,2)) into amount from generate_series(1,20)n where round(o.price*n/20,2) between minimum and maximum;
   if amount is null then return jsonb_build_object('matched',false,'message','Совместимого варианта на ценовой сетке пока нет');end if;deadline:=clock_timestamp()+interval '24 hours';
  else
   if actor<>o.seller_id then raise exception 'Скидку создаёт продавец' using errcode='42501';end if;
   amount:=(p->>'price')::numeric;deadline:=clock_timestamp()+make_interval(hours=>coalesce((p->>'hours')::integer,24));
   if amount is null or amount<1 or amount>=o.price or amount<>round(amount,2) or deadline>clock_timestamp()+interval '7 days' or deadline<=clock_timestamp() then raise exception 'Скидка должна быть ниже цены, срок — 1–168 часов';end if;
   if amount<(select f.amount from hochu_workspace_private.floors f where f.offer_id=o.id) then raise exception 'Скидка ниже твоего личного предела цены';end if;
   if (select count(*) from hochu_growth_private.quotes where origin='discount' and offer_id in(select offers.id from public.offers where seller_id=actor) and created_at>clock_timestamp()-interval '24 hours')>=20 then raise exception 'До 20 персональных скидок в сутки';end if;
  end if;
  select * into q from hochu_growth_private.quotes where offer_id=o.id and origin=case when p_action='auto_compute' then 'auto' else 'discount' end and status in ('offered','approved') and expires_at>clock_timestamp() and price=amount and base_price=o.price order by created_at desc limit 1;
  if q.id is null then
   if p_action='auto_compute' and (select count(*) from hochu_growth_private.quotes where offer_id=o.id and origin='auto' and created_at>clock_timestamp()-interval '24 hours')>=5 then raise exception 'До 5 новых вариантов автоторга на предложение за сутки';end if;
   update hochu_growth_private.quotes set status='expired' where offer_id=o.id and status in ('offered','approved') and origin=case when p_action='auto_compute' then 'auto' else 'discount' end;
   insert into hochu_growth_private.quotes(offer_id,origin,price,base_price,expires_at,seller_ok) values(o.id,case when p_action='auto_compute' then 'auto' else 'discount' end,amount,o.price,least(deadline,coalesce(r.expires_at,deadline)),p_action='discount_create') returning * into q;
   if p_action='discount_create' then insert into public.notifications(recipient_id,request_id,offer_id,title,body) values(r.buyer_id,r.id,o.id,'Персональная закрытая скидка','Продавец предложил персональные условия. Они доступны только тебе и продавцу.');end if;
  end if;return jsonb_build_object('matched',true,'quote_id',q.id,'price',q.price);
 elsif p_action in ('quote_accept','quote_select','quote_decline') then
  if q.status not in ('offered','approved') or q.expires_at<=clock_timestamp() or q.base_price<>o.price then raise exception 'Условия устарели. Запроси новое предложение';end if;
  if q.price<(select f.amount from hochu_workspace_private.floors f where f.offer_id=o.id) then raise exception 'Минимум продавца изменился. Запроси новые условия';end if;
  if q.origin='auto' and not exists(select 1 from hochu_growth_private.auto_buyers b join hochu_growth_private.auto_sellers _sql_s on _sql_s.offer_id=o.id join hochu_workspace_private.floors f on f.offer_id=o.id where b.request_id=r.id and b.enabled and _sql_s.enabled and q.price<=b.maximum and q.price>=f.amount) then raise exception 'Скрытые пределы изменились';end if;
  if p_action='quote_decline' then update hochu_growth_private.quotes set status='declined' where quotes.id=q.id;return '{}'::jsonb;end if;
  if p_action='quote_accept' then
   update hochu_growth_private.quotes set buyer_ok=buyer_ok or actor=r.buyer_id,seller_ok=seller_ok or actor=o.seller_id where quotes.id=q.id;
   update hochu_growth_private.quotes set status='approved' where quotes.id=q.id and buyer_ok and seller_ok;return '{}'::jsonb;
  end if;
  if actor<>r.buyer_id or not q.buyer_ok or not q.seller_ok or q.status<>'approved' then raise exception 'Покупатель выбирает вариант после согласия обеих сторон' using errcode='42501';end if;
  update hochu_growth_private.quotes set status='selecting' where quotes.id=q.id;
  deal:=public.hochu_select_offer_v8(o.id);
  update hochu_growth_private.quotes set status='selected',deal_id=deal where quotes.id=q.id;
  update hochu_growth_private.quotes set status='expired' where offer_id in(select offers.id from public.offers where request_id=r.id) and status in ('offered','approved');
  return jsonb_build_object('deal_id',deal);
 end if;raise exception 'Неизвестное действие переговоров';
end$function$;

CREATE OR REPLACE FUNCTION public.gimmi_offer_counts_v158(p_ids uuid[])
 RETURNS TABLE(id uuid, n integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid := auth.uid();
begin
  if v_actor is not null and not public.hochu_account_active_v10() then raise exception 'Аккаунт недоступен' using errcode = '42501'; end if;
  if cardinality(p_ids) > 20000 then raise exception 'Слишком много желаний за запрос' using errcode = '22023'; end if;
  return query
  select r.id, count(o.id)::integer
  from public.requests r
  left join public.offers o on o.request_id = r.id and not exists (select 1 from public.hochu_suspensions s where s.user_id = o.seller_id)
    -- Новый аудит, п. 564: предложения, не прошедшие проверку, в счётчик не идут — покупатель их не видит.
    and (not exists (select 1 from gimmi_v151_safety.queue q where q.offer_id = o.id and q.status <> 'approved') or exists (select 1 from public.deals od where od.offer_id = o.id and od.status <> 'cancelled'))
  where r.id = any (p_ids) and not r.is_hidden
    and (r.buyer_id = v_actor or (r.status = 'open' and (r.expires_at is null or r.expires_at > now())))
    and not hochu_workspace_private.blocked(v_actor, r.buyer_id)
    and not exists (select 1 from public.hochu_suspensions s where s.user_id = r.buyer_id)
  group by r.id;
end $function$;

CREATE OR REPLACE FUNCTION hochu_guidance_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid();v_deal public.deals%rowtype;v_row hochu_guidance_private.schedule%rowtype;v_id uuid;v_other uuid;v_at timestamptz;v_note text:=btrim(coalesce(p_data->>'note',''));v_revision integer;v_result jsonb;
begin
 -- Новый аудит, п. 558: пустое действие отклоняется сразу.
 if p_action is null then raise exception 'Неизвестное действие' using errcode='22023';end if;
 if v_actor is not null and not public.hochu_account_active_v10() then raise exception 'Аккаунт недоступен' using errcode='42501';end if;
 if p_action='activity' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>100 then raise exception 'До 100 желаний за запрос';end if;
  return coalesce((select jsonb_agg(x) from(select r.id as request_id,count(o.id)::integer as offer_count,
   greatest(max(o.created_at),case when r.buyer_id=v_actor then (select max(m.created_at) from public.messages m join public.offers mo on mo.id=m.offer_id where mo.request_id=r.id and m.sender_id=mo.seller_id and not exists(select 1 from public.hochu_suspensions where user_id=m.sender_id) and gimmi_market.offer_open(mo.id)) else null end) as last_at,
   r.buyer_id=v_actor as own from public.requests r left join public.offers o on o.request_id=r.id and not exists(select 1 from public.hochu_suspensions where user_id=o.seller_id)
    and (not exists (select 1 from gimmi_v151_safety.queue q where q.offer_id = o.id and q.status <> 'approved') or exists (select 1 from public.deals od where od.offer_id = o.id and od.status <> 'cancelled')) -- новый аудит, п. 564: без предложений на проверке
   where r.id in(select value::uuid from jsonb_array_elements_text(p_data->'ids')) and not r.is_hidden and (r.buyer_id=v_actor or (r.status='open' and (r.expires_at is null or r.expires_at>now()))) and not hochu_workspace_private.blocked(v_actor,r.buyer_id) and not exists(select 1 from public.hochu_suspensions where user_id=r.buyer_id) group by r.id,r.buyer_id)x),'[]'::jsonb);
 end if;
 if v_actor is null or not public.hochu_account_active_v10() then raise exception 'Войди в активный аккаунт' using errcode='42501';end if;
 v_id:=(p_data->>'deal_id')::uuid;select * into v_deal from public.deals where id=v_id and v_actor in(buyer_id,seller_id) for update;
 if v_deal.id is null or v_actor not in(v_deal.buyer_id,v_deal.seller_id) then raise exception 'Сделка недоступна' using errcode='42501';end if;
 v_other:=case when v_actor=v_deal.buyer_id then v_deal.seller_id else v_deal.buyer_id end;
 if p_action='get' then
  select * into v_row from hochu_guidance_private.schedule where deal_id=v_id;
  return jsonb_build_object('deal_id',v_id,'agreed_at',v_row.agreed_at,'proposal_at',v_row.proposal_at,'proposed_by',v_row.proposed_by,'revision',coalesce(v_row.revision,0),'delay_note',coalesce(v_row.delay_note,''),'own_proposal',v_row.proposed_by=v_actor,'active',v_deal.status not in ('completed','cancelled') and not exists(select 1 from hochu_workspace_private.flow f where f.deal_id=v_id and f.stage in ('received','completed','cancelled')),'events',coalesce((select jsonb_agg(x) from(select e.kind,e.at,e.note,e.created_at,e.actor_id=v_actor as own from hochu_guidance_private.events e where e.deal_id=v_id order by e.created_at,e.id)x),'[]'::jsonb));
 end if;
 if v_deal.status in ('completed','cancelled') or exists(select 1 from hochu_workspace_private.flow f where f.deal_id=v_id and f.stage in ('received','completed','cancelled')) then raise exception 'Передача завершена или сделка закрыта';end if;
 if hochu_workspace_private.blocked(v_actor,v_other) or exists(select 1 from public.hochu_suspensions where user_id=v_other) then raise exception 'Согласование недоступно' using errcode='42501';end if;
 if p_action is null or p_action not in ('propose','accept','decline','withdraw','delay') then raise exception 'Неизвестное действие';end if;
 insert into hochu_guidance_private.schedule(deal_id) values(v_id) on conflict do nothing;
 select * into v_row from hochu_guidance_private.schedule where deal_id=v_id for update;
 if coalesce((p_data->>'revision')::integer,-1)<>v_row.revision then raise exception 'Условия изменились. Обнови окно и проверь дату.' using errcode='40001';end if;
 if (select count(*) from hochu_guidance_private.events where actor_id=v_actor and created_at>now()-interval '24 hours')>=30 then raise exception 'До 30 изменений сроков за сутки';end if;
 if char_length(v_note)>500 then raise exception 'Комментарий — до 500 символов';end if;
 if p_action='propose' then
  if coalesce(p_data->>'at','')!~'(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'Дата должна содержать часовой пояс';end if;
  v_at:=(p_data->>'at')::timestamptz;if v_at<=now()+interval '1 minute' or v_at>now()+interval '365 days' then raise exception 'Выбери будущую дату в пределах года';end if;
  if v_row.agreed_at is not null and char_length(v_note)<4 then raise exception 'Укажи причину переноса — от 4 символов';end if;
  update hochu_guidance_private.schedule set proposal_at=v_at,proposed_by=v_actor,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 elsif p_action='accept' then
  if v_row.proposal_at is null or v_row.proposed_by=v_actor or v_row.proposal_at<=now() then raise exception 'Подтвердить можно актуальную дату второй стороны' using errcode='42501';end if;
  v_at:=v_row.proposal_at;
  update hochu_guidance_private.schedule set agreed_at=v_at,agreed_revision=agreed_revision+1,proposal_at=null,proposed_by=null,delay_note='',delayed_by=null,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 elsif p_action in ('decline','withdraw') then
  if v_row.proposal_at is null or (p_action='withdraw' and v_row.proposed_by<>v_actor) or (p_action='decline' and v_row.proposed_by=v_actor) then raise exception 'Предложение недоступно' using errcode='42501';end if;
  v_at:=v_row.proposal_at;
  update hochu_guidance_private.schedule set proposal_at=null,proposed_by=null,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 elsif p_action='delay' then
  if v_row.agreed_at is null or char_length(v_note)<4 then raise exception 'Сначала согласуй дату и укажи причину задержки';end if;
  v_at:=v_row.agreed_at;
  update hochu_guidance_private.schedule set delay_note=v_note,delayed_by=v_actor,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 end if;
 insert into hochu_guidance_private.events(deal_id,actor_id,kind,at,note) values(v_id,v_actor,p_action,v_at,v_note);
 insert into public.notifications(recipient_id,title,body,offer_id,request_id) values(v_other,'Срок сделки · '||case p_action when 'propose' then 'предложена дата' when 'accept' then 'дата согласована' when 'delay' then 'сообщение о задержке' else 'предложение даты изменено' end,'Открой сделку и раздел «Дата передачи или выполнения».',v_deal.offer_id,v_deal.request_id);
 return '{}'::jsonb;
end$function$;

CREATE OR REPLACE FUNCTION gimi_v119_private.state(p_offer uuid, p_uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o record;
  a gimi_v119_private.availability%rowtype;
  w gimi_v119_private.wait_answers%rowtype;
  v_role text;
  v_today date := gimi_v119_private.today();
  v_answer jsonb;
  v_agreed jsonb;
begin
  select f.id, f.seller_id, f.request_id, r.buyer_id into o
    from public.offers f join public.requests r on r.id = f.request_id where f.id = p_offer;
  if not found or p_uid is null then return null; end if;
  v_role := case when o.seller_id = p_uid then 'seller' when o.buyer_id = p_uid then 'buyer' end;
  if v_role is null then return null; end if;
  -- Новый аудит, п. 564: наличие и сроки по предложению на проверке покупателю не отдаются.
  if v_role = 'buyer' and not gimmi_market.offer_open(p_offer) then return null; end if;

  select * into a from gimi_v119_private.availability where offer_id = p_offer;
  select * into w from gimi_v119_private.wait_answers where offer_id = p_offer;
  if w.offer_id is not null and a.offer_id is not null then
    v_answer := jsonb_build_object('answer', w.answer, 'term_revision', w.term_revision, 'answered_at', w.answered_at,
      'stale', w.term_revision < a.term_revision,
      'previous', (select jsonb_build_object('status', h.status, 'expected_from', h.expected_from, 'expected_to', h.expected_to)
                     from gimi_v119_private.availability_history h
                    where h.offer_id = p_offer and h.term_revision = w.term_revision
                    order by h.revision desc limit 1));
  end if;
  select jsonb_build_object('status', t.status, 'expected_from', t.expected_from, 'expected_to', t.expected_to, 'note', t.note,
           'term_revision', t.term_revision, 'taken_at', t.taken_at) into v_agreed
    from gimi_v119_private.deal_terms t join public.deals d on d.id = t.deal_id where d.offer_id = p_offer;

  return jsonb_build_object(
    'offer_id', p_offer, 'request_id', o.request_id, 'role', v_role,
    'active', gimi_v119_private.active(p_offer),
    'status', a.status, 'expected_from', a.expected_from, 'expected_to', a.expected_to, 'note', a.note,
    'revision', coalesce(a.revision, 0), 'term_revision', coalesce(a.term_revision, 0),
    'updated_at', a.updated_at, 'arrived_at', a.arrived_at,
    'overdue', coalesce(a.status = 'expected' and coalesce(a.expected_to, a.expected_from) < v_today, false),
    'answer', v_answer, 'agreed', v_agreed,
    'history', coalesce((select jsonb_agg(jsonb_build_object('revision', h.revision, 'kind', h.kind, 'status', h.status,
                  'expected_from', h.expected_from, 'expected_to', h.expected_to, 'note', h.note, 'at', h.created_at) order by h.revision desc)
                from (select * from gimi_v119_private.availability_history x where x.offer_id = p_offer order by x.revision desc limit 12) h), '[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION gimmi_moderation.apply(p_kind text, p_target uuid, p_hide boolean, p_rule text, p_reason text, p_path text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := auth.uid(); v_reason text := pg_catalog.btrim(coalesce(p_reason, '')); v_again boolean := false; v_n integer;
  v_req public.requests%rowtype; v_off public.offers%rowtype; v_rev public.seller_reviews%rowtype; v_ph gimmi_moderation.hidden_photos%rowtype;
  v_user uuid; v_name text; v_request uuid; v_offer uuid; v_bucket text; v_paths text[]; v_details jsonb;
begin
  if p_target is null or p_hide is null then raise exception 'Не указана цель действия' using errcode = '22023'; end if;
  if char_length(v_reason) > 500 then raise exception 'Пояснение — не длиннее 500 символов' using errcode = '22023'; end if;
  if p_hide and p_kind in ('offer', 'review', 'photo') and not gimmi_v156_private.flag('moderate_items') then
    raise exception 'Скрывать отдельное предложение, отзыв или фото можно после новой редакции соглашения: включи переключатель «moderate_items»' using errcode = '55000';
  end if;
  -- Изменение фото модератором не считается правкой условий (торги) и не требует повторной проверки файла.
  perform pg_catalog.set_config('gimmi.moderation', 'on', true);

  if p_kind = 'request' then
    select * into v_req from public.requests where id = p_target for update;
    if v_req.id is null then raise exception 'Заявка не найдена'; end if;
    if v_req.is_hidden is not distinct from p_hide then raise exception '%', case when p_hide then 'Заявка уже скрыта' else 'Заявка уже видима' end; end if;
    update public.requests set is_hidden = p_hide where id = p_target;
    -- Решение видно автору в карточке, оттуда же его можно обжаловать.
    update gimmi_v151_safety.queue set status = case when p_hide then 'rejected' else 'approved' end, reason = case when p_hide then nullif(v_reason, '') end,
           decided_by = v_me, decided_at = now(), updated_at = now() where request_id = p_target;
    if not found and p_hide then
      insert into gimmi_v151_safety.queue (kind, request_id, user_id, status, reason, decided_by, decided_at)
      values ('request', p_target, v_req.buyer_id, 'rejected', nullif(v_reason, ''), v_me, now());
    end if;
    v_user := v_req.buyer_id; v_name := v_req.title; v_request := p_target;

  elsif p_kind = 'offer' then
    select * into v_off from public.offers where id = p_target for update;
    if v_off.id is null then raise exception 'Предложение не найдено'; end if;
    -- Новый аудит, п. 564: скрыть можно и при начатой сделке. Сделку это не отменяет: её стороны по-прежнему видят предложение
    -- и переписку и получают предупреждение (ниже). Отменят сделку — предложение пропадёт у покупателя и выбрать его снова нельзя.
    if p_hide = not public.gimmi_offer_visible_v151(p_target) then raise exception '%', case when p_hide then 'Предложение уже скрыто' else 'Предложение уже видно' end; end if;
    update gimmi_v151_safety.queue set status = case when p_hide then 'rejected' else 'approved' end, reason = case when p_hide then nullif(v_reason, '') end,
           decided_by = v_me, decided_at = now(), updated_at = now() where offer_id = p_target;
    if not found then
      insert into gimmi_v151_safety.queue (kind, offer_id, user_id, status, reason, decided_by, decided_at)
      values ('offer', p_target, v_off.seller_id, 'rejected', nullif(v_reason, ''), v_me, now());
    end if;
    v_user := v_off.seller_id; v_offer := p_target; v_request := v_off.request_id;
    select r.title into v_name from public.requests r where r.id = v_off.request_id;

  elsif p_kind = 'review' then
    select * into v_rev from public.seller_reviews where id = p_target for update;
    if v_rev.id is null then raise exception 'Отзыв не найден'; end if;
    if (v_rev.hidden_at is not null) = p_hide then raise exception '%', case when p_hide then 'Отзыв уже скрыт' else 'Отзыв уже виден' end; end if;
    update public.seller_reviews set hidden_at = case when p_hide then now() end where id = p_target;
    v_user := v_rev.buyer_id;
    select r.title into v_name from public.deals d join public.requests r on r.id = d.request_id where d.id = v_rev.deal_id;

  elsif p_kind = 'photo' then
    if coalesce(p_path, '') = '' then raise exception 'Не указано фото' using errcode = '22023'; end if;
    if p_hide then
      if exists (select 1 from gimmi_moderation.hidden_photos h where h.path = p_path and h.target_id = p_target) then raise exception 'Фото уже скрыто'; end if;
      select * into v_req from public.requests where id = p_target and p_path = any (image_paths) for update;
      if v_req.id is not null then
        v_bucket := 'hochu-request-images'; v_user := v_req.buyer_id; v_name := v_req.title; v_request := p_target;
        v_n := array_position(v_req.image_paths, p_path);
        update public.requests set image_paths = array_remove(image_paths, p_path) where id = p_target;
      elsif exists (select 1 from public.offer_images i where i.offer_id = p_target and i.path = p_path) then
        select o.seller_id, r.title, r.id into v_user, v_name, v_request from public.offers o join public.requests r on r.id = o.request_id where o.id = p_target;
        v_bucket := 'hochu-offer-images'; v_offer := p_target; v_n := 1;
        delete from public.offer_images where offer_id = p_target and path = p_path;
      elsif exists (select 1 from public.profiles p where p.id = p_target and p.avatar_path = p_path) then
        v_bucket := 'hochu-avatars'; v_user := p_target; v_name := 'Фото профиля'; v_n := 1;
        update public.profiles set avatar_path = null where id = p_target;
      else
        raise exception 'Фото не найдено' using errcode = 'P0002';
      end if;
      insert into gimmi_moderation.hidden_photos (bucket, path, author_id, target_id, place, rule, reason, hidden_by)
      values (v_bucket, p_path, v_user, p_target, v_n, p_rule, v_reason, v_me);
    else
      delete from gimmi_moderation.hidden_photos where path = p_path and target_id = p_target returning * into v_ph;
      if v_ph.path is null then raise exception 'Фото не скрыто'; end if;
      v_user := v_ph.author_id; v_bucket := v_ph.bucket;
      if v_bucket = 'hochu-request-images' then
        select * into v_req from public.requests where id = p_target for update;
        if v_req.id is null then raise exception 'Желание не найдено'; end if;
        if cardinality(v_req.image_paths) >= 5 then raise exception 'У желания уже пять фото — вернуть это некуда'; end if;
        v_paths := v_req.image_paths[1 : v_ph.place - 1] || p_path || v_req.image_paths[v_ph.place :];
        update public.requests set image_paths = v_paths where id = p_target;
        v_name := v_req.title; v_request := p_target;
      elsif v_bucket = 'hochu-offer-images' then
        select r.title, r.id into v_name, v_request from public.offers o join public.requests r on r.id = o.request_id where o.id = p_target;
        if v_request is null then raise exception 'Предложение не найдено'; end if;
        insert into public.offer_images (offer_id, path) values (p_target, p_path);
        v_offer := p_target;
      else
        update public.profiles set avatar_path = p_path where id = p_target and avatar_path is null;
        v_name := 'Фото профиля';
      end if;
    end if;

  elsif p_kind = 'user' then
    if p_target = v_me then raise exception 'Нельзя заблокировать себя'; end if;
    if exists (select 1 from public.hochu_owners where user_id = p_target) then raise exception 'Нельзя заблокировать владельца'; end if;
    if exists (select 1 from public.hochu_admins where user_id = p_target) and not coalesce(public.hochu_is_owner_v11(), false) then
      raise exception 'Нельзя заблокировать администратора';
    end if;
    if not exists (select 1 from auth.users where id = p_target) then raise exception 'Пользователь не найден'; end if;
    if p_hide then
      v_again := exists (select 1 from public.hochu_suspensions where user_id = p_target);
      insert into public.hochu_suspensions (user_id, reason, rule) values (p_target, v_reason, p_rule)
      on conflict (user_id) do update set reason = excluded.reason, rule = excluded.rule, reviewed_at = now();
    else
      delete from public.hochu_suspensions where user_id = p_target;
      if not found then raise exception 'Аккаунт уже не ограничен'; end if;
    end if;
    v_user := p_target;
  else
    raise exception 'Неизвестный вид материала' using errcode = '22023';
  end if;
  perform pg_catalog.set_config('gimmi.moderation', '', true);

  v_details := pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('reason', nullif(v_reason, ''), 'rule', p_rule, 'path', p_path, 'again', case when v_again then true end));
  insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details)
  values (v_me, case when p_kind = 'user' then case when p_hide then 'suspend_user' else 'unsuspend_user' end
                     else case when p_hide then 'hide_' else 'show_' end || p_kind end, p_target, v_details);
  perform gimmi_moderation.tell(v_user, p_kind, p_hide, v_name, p_rule, v_reason, v_request, v_offer, v_again);
  -- Новый аудит, п. 564: по предложению есть сделка — предупреждаем обе стороны, что она не отменена.
  if p_kind = 'offer' then
    insert into public.notifications (recipient_id, request_id, offer_id, title, body)
    select d.buyer_id, d.request_id, d.offer_id,
           case when p_hide then 'Модератор скрыл предложение по твоей сделке' else 'Предложение по твоей сделке снова видно' end,
           '«' || pg_catalog.left(coalesce(v_name, ''), 80) || '». ' || case when p_hide
             then 'Предложение нарушает правила ГИММИ. Сделка не отменена: если уже заплатил или что-то идёт не так — открой спор в сделке или напиши в «Поддержку».'
             else 'Модератор отменил прежнее решение.' end
      from public.deals d where d.offer_id = p_target and d.status <> 'cancelled';
    if p_hide then
      insert into public.notifications (recipient_id, request_id, offer_id, title, body)
      select d.seller_id, d.request_id, d.offer_id, 'Сделка по скрытому предложению не отменена',
             '«' || pg_catalog.left(coalesce(v_name, ''), 80) || '». Доведи сделку до конца или отмени её сам. Покупатель предупреждён.'
        from public.deals d where d.offer_id = p_target and d.status = 'selected';
    end if;
  end if;
end $function$;


-- Разовый просмотр: сделки, созданные по предложению, которое не прошло проверку. Сами сделки не трогаем —
-- владелец получает уведомление со счётом и разбирает их сам.
do $$
declare v_n integer;
begin
  select count(*) into v_n from public.deals d where d.status <> 'cancelled' and not public.gimmi_offer_visible_v151(d.offer_id);
  if v_n > 0 then
    raise warning 'ГИММИ, п. 564: сделок по предложениям, не прошедшим проверку, — %', v_n;
    perform gimmi_alerts.tell('Сделки по предложениям, которые не прошли проверку',
      'Таких сделок: ' || v_n || '. Они созданы в обход решения модератора (ошибка исправлена). Сделки не отменены — открой очередь проверки и реши по каждой.');
  end if;
end $$;
