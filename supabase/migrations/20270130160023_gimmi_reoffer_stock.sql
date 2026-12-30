-- Аудит 66, пп. 965/985: законченная повторная продажа останавливает подписку, а не навсегда запрещает ещё одну вещь.
set local lock_timeout = '2s';
alter table gimmi_reoffer.stock add column sold_prev_state text check(sold_prev_state in ('available','watch')),
 add column sold_prev_watch_until timestamptz,add column sold_prev_changed_at timestamptz;
alter table gimmi_reoffer.seen add column seen_at timestamptz not null default now();
create index reoffer_seen_wish on gimmi_reoffer.seen(request_id);
create index reoffer_seen_time on gimmi_reoffer.seen(seen_at);
create index reoffer_sent_source on gimmi_reoffer.sent(source);
create index reoffer_wish_lookup on public.requests(category,lower(btrim(city)),budget,created_at desc) where status='open' and not is_hidden and expired_at is null;
create function gimmi_reoffer.completed_since(p_source uuid,p_since timestamptz) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from gimmi_reoffer.sent s join public.deals d on d.offer_id=s.offer_id
   where s.source=p_source and d.status='completed' and coalesce(d.completed_at,d.selected_at)>=p_since)
$$;
revoke all on function gimmi_reoffer.completed_since(uuid,timestamptz) from public,anon,authenticated;
create function gimmi_reoffer.finish_stock() returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 with due as materialized (
   select s.source from gimmi_reoffer.stock s where s.state='watch' and gimmi_reoffer.completed_since(s.source,s.changed_at)
   order by s.source limit 250 for update of s skip locked
 ), stopped as (
   update gimmi_reoffer.stock s set state='available',watch_until=null,changed_at=clock_timestamp() from due d where s.source=d.source returning s.source
 ), sent as (
   insert into public.notifications(recipient_id,request_id,offer_id,title,body)
   select o.seller_id,o.request_id,o.id,'Есть ещё такая вещь?','Предыдущая вещь продана. Если есть ещё одна, снова включи подбор.'
     from stopped d join public.offers o on o.id=d.source returning id
 ) select count(*) into n from sent;
 -- Метки показанного старше срока подписки и обычного срока желания не держим бесконечно.
 delete from gimmi_reoffer.seen where seen_at<now()-interval '90 days';
 return n;
end $$;
revoke all on function gimmi_reoffer.finish_stock() from public,anon,authenticated;
insert into gimmi_ops_v151.tasks(name,fn,every,priority)
values('reoffer-stock','gimmi_reoffer.finish_stock()',interval '5 minutes',70)
on conflict(name) do update set fn=excluded.fn,every=excluded.every,enabled=true;
create function gimmi_reoffer.missed(p_seller uuid,p_start timestamptz,p_end timestamptz) returns integer
language sql stable security definer set search_path='' as $$
 with stock as materialized (
   select s.source,s.changed_at,o.price,r.category,r.city,r.quantity,r.id as origin
   from gimmi_reoffer.stock s join public.offers o on o.id=s.source join public.requests r on r.id=o.request_id
   where o.seller_id=p_seller and s.state='watch' and s.watch_until>now() and not gimmi_reoffer.completed_since(s.source,s.changed_at)
 ), candidates as materialized (
   select s.source,n as wish from stock s join public.requests n on n.category=s.category and lower(btrim(n.city))=lower(btrim(s.city))
    and n.budget>=s.price and coalesce(n.quantity,1)=coalesce(s.quantity,1)
   where n.created_at>=p_start and n.created_at<p_end and n.status='open' and not n.is_hidden and n.expired_at is null
     and n.id<>s.origin and n.buyer_id<>p_seller
 ) select count(distinct (c.wish).id)::integer from candidates c where gimmi_reoffer.matches(c.source,c.wish)
$$;
revoke all on function gimmi_reoffer.missed(uuid,timestamptz,timestamptz) from public,anon,authenticated;
create or replace function public.gimmi_reoffer(p_action text,p_offer uuid,p_target uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); o public.offers%rowtype; r public.requests%rowtype; st text; result jsonb; stock gimmi_reoffer.stock%rowtype;
begin
 if p_action is null or p_action not in ('sold','undo','watch','record','state','find','draft') then
  raise exception 'Неизвестное действие' using errcode='22023';
 end if;
 if actor is null or not public.hochu_account_active_v10() or not gimmi_reoffer.eligible(p_offer,actor) then
  raise exception 'Предложение недоступно для повторной отправки' using errcode='42501';
 end if;
 select * into o from public.offers where id=p_offer;
 select * into stock from gimmi_reoffer.stock where source=p_offer;
 st:=stock.state;
 if p_action='sold' then
  insert into gimmi_reoffer.stock(source,state,sold_prev_state,sold_prev_changed_at,changed_at) values(p_offer,'sold','available',clock_timestamp(),clock_timestamp())
  on conflict(source) do update set sold_prev_state=gimmi_reoffer.stock.state,sold_prev_watch_until=gimmi_reoffer.stock.watch_until,
    sold_prev_changed_at=gimmi_reoffer.stock.changed_at,state='sold',watch_until=null,changed_at=clock_timestamp()
    where gimmi_reoffer.stock.state<>'sold';
  return jsonb_build_object('state','sold');
 end if;
 if p_action='undo' then
   update gimmi_reoffer.stock s set state=case when s.sold_prev_state='watch' and s.sold_prev_watch_until>now() then 'watch' else 'available' end,
     watch_until=case when s.sold_prev_state='watch' and s.sold_prev_watch_until>now() then s.sold_prev_watch_until end,
     changed_at=coalesce(s.sold_prev_changed_at,clock_timestamp()),sold_prev_state=null,sold_prev_watch_until=null,sold_prev_changed_at=null
     where s.source=p_offer and s.state='sold' and s.sold_prev_state is not null and s.changed_at>clock_timestamp()-interval '30 seconds'
     returning state into st;
   if not found then raise exception 'Отмена уже недоступна' using errcode='55000';end if;
   return jsonb_build_object('state',st);
 end if;
 if st='sold' then return jsonb_build_object('state','sold'); end if;
 if p_action='watch' then
  insert into gimmi_reoffer.stock(source,state,watch_until,changed_at) values(p_offer,'watch',now()+interval '60 days',clock_timestamp())
   on conflict(source) do update set state='watch',watch_until=case when gimmi_reoffer.stock.watch_until>now() then gimmi_reoffer.stock.watch_until else excluded.watch_until end,changed_at=clock_timestamp();
  return jsonb_build_object('state','watch','days',60);
 elsif p_action='record' then
  if not exists(select 1 from public.offers n join public.requests w on w.id=n.request_id where n.id=p_target and n.seller_id=actor and n.request_id<>o.request_id and n.created_at>now()-interval '10 minutes' and gimmi_reoffer.matches(p_offer,w,true)) then
   raise exception 'Новое предложение недоступно' using errcode='42501';
  end if;
  insert into gimmi_reoffer.sent(offer_id,source) values(p_target,p_offer) on conflict do nothing;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='state' then
   return jsonb_build_object('state',case when st='watch' and gimmi_reoffer.completed_since(p_offer,stock.changed_at) then 'available' else coalesce(st,'available') end);
 end if;
 if p_action='draft' then
  select * into r from public.requests where id=p_target;
  if r.id is null or (st='watch' and gimmi_reoffer.completed_since(p_offer,stock.changed_at)) or not gimmi_reoffer.matches(p_offer,r,false) then raise exception 'Желание уже недоступно'; end if;
  return jsonb_build_object('request_id', r.id,'price',o.price,'description',o.description,
   'photos',coalesce((select jsonb_agg(i.path order by i.path) from public.offer_images i where i.offer_id=o.id and i.path like actor::text||'/'||o.id::text||'/%'),'[]'::jsonb));
 end if;
 -- «Да» в окне «Вещь ещё есть?» — явное подтверждение наличия ещё одной вещи.
 if st='watch' and gimmi_reoffer.completed_since(p_offer,stock.changed_at) then
   if not gimmi_maintenance.read_only() then
     update gimmi_reoffer.stock set state='available',watch_until=null,changed_at=clock_timestamp() where source=p_offer;
   end if;
   st:='available';
 end if;
 if st is null and not gimmi_maintenance.read_only() then insert into gimmi_reoffer.stock(source,state) values(p_offer,'available') on conflict do nothing; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'budget',x.budget,'city',x.city)),'[]'::jsonb)
 into result from (select n.id,n.title,n.budget,n.city from public.requests n
  join public.requests origin on origin.id=o.request_id
  where n.category=origin.category and n.status='open' and not n.is_hidden and n.expired_at is null
    and lower(btrim(n.city))=lower(btrim(origin.city)) and n.budget>=o.price and coalesce(n.quantity,1)=coalesce(origin.quantity,1)
    and gimmi_reoffer.matches(p_offer,n)
  order by n.created_at desc,n.id limit 3) x;
 return jsonb_build_object('state',coalesce(st,'available'),'items',result);
end $$;
create or replace function gimmi_reoffer.notify(n public.requests) returns void
language plpgsql security definer set search_path='' as $$
begin
 with candidates as materialized (
   select s.source,s.changed_at,o.seller_id from gimmi_reoffer.stock s join public.offers o on o.id=s.source
   join public.requests r on r.id=o.request_id
   where s.state='watch' and s.watch_until>now() and n.category=r.category and lower(btrim(n.city))=lower(btrim(r.city))
      and n.budget>=o.price and coalesce(n.quantity,1)=coalesce(r.quantity,1) and n.id<>r.id and n.buyer_id<>o.seller_id
 ), matched as (
  insert into gimmi_reoffer.seen(source,request_id)
   select c.source,n.id from candidates c
   where gimmi_absence.active(c.seller_id) is null
     and not exists(select 1 from gimmi_absence.periods p where p.seller_id=c.seller_id and n.created_at>=p.started_at and n.created_at<p.ended_at)
     and not gimmi_reoffer.completed_since(c.source,c.changed_at) and gimmi_reoffer.matches(c.source,n)
   order by c.source limit 250 on conflict do nothing returning source
 )
 insert into public.notifications(recipient_id,request_id,offer_id,title,body)
  select o.seller_id,n.id,o.id,'Появилось желание для твоей вещи','Подходящее желание: «'||left(n.title,80)||'». Проверь условия перед ответом.'
  from matched m join public.offers o on o.id=m.source;
end $$;
create or replace function gimmi_absence.finish_due(p_seller uuid default null) returns integer
language plpgsql security definer set search_path='' as $$
declare p gimmi_absence.periods%rowtype; q int; w int; reuse int; n int:=0;
begin
 for p in select * from gimmi_absence.periods where summary_at is null and ended_at<=now() and (p_seller is null or seller_id=p_seller) order by ended_at limit 50 for update skip locked loop
   select count(*) into q from public.messages m join public.offers o on o.id=m.offer_id
     where o.seller_id=p.seller_id and m.sender_id<>p.seller_id and m.created_at>=p.started_at and m.created_at<p.ended_at;
   select q+count(*) into q from public.hochu_direct_messages_v237 m join public.hochu_direct_chats_v237 c on c.id=m.chat_id
     where p.seller_id in(c.user_low,c.user_high) and m.sender_id<>p.seller_id and m.created_at>=p.started_at and m.created_at<p.ended_at;
   -- То же правило gimmi_absence.matches: один набор строк, не по одному RPC на желание.
   select gimmi_absence.count_wishes(p.seller_id,p.started_at,p.ended_at) into w;
   select gimmi_reoffer.missed(p.seller_id,p.started_at,p.ended_at) into reuse;
   if q>0 or w>0 or reuse>0 then
     insert into public.notifications(recipient_id,kind,title,body) values(p.seller_id,'absence','Пока тебя не было',
        'Сообщений: '||q||'. Новых открытых желаний по твоей теме: '||w||'.'||case when reuse>0 then ' Подходящих желаний для твоих вещей: '||reuse||'.' else '' end);
   end if;
   update gimmi_absence.periods set summary_at=now(),note='' where id=p.id;
   update gimmi_v151_trust.cache set dirty=true where seller_id=p.seller_id;
   delete from gimmi_v156_private.response_cache where seller_id=p.seller_id;
   n:=n+1;
 end loop;
 -- Окно оценки доверия — 180 дней. После него интервалы не нужны.
 delete from gimmi_absence.periods where summary_at is not null and ended_at<now()-interval '190 days';
 return n;
end $$;
