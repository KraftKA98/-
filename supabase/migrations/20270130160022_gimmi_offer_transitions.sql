-- Аудит 66, пп. 956, 988: смена лидера после торгов и единый предел снятия/ответа о цене.
set local lock_timeout = '2s';
alter table gimmi_market.price_asks add column ever_declined boolean not null default false;
update gimmi_market.price_asks p set ever_declined=true where p.taken_back>0 or p.answer is false or exists(
 select 1 from public.notifications n where n.offer_id=p.offer_id and n.title in('Предложение уже не в силе','Продавец снял предложение'));
alter table hochu_auction_private.successor_notices add column is_leader boolean not null default true,
 add column notification_id uuid references public.notifications(id) on delete set null;
update hochu_auction_private.successor_notices s set notification_id=(select n.id from public.notifications n
  where n.offer_id=s.offer_id and n.title='Победитель торгов отказался' order by n.created_at desc limit 1);
create index auction_successor_notice_id on hochu_auction_private.successor_notices(notification_id) where notification_id is not null;
create function hochu_auction_private.successor_message(p_offer uuid,p_request uuid,p_seller uuid,p_is_leader boolean) returns void
language plpgsql security definer set search_path='' as $$
declare s hochu_auction_private.successor_notices%rowtype; nid uuid; v_title text; v_body text;
begin
 select * into s from hochu_auction_private.successor_notices where offer_id=p_offer for update;
 if s.offer_id is not null and s.is_leader=p_is_leader then return;end if;
 if p_is_leader then v_title:='Победитель торгов отказался';v_body:='Теперь лучшая цена твоя. Окончательный выбор делает покупатель.';
 else v_title:='Победитель торгов вернулся';v_body:='Лучшая цена снова не твоя. Окончательный выбор делает покупатель.';end if;
 update public.notifications n set title=v_title,body=v_body,created_at=clock_timestamp()
 where n.id=s.notification_id and n.recipient_id=p_seller and n.read_at is null returning n.id into nid;
 if nid is null then
   insert into public.notifications(recipient_id,request_id,offer_id,title,body) values(p_seller,p_request,p_offer,v_title,v_body) returning id into nid;
 end if;
 insert into hochu_auction_private.successor_notices(offer_id,is_leader,notification_id) values(p_offer,p_is_leader,nid)
 on conflict(offer_id) do update set is_leader=excluded.is_leader,notification_id=excluded.notification_id;
end $$;
revoke all on function hochu_auction_private.successor_message(uuid,uuid,uuid,boolean) from public,anon,authenticated;
create function hochu_auction_private.successor_return(p_request uuid,p_offer uuid,p_buyer uuid,p_previous uuid) returns void
language plpgsql security definer set search_path='' as $$
declare best uuid; prior public.offers%rowtype;
begin
 if p_previous is null or p_previous=p_offer or not exists(select 1 from hochu_auction_private.auctions a where a.request_id=p_request and a.ends_at<=clock_timestamp()) then return;end if;
 select o.id into best from public.offers o where o.request_id=p_request and hochu_auction_private.counts(o.id,o.seller_id,p_buyer) order by o.price,o.created_at,o.id limit 1;
 if best is distinct from p_offer then return;end if;
 select * into prior from public.offers where id=p_previous and request_id=p_request;
 if prior.id is not null then perform hochu_auction_private.successor_message(prior.id,p_request,prior.seller_id,false);end if;
end $$;
revoke all on function hochu_auction_private.successor_return(uuid,uuid,uuid,uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION hochu_auction_private.successor_notice(p_request uuid, p_offer uuid, p_buyer uuid, p_was_leader boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare nxt public.offers%rowtype;
begin
  if not exists (select 1 from hochu_auction_private.auctions a where a.request_id = p_request and a.ends_at <= clock_timestamp()) then return ''; end if;
  select * into nxt from public.offers o where o.request_id = p_request
    and hochu_auction_private.counts(o.id,o.seller_id,p_buyer)
    order by o.price,o.created_at,o.id limit 1;
  if nxt.id is null then return ' Доступных ставок больше нет.'; end if;
  if p_was_leader then
    perform hochu_auction_private.successor_message(nxt.id,p_request,nxt.seller_id,true);
  end if;
  return ' Лучшая цена сейчас — ' || gimmi_market.rub(nxt.price) || '.';
end $function$;
CREATE OR REPLACE FUNCTION public.gimmi_offer_withdraw(p_offer_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); o public.offers%rowtype; r public.requests%rowtype; a gimmi_market.price_asks%rowtype; v_hold boolean; v_leader boolean; v_suffix text;
begin
  if v_uid is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Войди в доступный аккаунт' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('sold', 'changed') then raise exception 'Выбери причину: продано или передумал' using errcode = '22023'; end if;
  select * into o from public.offers where id = p_offer_id and seller_id = v_uid;
  if o.id is null then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  -- Порядок замков — общий: сначала желание, потом предложение.
  select * into r from public.requests where id = o.request_id for update;
  select * into o from public.offers where id = p_offer_id for update;
  if exists (select 1 from public.deals d where d.request_id = r.id and d.offer_id = o.id and d.status <> 'cancelled') then
    raise exception 'Покупатель уже выбрал тебя: отменить можно в сделке' using errcode = '55000';
  end if;
  if r.status <> 'open' or r.is_hidden or exists (select 1 from public.deals d where d.request_id = r.id and d.status <> 'cancelled') then
    raise exception 'Покупатель уже выбрал продавца или закрыл желание' using errcode = '55000';
  end if;
  if exists (select 1 from hochu_auction_private.auctions t where t.request_id = r.id and t.ends_at > clock_timestamp()) then
    raise exception 'Идут торги: ставку можно отозвать только в первые 10 минут' using errcode = '55000';
  end if;
  select * into a from gimmi_market.price_asks where offer_id = o.id for update;
  if a.answer is false then raise exception 'Предложение уже снято' using errcode = '55000'; end if;
  if a.taken_back >= 3 then
    raise exception 'Снять одно предложение можно три раза. Напиши покупателю — он может его отклонить' using errcode = '54000';
  end if;
  v_hold := exists (select 1 from gimmi_market.holds h where h.offer_id = o.id);
  v_leader := o.id = (select x.id from public.offers x where x.request_id = r.id and hochu_auction_private.counts(x.id,x.seller_id,r.buyer_id) order by x.price,x.created_at,x.id limit 1);
  insert into gimmi_market.price_asks as p (offer_id, answer, answered_at, reason, taken_back, ever_declined) values (o.id, false, now(), p_reason, 1, true)
  on conflict (offer_id) do update set answer = false, answered_at = now(), reason = excluded.reason, taken_back = p.taken_back + 1, ever_declined=true;
  v_suffix := hochu_auction_private.successor_notice(r.id,o.id,r.buyer_id,v_leader);
  perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user', r.buyer_id, 'offer', o.id, 'request', r.id,
    'title', 'Продавец снял предложение',
    'body', 'По желанию «' || left(r.title, 80) || '»: ' || case p_reason when 'sold' then 'товар уже продан' else 'продавец передумал' end
            || '. Выбрать это предложение нельзя, переписка сохранена.' || case when v_hold then ' Обещание придержать снято.' else '' end || v_suffix));
  return jsonb_build_object('answer', false, 'reason', p_reason, 'at', now());
end $function$;
CREATE OR REPLACE FUNCTION public.gimmi_offer_price_answer(p_offer_id uuid, p_ok boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); o public.offers%rowtype; r public.requests%rowtype; v_until timestamptz; v_hold boolean; v_leader boolean; v_was_removed boolean; v_suffix text; a gimmi_market.price_asks%rowtype; v_increment boolean; v_previous uuid;
begin
  if v_uid is null or not public.hochu_account_active_v10() then raise exception 'Войди в доступный аккаунт' using errcode = '42501'; end if;
  if p_ok is null then raise exception 'Ответь: цена в силе или уже нет' using errcode = '22023'; end if;
  select * into o from public.offers where id = p_offer_id;
  if o.id is null or o.seller_id <> v_uid then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  select * into r from public.requests where id = o.request_id for update;
  select * into o from public.offers where id=p_offer_id for update;
  select * into a from gimmi_market.price_asks where offer_id=o.id for update;
  if a.offer_id is null then raise exception 'Покупатель не спрашивал о цене' using errcode = '55000'; end if;
  if r.status <> 'open' or r.is_hidden or exists (select 1 from public.deals where request_id = r.id and status <> 'cancelled') then
    raise exception 'Покупатель уже выбрал продавца или закрыл желание' using errcode = '55000';
  end if;
  -- Первый ответ на вопрос покупателя честный: не расходует попытку. Дальше только переход «да -> нет» после прежнего отказа.
  v_was_removed:=a.answer is false;
  if not p_ok and v_was_removed then return jsonb_build_object('ok',false,'valid_until',null);end if;
  v_increment:=not p_ok and a.answer is true and (a.taken_back>0 or a.ever_declined);
  if v_increment and a.taken_back>=3 then
    raise exception 'Снять одно предложение можно три раза. Напиши покупателю — он может его отклонить' using errcode = '54000';
  end if;
  if p_ok and v_was_removed then
    perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user', r.buyer_id, 'offer', o.id, 'request', r.id,
      'title', 'Предложение снова в силе', 'body', 'По желанию «' || left(r.title, 80) || '» продавец вернул предложение: его опять можно выбрать.'));
  end if;
  v_hold := exists (select 1 from gimmi_market.holds h where h.offer_id = o.id);
  select x.id into v_previous from public.offers x where x.request_id=r.id and hochu_auction_private.counts(x.id,x.seller_id,r.buyer_id) order by x.price,x.created_at,x.id limit 1;
  v_leader:=o.id=v_previous;
  update gimmi_market.price_asks set answer = p_ok, reason = null, answered_at = now(),taken_back=taken_back+case when v_increment then 1 else 0 end,ever_declined=ever_declined or not p_ok where offer_id = o.id;
  if not p_ok and not v_was_removed then
    v_suffix := hochu_auction_private.successor_notice(r.id,o.id,r.buyer_id,v_leader);
    perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user',r.buyer_id,'offer',o.id,'request',r.id,'title',case when v_increment then 'Предложение уже не в силе' else 'Ответ о цене' end,'body','Продавец ответил, что предложение уже не в силе.' || case when v_hold then ' Обещание придержать снято.' else '' end || v_suffix));
  end if;
  select coalesce((select valid_until from hochu_trade_private.renewals where offer_id = o.id), o.valid_until) into v_until;
  -- «Да»: если срок цены истёк или вот-вот истечёт, цена действует ещё неделю — иначе покупатель не сможет её выбрать.
  if p_ok and v_until < now() + interval '1 day' then
    v_until := now() + interval '7 days';
    insert into hochu_trade_private.renewals (offer_id, valid_until) values (o.id, v_until)
    on conflict (offer_id) do update set valid_until = excluded.valid_until;
  end if;
  if p_ok and v_was_removed then perform hochu_auction_private.successor_return(r.id,o.id,r.buyer_id,v_previous);end if;
  return jsonb_build_object('ok', p_ok, 'valid_until', case when p_ok then v_until end);
end $function$;
CREATE OR REPLACE FUNCTION gimmi_outbox.notice(p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; l jsonb := p -> 'link';
begin
  if p ->> 'title' = 'Пора решить: выбираешь это предложение?' and (gimmi_market.removed((p ->> 'offer')::uuid) or not exists (select 1 from gimmi_market.holds h where h.offer_id = (p ->> 'offer')::uuid and h.answer is distinct from false and h.reminded_at is not null and (not (p ? 'hold_until') or h.until = (p ->> 'hold_until')::timestamptz))) then return 'просьба придержать уже закрыта'; end if;
  if not exists (select 1 from auth.users u where u.id = (p ->> 'user')::uuid) then return 'аккаунта уже нет'; end if;
  if l ? 'once' and exists (select 1 from public.notifications x
       where x.recipient_id = (p ->> 'user')::uuid and x.title = p ->> 'title' and x.kind = l ->> 'kind' and x.read_at is null
         and x.ref is not distinct from (l ->> 'ref')::uuid and x.request_id is not distinct from (p ->> 'request')::uuid
         and x.created_at > now() - (l ->> 'once')::interval) then
    return 'такое уведомление уже ждёт прочтения';
  end if;
  if p->>'title' in ('Продавец снял предложение','Предложение уже не в силе') and p->>'offer' is not null then
    perform pg_advisory_xact_lock(hashtextextended('gimmi-removal-notice:'||(p->>'offer'),0));
    update public.notifications t set title=p->>'title',body=p->>'body'
     where t.id=(select x.id from public.notifications x
       where x.recipient_id=(p->>'user')::uuid and x.offer_id=(p->>'offer')::uuid
         and x.title in ('Продавец снял предложение','Предложение уже не в силе') and x.created_at>now()-interval '1 hour'
       order by x.created_at desc limit 1) returning t.id into v_id;
    if found then return 'уведомление о снятии обновлено';end if;
  end if;
  insert into public.notifications (recipient_id, kind, ref, title, body, offer_id, request_id, created_at)
  values ((p ->> 'user')::uuid, l ->> 'kind', (l ->> 'ref')::uuid, p ->> 'title', p ->> 'body',
          (select o.id from public.offers o where o.id = (p ->> 'offer')::uuid),
          (select r.id from public.requests r where r.id = (p ->> 'request')::uuid), now())
  returning id into v_id;
  case l ->> 'to'
    when 'v119' then
      update gimi_v119_private.notices n set notification_id = v_id
       where n.offer_id = (p ->> 'offer')::uuid and n.recipient_id = (p ->> 'user')::uuid and n.kind = l ->> 'kind' and n.term_revision = (l ->> 'term')::integer;
    when 'v126' then
      insert into gimi_v126_private.notices (notification_id, idea_id) select v_id, i.id from gimi_v126_private.ideas i where i.id = (l ->> 'id')::uuid;
    when 'meet' then
      update gimi_meet_private.next_subs s set notification_id = v_id where s.id = (l ->> 'id')::uuid;
    else null;
  end case;
  return 'уведомление записано';
end $function$;
