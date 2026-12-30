-- Аудит 985: дорогая часть подбора также одним запросом, правило общее для ручного поиска и уведомлений.
set local lock_timeout = '2s';
create function gimmi_reoffer.match_sources(n public.requests,p_sources uuid[],p_allow_existing boolean)
returns table(source uuid,seller_id uuid)
language sql stable security definer set search_path='' set jit='off' as $$
 select o.id,o.seller_id from unnest(p_sources) x(id) join public.offers o on o.id=x.id
 join public.requests r on r.id=o.request_id
 join hochu_workspace_private.category_map cm on cm.category=r.category
 where n.id<>r.id and n.buyer_id<>o.seller_id and not r.is_hidden and cm.parent not in ('Услуги','Работа','Другое')
   and not exists(select 1 from public.deals d where d.offer_id=o.id and d.status<>'cancelled')
   and (exists(select 1 from public.deals d where d.request_id=o.request_id and d.offer_id<>o.id)
     or exists(select 1 from public.deals d join hochu_workspace_private.events e on e.deal_id=d.id
         and e.stage='cancelled' and e.actor_id=d.buyer_id where d.offer_id=o.id and d.status='cancelled'))
   and not exists(select 1 from gimmi_v151_safety.queue q where q.offer_id=o.id and q.status<>'approved')
   and n.status='open' and not n.is_hidden and n.expired_at is null and (n.expires_at is null or n.expires_at>now())
   and n.category=r.category and lower(btrim(n.city))=lower(btrim(r.city))
   and n.budget>=o.price and coalesce(n.quantity,1)=coalesce(r.quantity,1)
   and (lower(btrim(n.title))=lower(btrim(r.title))
     or (length(btrim(r.title))>=5 and strpos(lower(n.title),lower(btrim(r.title)))>0)
     or (length(btrim(n.title))>=5 and strpos(lower(r.title),lower(btrim(n.title)))>0))
   and not exists(select 1 from hochu_workspace_private.blocks b where (b.owner_id=o.seller_id and b.other_id=n.buyer_id) or (b.owner_id=n.buyer_id and b.other_id=o.seller_id))
   and not exists(select 1 from hochu_deletion_private.markers k where k.user_id in(o.seller_id,n.buyer_id))
   and not exists(select 1 from public.hochu_suspensions s where s.user_id=n.buyer_id or s.user_id=o.seller_id)
   and not exists(select 1 from public.deals d where d.request_id=n.id and d.status<>'cancelled')
   and (p_allow_existing or not exists(select 1 from public.offers x where x.request_id=n.id and x.seller_id=o.seller_id))
$$;
revoke all on function gimmi_reoffer.match_sources(public.requests,uuid[],boolean) from public,anon,authenticated;
create or replace function gimmi_reoffer.matches(p_source uuid,n public.requests,p_allow_existing boolean default false) returns boolean
language sql stable security definer set search_path='' set jit='off' as $$
 select exists(select 1 from gimmi_reoffer.match_sources(n,array[p_source],p_allow_existing))
$$;
create or replace function gimmi_reoffer.notify(n public.requests) returns void
language plpgsql security definer set search_path='' set jit='off' as $$
begin
 with candidates as materialized (
   select s.source,s.changed_at,o.seller_id from gimmi_reoffer.stock s join public.offers o on o.id=s.source
   join public.requests r on r.id=o.request_id
   where s.state='watch' and s.watch_until>now() and n.category=r.category and lower(btrim(n.city))=lower(btrim(r.city))
      and n.budget>=o.price and coalesce(n.quantity,1)=coalesce(r.quantity,1) and n.id<>r.id and n.buyer_id<>o.seller_id
 ), ready as materialized (
   select c.source from candidates c
   where not exists(select 1 from gimmi_absence.periods p where p.seller_id=c.seller_id
      and ((p.started_at<=now() and p.ended_at>now()) or (n.created_at>=p.started_at and n.created_at<p.ended_at)))
     and not exists(select 1 from gimmi_reoffer.sent s join public.deals d on d.offer_id=s.offer_id
        where s.source=c.source and d.status='completed' and coalesce(d.completed_at,d.selected_at)>=c.changed_at)
 ), matched as (
  insert into gimmi_reoffer.seen(source,request_id)
   select m.source,n.id from gimmi_reoffer.match_sources(n,(select array_agg(r.source) from ready r),false) m
   order by m.source limit 250 on conflict do nothing returning source
 )
 insert into public.notifications(recipient_id,request_id,offer_id,title,body)
  select o.seller_id,n.id,o.id,'Появилось желание для твоей вещи','Подходящее желание: «'||left(n.title,80)||'». Проверь условия перед ответом.'
  from matched m join public.offers o on o.id=m.source;
end $$;
