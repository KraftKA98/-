-- ГИММИ: аудит 116, п. 660 — отказ в торгах называет цену по-человечески: «не выше 54 500 ₽» вместо «54500.00 ₽».
-- Правило прежнее, код ошибки прежний (22023); меняется только запись числа (gimmi_market.rub).
set local lock_timeout = '2s';
CREATE OR REPLACE FUNCTION hochu_auction_private.guard_offer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.requests%rowtype; a hochu_auction_private.auctions%rowtype; best numeric; again boolean := false;
begin
 if tg_op='UPDATE' and coalesce(pg_catalog.current_setting('gimmi.auction_undo', true), '')='on' then return new; end if;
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
  if a.request_id is null then
   -- Новый аудит, п. 455: вне торгов цену и условия меняет только gimmi_offer_edit — до выбора и не больше пяти раз.
   if coalesce(pg_catalog.current_setting('gimmi.offer_edit', true), '')=old.id::text
    and row(new.id,new.request_id,new.seller_id,new.created_at) is not distinct from row(old.id,old.request_id,old.seller_id,old.created_at) then return new;end if;
   raise exception 'Изменение цены доступно только в торгах';
  end if;
  if row(new.id,new.request_id,new.seller_id,new.description,new.created_at) is distinct from row(old.id,old.request_id,old.seller_id,old.description,old.created_at) then
   raise exception 'В торгах можно менять только цену' using errcode='42501';
  end if;
  again:=exists(select 1 from hochu_auction_private.withdrawn w where w.offer_id=old.id);
  if new.price>=old.price and not again then raise exception 'Новая цена должна быть ниже твоей предыдущей';end if;
 end if;
 if a.request_id is null then return new;end if;
 if clock_timestamp()>=a.ends_at then raise exception 'Торги завершены. Новые ставки не принимаются';end if;
 if new.price is null or not(new.price between 1 and 1000000000) or new.price<>trunc(new.price,2) then
  raise exception 'Цена — от 1 до 1 000 000 000 ₽, не более двух знаков после запятой';
 end if;
 select min(o.price) into best from public.offers o where o.request_id=r.id
  and hochu_auction_private.counts(o.id,o.seller_id,r.buyer_id);
 if (best is null and new.price>r.budget) or (best is not null and new.price>best-a.min_step) then
  raise exception 'Цена должна быть не выше %',gimmi_market.rub(coalesce(best-a.min_step,r.budget)) using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':auction',0));
 if (select count(*) from hochu_auction_private.bid_events where seller_id=auth.uid() and created_at>clock_timestamp()-interval '1 hour')>=30 then
  raise exception 'Не более 30 ставок в час. Попробуй позже';
 end if;
 return new;
end;$function$;
revoke all on function hochu_auction_private.guard_offer() from public, anon, authenticated;
