-- Откат 20270125010100_gimmi_auction_fair.sql (новый аудит, п. 568): прежний расчёт лучшей цены в торгах.
-- История снятых ставок и отметки отозванных ставок удаляются.

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

drop function if exists public.gimmi_auction_withdraw(uuid);

CREATE OR REPLACE FUNCTION hochu_auction_private.guard_offer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.requests%rowtype; a hochu_auction_private.auctions%rowtype; best numeric;
begin
 if auth.uid() is null or new.seller_id is distinct from auth.uid() or not public.hochu_account_active_v10() then
  raise exception 'Требуется активный аккаунт продавца' using errcode='42501';
 end if;
 -- Request row is the common lock for start, insert, lower, close and select.
 select * into r from public.requests where id=new.request_id for update;
 if not found or r.status<>'open' or r.is_hidden or r.buyer_id=auth.uid()
  or exists(select 1 from public.deals where request_id=r.id and deals.status<>'cancelled') then
  raise exception 'Желание недоступно для предложений' using errcode='42501';
 end if;
 select * into a from hochu_auction_private.auctions where request_id=r.id;
 if tg_op='UPDATE' then
  if a.request_id is null then raise exception 'Изменение цены доступно только в торгах';end if;
  if row(new.id,new.request_id,new.seller_id,new.description,new.created_at) is distinct from row(old.id,old.request_id,old.seller_id,old.description,old.created_at) then
   raise exception 'В торгах можно менять только цену' using errcode='42501';
  end if;
  if new.price>=old.price then raise exception 'Новая цена должна быть ниже твоей предыдущей';end if;
 end if;
 if a.request_id is null then return new;end if;
 if clock_timestamp()>=a.ends_at then raise exception 'Торги завершены. Новые ставки не принимаются';end if;
 if new.price is null or not(new.price between 1 and 1000000000) or new.price<>trunc(new.price,2) then
  raise exception 'Цена — от 1 до 1 000 000 000 ₽, не более двух знаков после запятой';
 end if;
 select min(o.price) into best from public.offers o where o.request_id=r.id
  and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id);
 if (best is null and new.price>r.budget) or (best is not null and new.price>best-a.min_step) then
  raise exception 'Цена должна быть не выше % ₽',coalesce(best-a.min_step,r.budget) using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':auction',0));
 if (select count(*) from hochu_auction_private.bid_events where seller_id=auth.uid() and created_at>clock_timestamp()-interval '1 hour')>=30 then
  raise exception 'Не более 30 ставок в час. Попробуй позже';
 end if;
 return new;
end;$function$

;

CREATE OR REPLACE FUNCTION hochu_auction_private.record_bid()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare previous_offer uuid; previous_seller uuid; req_title text; best_other numeric;
begin
 if auth.uid() is null then raise exception 'Требуется авторизация' using errcode='42501';end if;
 if not exists(select 1 from hochu_auction_private.auctions where request_id=new.request_id) then return new;end if;
 insert into hochu_auction_private.bid_events(request_id,offer_id,seller_id,price) values(new.request_id,new.id,new.seller_id,new.price);
 update hochu_auction_private.auctions set revision=revision+1 where request_id=new.request_id;
 select o.id,o.seller_id,o.price into previous_offer,previous_seller,best_other from public.offers o
 where o.request_id=new.request_id and o.id<>new.id
  and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id)
 order by o.price,o.created_at,o.id limit 1;
 -- On UPDATE, the old own price may have been the actual previous leader.
 if previous_offer is not null and (tg_op='INSERT' or old.price>best_other) then
  insert into public.notifications(recipient_id,offer_id,title,body)
  values(previous_seller,previous_offer,'Твою цену перебили','В торгах появилась цена '||new.price||' ₽. Можно снизить свою ставку до окончания торгов.');
 end if;
 if tg_op='UPDATE' then
  select title into req_title from public.requests where id=new.request_id;
  insert into public.notifications(recipient_id,offer_id,title,body)
  select buyer_id,new.id,'Продавец снизил цену','Новая цена '||new.price||' ₽ по желанию «'||left(req_title,70)||'»'
  from public.requests where id=new.request_id;
 end if;
 return new;
end;$function$

;

CREATE OR REPLACE FUNCTION hochu_auction_private.state(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.requests%rowtype; a hochu_auction_private.auctions%rowtype; own public.offers%rowtype;
 best numeric; amount int; moment timestamptz; status text; maximum numeric;
begin
 if auth.uid() is null then raise exception 'Требуется авторизация' using errcode='42501';end if;
 select * into r from public.requests where id=p_request_id for share;
 moment:=clock_timestamp();
 if not found or (r.is_hidden and r.buyer_id<>auth.uid() and not exists(select 1 from public.offers where request_id=r.id and seller_id=auth.uid())) then
  raise exception 'Желание недоступно' using errcode='42501';
 end if;
 select * into a from hochu_auction_private.auctions where request_id=r.id;
 if not found then return jsonb_build_object('request_id',r.id,'status','none','server_now',moment);end if;
 select min(o.price),count(*) into best,amount from public.offers o where o.request_id=r.id
 and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id);
 select * into own from public.offers where request_id=r.id and seller_id=auth.uid();
 status:=case when exists(select 1 from public.deals where request_id=r.id and deals.status<>'cancelled') then 'selected' when r.status<>'open' or r.is_hidden then 'closed' when moment>=a.ends_at then 'ended' else 'active' end;
 maximum:=case when best is null then r.budget else best-a.min_step end;
 return jsonb_build_object('request_id',r.id,'status',status,'ends_at',a.ends_at,'server_now',moment,'min_step',a.min_step,
 'best_price',best,'offer_count',amount,'max_next_price',maximum,'revision',a.revision,
 'own_offer_id',own.id,'own_price',own.price,'is_leader',own.id is not null and own.price=best,
 'can_bid',status='active' and r.buyer_id<>auth.uid() and maximum>=1 and public.hochu_account_active_v10());
end;$function$

;

select pg_temp.patch('hochu_auction_private.feed(uuid[])',
  $$  and hochu_auction_private.counts(o.id,o.seller_id,r.buyer_id)) b$$,
  $$  and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id)) b$$);
select pg_temp.patch('hochu_auction_private.mine(text,integer,integer)',
  $$    and hochu_auction_private.counts(candidate.id,candidate.seller_id,r.buyer_id)) b$$,
  $$    and not exists(select 1 from public.hochu_suspensions s where s.user_id=candidate.seller_id)) b$$);
select pg_temp.patch('hochu_auction_private.process_end_notices(uuid[],timestamptz,integer)',
  $$   and hochu_auction_private.counts(o.id,o.seller_id,job.buyer_id);$$,
  $$   and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id);$$);
select pg_temp.patch('hochu_auction_private.guard_deal()',
  $$
  if exists(select 1 from hochu_auction_private.withdrawn w where w.offer_id=new.offer_id) then raise exception 'Продавец отозвал эту ставку. Выбери другое предложение' using errcode='42501';end if;$$,
  $$$$);
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$if reason not in('price','model','delivery','other','unspecified','mistake')$$,
  $$if reason not in('price','model','delivery','other','unspecified')$$);
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$when 'other' then 'Другая причина' when 'mistake' then 'Цена похожа на ошибку' else 'Причина не указана' end||case when pnote<>'' then ': '||pnote else '' end);$$,
  $$when 'other' then 'Другая причина' else 'Причина не указана' end||case when pnote<>'' then ': '||pnote else '' end);$$);
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$
  if exists(select 1 from hochu_auction_private.auctions where request_id=r.id) and flag is distinct from coalesce(f.active,false) then
   insert into hochu_auction_private.bid_marks(request_id,offer_id,kind,price,reason,note)
   values(r.id,o.id,case when flag then 'rejected' else 'restored' end,o.price,case when not flag then '' else case reason when 'price' then 'Не подошла цена' when 'model' then 'Не подошла модель или характеристики' when 'delivery' then 'Не подошли условия получения' when 'other' then 'Другая причина' when 'mistake' then 'Цена похожа на ошибку' else 'Причина не указана' end end,case when flag then pnote else '' end);
   update hochu_auction_private.auctions set revision=revision+1 where request_id=r.id;
  end if;$$,
  $$$$);
-- Причина «Цена похожа на ошибку» прежнему списку неизвестна: такие отказы остаются с пометкой «Причина не указана».
update hochu_trade_private.feedback set reason = 'unspecified' where reason = 'mistake';
alter table hochu_trade_private.feedback drop constraint if exists feedback_reason_check;
alter table hochu_trade_private.feedback add constraint feedback_reason_check
  check (reason = any (array['price'::text, 'model'::text, 'delivery'::text, 'other'::text, 'unspecified'::text]));

drop function if exists hochu_auction_private.counts(uuid, uuid, uuid);
drop table if exists hochu_auction_private.withdrawn;
drop table if exists hochu_auction_private.bid_marks;
drop function if exists gimmi_market.rub(numeric);
