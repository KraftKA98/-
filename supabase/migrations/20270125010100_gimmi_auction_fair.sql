-- Новый аудит, п. 568: ложная ставка больше не срывает торги.
-- Было: любой вошедший ставил 1 ₽ — следующая цена «не выше −499 ₽», торги стоят до конца срока; отклонение ставки и
-- блокировка шутника на расчёт не влияли, продавец не мог исправить опечатку.
-- Стало:
--  1) лучшая цена считается без ставок, которые покупатель отклонил, без ставок заблокированных и приостановленных
--     продавцов, без отозванных и без скрытых на проверке (hochu_auction_private.counts);
--  2) «Отклонить с причиной» в торгах пишет строку в историю торгов (bid_marks): что снято, почему и когда;
--     новая причина — «Цена похожа на ошибку» (mistake);
--  3) продавец может отозвать свою ставку в первые 10 минут (public.gimmi_auction_withdraw): сниженная цена
--     возвращается к прежней, первая ставка перестаёт участвовать, и продавец ставит цену заново;
--  4) состояние торгов (hochu_auction_state_v244) отдаёт историю снятых ставок и состояние своей ставки.
-- Совместимость: выложенный сайт новые поля не читает; имена и параметры прежних функций не менялись.
-- Откат: supabase/rollback/20270125010100_gimmi_auction_fair_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Сумма для текста уведомления: «54 000 ₽», «1 ₽», «6 490,50 ₽».
create or replace function gimmi_market.rub(p numeric) returns text
language sql immutable set search_path = '' as $$
  select replace(to_char(trunc(p), 'FM999G999G999G990'), ',', ' ')
    || case when p <> trunc(p) then ',' || lpad(((p - trunc(p)) * 100)::integer::text, 2, '0') else '' end || ' ₽'
$$;
revoke all on function gimmi_market.rub(numeric) from public, anon, authenticated;

-- История торгов: что снято с торгов и почему. Имён и номеров людей здесь нет: «покупатель» и «продавец» видны по виду записи.
create table if not exists hochu_auction_private.bid_marks (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.requests(id) on delete cascade,
  offer_id uuid not null references public.offers(id) on delete cascade,
  kind text not null check (kind in ('rejected', 'restored', 'withdrawn', 'rebid')),
  price numeric(12,2) not null,
  reason text not null default '' check (char_length(reason) <= 120),
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists bid_marks_request_idx on hochu_auction_private.bid_marks (request_id, id desc);
create index if not exists bid_marks_offer_idx on hochu_auction_private.bid_marks (offer_id);
alter table hochu_auction_private.bid_marks enable row level security;
revoke all on hochu_auction_private.bid_marks from public, anon, authenticated;
drop policy if exists auction_marks_deny_direct on hochu_auction_private.bid_marks;
create policy auction_marks_deny_direct on hochu_auction_private.bid_marks to anon, authenticated using (false) with check (false);

-- Первая ставка, которую продавец отозвал: предложение остаётся (переписка, фото), но в торгах не участвует,
-- пока продавец не поставит цену заново.
create table if not exists hochu_auction_private.withdrawn (
  offer_id uuid primary key references public.offers(id) on delete cascade,
  price numeric(12,2) not null,
  created_at timestamptz not null default clock_timestamp()
);
alter table hochu_auction_private.withdrawn enable row level security;
revoke all on hochu_auction_private.withdrawn from public, anon, authenticated;
drop policy if exists auction_withdrawn_deny_direct on hochu_auction_private.withdrawn;
create policy auction_withdrawn_deny_direct on hochu_auction_private.withdrawn to anon, authenticated using (false) with check (false);

-- Участвует ли ставка в расчёте лучшей цены.
create or replace function hochu_auction_private.counts(p_offer uuid, p_seller uuid, p_buyer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.hochu_suspensions s where s.user_id = p_seller)
    and not exists (select 1 from hochu_trade_private.feedback f where f.offer_id = p_offer and f.active)
    and not exists (select 1 from hochu_auction_private.withdrawn w where w.offer_id = p_offer)
    and not hochu_workspace_private.blocked(p_buyer, p_seller)
    and public.gimmi_offer_visible_v151(p_offer)
$$;
revoke all on function hochu_auction_private.counts(uuid, uuid, uuid) from public, anon, authenticated;

-- Проверка ставки. Отличия от прежней: лучшая цена — только по участвующим ставкам; отозванную первую ставку можно
-- поставить заново любой допустимой ценой; возврат прежней цены при отзыве идёт мимо проверок (признак ставит только
-- gimmi_auction_withdraw).
create or replace function hochu_auction_private.guard_offer() returns trigger
language plpgsql security definer set search_path = '' as $function$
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
  if a.request_id is null then raise exception 'Изменение цены доступно только в торгах';end if;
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
  raise exception 'Цена должна быть не выше % ₽',coalesce(best-a.min_step,r.budget) using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':auction',0));
 if (select count(*) from hochu_auction_private.bid_events where seller_id=auth.uid() and created_at>clock_timestamp()-interval '1 hour')>=30 then
  raise exception 'Не более 30 ставок в час. Попробуй позже';
 end if;
 return new;
end;$function$;

-- Запись ставки. Возврат цены при отзыве — не ставка; ставка после отзыва снимает отметку «отозвана».
create or replace function hochu_auction_private.record_bid() returns trigger
language plpgsql security definer set search_path = '' as $function$
declare previous_offer uuid; previous_seller uuid; req_title text; best_other numeric; v_buyer uuid; again boolean;
begin
 if tg_op='UPDATE' and coalesce(pg_catalog.current_setting('gimmi.auction_undo', true), '')='on' then return new; end if;
 if auth.uid() is null then raise exception 'Требуется авторизация' using errcode='42501';end if;
 if not exists(select 1 from hochu_auction_private.auctions where request_id=new.request_id) then return new;end if;
 insert into hochu_auction_private.bid_events(request_id,offer_id,seller_id,price) values(new.request_id,new.id,new.seller_id,new.price);
 update hochu_auction_private.auctions set revision=revision+1 where request_id=new.request_id;
 delete from hochu_auction_private.withdrawn where offer_id=new.id;
 again:=found;
 if again then
  insert into hochu_auction_private.bid_marks(request_id,offer_id,kind,price) values(new.request_id,new.id,'rebid',new.price);
 end if;
 select buyer_id,title into v_buyer,req_title from public.requests where id=new.request_id;
 select o.id,o.seller_id,o.price into previous_offer,previous_seller,best_other from public.offers o
 where o.request_id=new.request_id and o.id<>new.id
  and hochu_auction_private.counts(o.id,o.seller_id,v_buyer)
 order by o.price,o.created_at,o.id limit 1;
 -- On UPDATE, the old own price may have been the actual previous leader.
 if previous_offer is not null and (tg_op='INSERT' or again or old.price>best_other) and new.price<best_other
  and hochu_auction_private.counts(new.id,new.seller_id,v_buyer) then
  insert into public.notifications(recipient_id,offer_id,title,body)
  values(previous_seller,previous_offer,'Твою цену перебили','В торгах появилась цена '||new.price||' ₽. Можно снизить свою ставку до окончания торгов.');
 end if;
 if tg_op='UPDATE' then
  insert into public.notifications(recipient_id,offer_id,title,body)
  values(v_buyer,new.id,'Продавец снизил цену','Новая цена '||new.price||' ₽ по желанию «'||left(req_title,70)||'»');
 end if;
 return new;
end;$function$;

-- Состояние торгов: лучшая цена по участвующим ставкам, состояние своей ставки, право отозвать её и история снятых ставок.
create or replace function hochu_auction_private.state(p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare r public.requests%rowtype; a hochu_auction_private.auctions%rowtype; own public.offers%rowtype;
 best numeric; amount int; moment timestamptz; status text; maximum numeric; own_state text; last_bid timestamptz; undo boolean:=false; marks jsonb;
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
 and hochu_auction_private.counts(o.id,o.seller_id,r.buyer_id);
 select * into own from public.offers where request_id=r.id and seller_id=auth.uid();
 status:=case when exists(select 1 from public.deals where request_id=r.id and deals.status<>'cancelled') then 'selected' when r.status<>'open' or r.is_hidden then 'closed' when moment>=a.ends_at then 'ended' else 'active' end;
 maximum:=case when best is null then r.budget else best-a.min_step end;
 if own.id is not null then
  own_state:=case when exists(select 1 from hochu_auction_private.withdrawn w where w.offer_id=own.id) then 'withdrawn'
   when exists(select 1 from hochu_trade_private.feedback f where f.offer_id=own.id and f.active) then 'rejected'
   when not public.gimmi_offer_visible_v151(own.id) then 'review'
   when not hochu_auction_private.counts(own.id,own.seller_id,r.buyer_id) then 'paused' end;
  select e.created_at into last_bid from hochu_auction_private.bid_events e where e.offer_id=own.id order by e.id desc limit 1;
  undo:=status='active' and own_state is null and last_bid>moment-interval '10 minutes' and a.ends_at-moment>interval '10 minutes'
   and not exists(select 1 from hochu_auction_private.bid_marks m where m.offer_id=own.id and m.kind='withdrawn');
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('kind',m.kind,'price',m.price,'reason',m.reason,
   'note',case when r.buyer_id=auth.uid() or m.offer_id=own.id then m.note else '' end,'at',m.created_at,'own',own.id is not null and m.offer_id=own.id) order by m.id desc),'[]'::jsonb)
  into marks from (select * from hochu_auction_private.bid_marks x where x.request_id=r.id order by x.id desc limit 20) m;
 return jsonb_build_object('request_id',r.id,'status',status,'ends_at',a.ends_at,'server_now',moment,'min_step',a.min_step,
 'best_price',best,'offer_count',amount,'max_next_price',maximum,'revision',a.revision,
 'own_offer_id',own.id,'own_price',own.price,'is_leader',own.id is not null and own_state is null and own.price=best,
 'can_bid',status='active' and r.buyer_id<>auth.uid() and maximum>=1 and public.hochu_account_active_v10() and coalesce(own_state,'withdrawn')='withdrawn',
 'own_state',own_state,'can_withdraw',undo,'withdraw_until',case when undo then last_bid+interval '10 minutes' end,'marks',marks);
end;$function$;

-- Остальные расчёты лучшей цены: лента торгов, «Мои торги», итоговые уведомления.
select pg_temp.patch('hochu_auction_private.feed(uuid[])',
  $$  and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id)) b$$,
  $$  and hochu_auction_private.counts(o.id,o.seller_id,r.buyer_id)) b$$);
select pg_temp.patch('hochu_auction_private.mine(text,integer,integer)',
  $$    and not exists(select 1 from public.hochu_suspensions s where s.user_id=candidate.seller_id)) b$$,
  $$    and hochu_auction_private.counts(candidate.id,candidate.seller_id,r.buyer_id)) b$$);
select pg_temp.patch('hochu_auction_private.process_end_notices(uuid[],timestamptz,integer)',
  $$   and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id);$$,
  $$   and hochu_auction_private.counts(o.id,o.seller_id,job.buyer_id);$$);

-- Отозванную ставку выбрать нельзя: продавец сам сказал, что цена ошибочна.
select pg_temp.patch('hochu_auction_private.guard_deal()',
  $$  if clock_timestamp()<finish then raise exception 'Выбрать продавца можно после окончания торгов';end if;$$,
  $$  if clock_timestamp()<finish then raise exception 'Выбрать продавца можно после окончания торгов';end if;
  if exists(select 1 from hochu_auction_private.withdrawn w where w.offer_id=new.offer_id) then raise exception 'Продавец отозвал эту ставку. Выбери другое предложение' using errcode='42501';end if;$$);

-- «Отклонить с причиной»: в торгах — запись в историю; новая причина «Цена похожа на ошибку».
-- Прежние строки новому списку причин подходят: ограничение добавляется без проверки таблицы под блокировкой, проверка — следом.
alter table hochu_trade_private.feedback drop constraint if exists feedback_reason_check;
alter table hochu_trade_private.feedback add constraint feedback_reason_check
  check (reason = any (array['price', 'model', 'delivery', 'other', 'unspecified', 'mistake'])) not valid;
alter table hochu_trade_private.feedback validate constraint feedback_reason_check;
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$if reason not in('price','model','delivery','other','unspecified')$$,
  $$if reason not in('price','model','delivery','other','unspecified','mistake')$$);
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$when 'other' then 'Другая причина' else 'Причина не указана' end||case when pnote<>'' then ': '||pnote else '' end);$$,
  $$when 'other' then 'Другая причина' when 'mistake' then 'Цена похожа на ошибку' else 'Причина не указана' end||case when pnote<>'' then ': '||pnote else '' end);$$);
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$on conflict(offer_id) do update set reason=excluded.reason,note=excluded.note,active=excluded.active,updated_at=clock_timestamp();$$,
  $$on conflict(offer_id) do update set reason=excluded.reason,note=excluded.note,active=excluded.active,updated_at=clock_timestamp();
  if exists(select 1 from hochu_auction_private.auctions where request_id=r.id) and flag is distinct from coalesce(f.active,false) then
   insert into hochu_auction_private.bid_marks(request_id,offer_id,kind,price,reason,note)
   values(r.id,o.id,case when flag then 'rejected' else 'restored' end,o.price,case when not flag then '' else case reason when 'price' then 'Не подошла цена' when 'model' then 'Не подошла модель или характеристики' when 'delivery' then 'Не подошли условия получения' when 'other' then 'Другая причина' when 'mistake' then 'Цена похожа на ошибку' else 'Причина не указана' end end,case when flag then pnote else '' end);
   update hochu_auction_private.auctions set revision=revision+1 where request_id=r.id;
  end if;$$);

-- Продавец отзывает свою ставку: только что поставленную (10 минут), один раз за торги и не в последние 10 минут торгов.
create or replace function public.gimmi_auction_withdraw(p_offer_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare actor uuid := auth.uid(); o public.offers%rowtype; r public.requests%rowtype; a hochu_auction_private.auctions%rowtype;
  v_last record; v_prev numeric; v_best numeric;
begin
  if actor is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Требуется активный аккаунт продавца' using errcode = '42501';
  end if;
  select * into o from public.offers where id = p_offer_id and seller_id = actor;
  if not found then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  select * into r from public.requests where id = o.request_id for update;
  select * into o from public.offers where id = p_offer_id for update;
  select * into a from hochu_auction_private.auctions where request_id = r.id for update;
  if a.request_id is null or r.status <> 'open' or r.is_hidden or clock_timestamp() >= a.ends_at
     or exists (select 1 from public.deals d where d.request_id = r.id and d.status <> 'cancelled') then
    raise exception 'Торги уже не идут: ставку не отозвать' using errcode = '55000';
  end if;
  if exists (select 1 from hochu_auction_private.bid_marks m where m.offer_id = o.id and m.kind = 'withdrawn') then
    raise exception 'Отозвать ставку в этих торгах можно один раз' using errcode = '55000';
  end if;
  select e.id, e.price, e.created_at into v_last from hochu_auction_private.bid_events e where e.offer_id = o.id order by e.id desc limit 1;
  if v_last.id is null or v_last.created_at <= clock_timestamp() - interval '10 minutes' then
    raise exception 'Отозвать ставку можно в первые 10 минут' using errcode = '55000';
  end if;
  if a.ends_at - clock_timestamp() <= interval '10 minutes' then
    raise exception 'До конца торгов меньше 10 минут: ставку уже не отозвать. Напиши покупателю — он может её отклонить' using errcode = '55000';
  end if;
  select e.price into v_prev from hochu_auction_private.bid_events e where e.offer_id = o.id and e.id < v_last.id order by e.id desc limit 1;
  if v_prev is not null and v_prev > o.price then
    -- Сниженная цена возвращается к прежней ставке.
    perform pg_catalog.set_config('gimmi.auction_undo', 'on', true);
    update public.offers set price = v_prev where id = o.id;
    perform pg_catalog.set_config('gimmi.auction_undo', '', true);
  else
    insert into hochu_auction_private.withdrawn (offer_id, price) values (o.id, o.price) on conflict (offer_id) do nothing;
  end if;
  insert into hochu_auction_private.bid_marks (request_id, offer_id, kind, price) values (r.id, o.id, 'withdrawn', o.price);
  update hochu_auction_private.auctions set revision = revision + 1 where request_id = r.id;
  select min(x.price) into v_best from public.offers x where x.request_id = r.id and hochu_auction_private.counts(x.id, x.seller_id, r.buyer_id);
  insert into public.notifications (recipient_id, request_id, offer_id, title, body)
  values (r.buyer_id, r.id, o.id, 'Продавец отозвал ставку',
          'По желанию «' || left(r.title, 70) || '» отозвана ставка ' || gimmi_market.rub(o.price) || '. '
          || case when v_best is null then 'Других ставок пока нет.' else 'Лучшая цена сейчас — ' || gimmi_market.rub(v_best) || '.' end);
  return hochu_auction_private.state(r.id);
end $function$;
revoke all on function public.gimmi_auction_withdraw(uuid) from public, anon;
grant execute on function public.gimmi_auction_withdraw(uuid) to authenticated;
