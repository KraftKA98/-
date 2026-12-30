set local lock_timeout = '2s';
create or replace function gimmi_absence.finish_due(p_seller uuid default null) returns integer
language plpgsql security definer set search_path='' as $$
declare p gimmi_absence.periods%rowtype; q int; w int; n int:=0;
begin
 for p in select * from gimmi_absence.periods where summary_at is null and ended_at<=now() and (p_seller is null or seller_id=p_seller) order by ended_at limit 50 for update skip locked loop
   select count(*) into q from public.messages m join public.offers o on o.id=m.offer_id
     where o.seller_id=p.seller_id and m.sender_id<>p.seller_id and m.created_at>=p.started_at and m.created_at<p.ended_at;
   select q+count(*) into q from public.hochu_direct_messages_v237 m join public.hochu_direct_chats_v237 c on c.id=m.chat_id
     where p.seller_id in(c.user_low,c.user_high) and m.sender_id<>p.seller_id and m.created_at>=p.started_at and m.created_at<p.ended_at;
   -- То же правило gimmi_absence.matches: один набор строк, не по одному RPC на желание.
   select gimmi_absence.count_wishes(p.seller_id,p.started_at,p.ended_at) into w;
   if q>0 or w>0 then
     insert into public.notifications(recipient_id,kind,title,body) values(p.seller_id,'absence','Пока тебя не было',
        'Сообщений: '||q||'. Новых открытых желаний по твоей теме: '||w||'.');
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
create or replace function public.gimmi_reoffer(p_action text,p_offer uuid,p_target uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); o public.offers%rowtype; r public.requests%rowtype; st text; result jsonb;
begin
 if p_action is null or p_action not in ('sold','watch','record','state','find','draft') then
  raise exception 'Неизвестное действие' using errcode='22023';
 end if;
 if actor is null or not public.hochu_account_active_v10() or not gimmi_reoffer.eligible(p_offer,actor) then
  raise exception 'Предложение недоступно для повторной отправки' using errcode='42501';
 end if;
 select * into o from public.offers where id=p_offer;
 select state into st from gimmi_reoffer.stock where source=p_offer;
 if p_action='sold' then
  insert into gimmi_reoffer.stock(source,state) values(p_offer,'sold') on conflict(source) do update set state='sold',watch_until=null,changed_at=now();
  return jsonb_build_object('state','sold');
 end if;
 if st='sold' then return jsonb_build_object('state','sold'); end if;
 if p_action='watch' then
  insert into gimmi_reoffer.stock(source,state,watch_until) values(p_offer,'watch',now()+interval '60 days')
   on conflict(source) do update set state='watch',watch_until=case when gimmi_reoffer.stock.watch_until>now() then gimmi_reoffer.stock.watch_until else excluded.watch_until end,changed_at=now();
  return jsonb_build_object('state','watch','days',60);
 elsif p_action='record' then
  if not exists(select 1 from public.offers n join public.requests w on w.id=n.request_id where n.id=p_target and n.seller_id=actor and n.request_id<>o.request_id and n.created_at>now()-interval '10 minutes' and gimmi_reoffer.matches(p_offer,w,true)) then
   raise exception 'Новое предложение недоступно' using errcode='42501';
  end if;
  insert into gimmi_reoffer.sent(offer_id,source) values(p_target,p_offer) on conflict do nothing;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='state' then return jsonb_build_object('state',coalesce(st,'available')); end if;
 if p_action='draft' then
  select * into r from public.requests where id=p_target;
  if r.id is null or not gimmi_reoffer.matches(p_offer,r,false) then raise exception 'Желание уже недоступно'; end if;
  return jsonb_build_object('request_id', r.id,'price',o.price,'description',o.description,
   'photos',coalesce((select jsonb_agg(i.path order by i.path) from public.offer_images i where i.offer_id=o.id and i.path like actor::text||'/'||o.id::text||'/%'),'[]'::jsonb));
 end if;
 if st is null and not gimmi_maintenance.read_only() then insert into gimmi_reoffer.stock(source,state) values(p_offer,'available') on conflict do nothing; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'budget',x.budget,'city',x.city)),'[]'::jsonb)
 into result from (select n.id,n.title,n.budget,n.city from public.requests n
  join public.requests origin on origin.id=o.request_id
  where n.category=origin.category and n.status='open' and not n.is_hidden and gimmi_reoffer.matches(p_offer,n)
  order by n.created_at desc,n.id limit 3) x;
 return jsonb_build_object('state',coalesce(st,'available'),'items',result);
end $$;
create or replace function gimmi_reoffer.notify(n public.requests) returns void
language plpgsql security definer set search_path='' as $$
begin
 with matched as (
  insert into gimmi_reoffer.seen(source,request_id)
   select s.source,n.id from gimmi_reoffer.stock s where s.state='watch' and s.watch_until>now() and gimmi_reoffer.matches(s.source,n)
   order by s.source limit 250 on conflict do nothing returning source
 )
 insert into public.notifications(recipient_id,request_id,offer_id,title,body)
  select o.seller_id,n.id,o.id,'Появилось желание для твоей вещи','Подходящее желание: «'||left(n.title,80)||'». Проверь условия перед ответом.'
  from matched m join public.offers o on o.id=m.source;
end $$;
delete from gimmi_ops_v151.tasks where name='reoffer-stock';
drop function gimmi_reoffer.missed(uuid,timestamptz,timestamptz);
drop function gimmi_reoffer.finish_stock();
drop function gimmi_reoffer.completed_since(uuid,timestamptz);
drop index public.reoffer_wish_lookup;
drop index gimmi_reoffer.reoffer_sent_source;
drop index gimmi_reoffer.reoffer_seen_time;
drop index gimmi_reoffer.reoffer_seen_wish;
alter table gimmi_reoffer.seen drop column seen_at;
alter table gimmi_reoffer.stock drop column sold_prev_state,drop column sold_prev_watch_until,drop column sold_prev_changed_at;
