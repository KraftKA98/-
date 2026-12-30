set local lock_timeout = '2s';
create or replace function gimmi_reoffer.matches(p_source uuid,n public.requests,p_allow_existing boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.offers o join public.requests r on r.id=o.request_id
  where o.id=p_source and n.id<>r.id and n.buyer_id<>o.seller_id
   and gimmi_reoffer.eligible(o.id,o.seller_id)
   and n.status='open' and not n.is_hidden and n.expired_at is null and (n.expires_at is null or n.expires_at>now())
   and n.category=r.category and lower(btrim(n.city))=lower(btrim(r.city))
   and n.budget>=o.price and coalesce(n.quantity,1)=coalesce(r.quantity,1)
   and (lower(btrim(n.title))=lower(btrim(r.title))
     or (length(btrim(r.title))>=5 and strpos(lower(n.title),lower(btrim(r.title)))>0)
     or (length(btrim(n.title))>=5 and strpos(lower(r.title),lower(btrim(n.title)))>0))
   and not hochu_workspace_private.blocked(o.seller_id,n.buyer_id)
   and not exists(select 1 from public.hochu_suspensions s where s.user_id=n.buyer_id or s.user_id=o.seller_id)
   and not exists(select 1 from public.deals d where d.request_id=n.id and d.status<>'cancelled')
   and (p_allow_existing or not exists(select 1 from public.offers x where x.request_id=n.id and x.seller_id=o.seller_id)))
$$;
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
drop function gimmi_reoffer.match_sources(public.requests,uuid[],boolean);
