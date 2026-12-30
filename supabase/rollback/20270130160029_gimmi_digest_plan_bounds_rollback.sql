set local lock_timeout = '2s';
create or replace function gimmi_digest.plan_slice(p_ids uuid[])
returns table (seller_id uuid, wishes integer, unanswered integer, last_sent timestamptz, visit timestamptz)
language sql stable security definer set search_path = '' set jit='off' as $function$
  with visits as materialized (
    select u.id seller_id,greatest(u.created_at,u.last_sign_in_at,max(greatest(s.created_at,s.refreshed_at at time zone 'UTC'))) as visit
     from auth.users u left join auth.sessions s on s.user_id=u.id where u.id=any(p_ids[1:200])
     group by u.id,u.created_at,u.last_sign_in_at
  ), cand as materialized (
    select v.seller_id,v.visit from visits v
     where v.visit<now()-interval '7 days'
       and not exists(select 1 from gimmi_push.prefs p where p.user_id=v.seller_id and not p.weekly)
       and not exists(select 1 from gimmi_digest.sent d where d.user_id=v.seller_id and d.sent_at>now()-interval '7 days'+interval '1 hour')
       and (select count(*) from gimmi_digest.sent d where d.user_id=v.seller_id and d.sent_at>v.visit)<3
       and not exists(select 1 from public.hochu_suspensions x where x.user_id=v.seller_id)
       and not exists(select 1 from hochu_deletion_private.jobs j where j.user_id=v.seller_id and j.stage<>'done')
  ), subs as materialized (
    select s.seller_id,s.category,lower(btrim(s.city)) city,s.min_budget,s.max_budget
    from public.seller_subscriptions s join cand c on c.seller_id=s.seller_id where s.enabled
  ), wk0 as materialized (
    select r.id,r.buyer_id,lower(btrim(r.city)) city,r.budget,r.category
    from public.requests r where r.status='open' and not r.is_hidden and r.created_at>now()-interval '7 days'
  ), categories as materialized (
    select d.category,public.gimmi_category_keys_v158(d.category) as keys from (select distinct category from wk0) d
  ), wk as materialized (
    select w.id,w.buyer_id,w.city,w.budget,c.keys,not exists(select 1 from public.offers o where o.request_id=w.id) as unanswered
    from wk0 w join categories c on c.category=w.category
  ), wkk as (
    select w.id,w.buyer_id,w.city,w.budget,w.unanswered,k.key
    from wk w cross join lateral unnest(w.keys) k(key)
  ), pairs as (
    select distinct s.seller_id, w.id, w.unanswered
      from wkk w
      join subs s
        on s.category=w.key
       and (s.city='' or s.city=w.city)
       and (s.min_budget is null or w.budget >= s.min_budget) and (s.max_budget is null or w.budget <= s.max_budget)
     where s.seller_id <> w.buyer_id
       and not exists (select 1 from public.offers o where o.request_id = w.id and o.seller_id = s.seller_id)
       -- то же, что hochu_workspace_private.blocked(автор, продавец): блокировка в любую сторону или удаляемый аккаунт
       and not exists (select 1 from hochu_workspace_private.blocks b where b.owner_id = w.buyer_id and b.other_id = s.seller_id)
       and not exists (select 1 from hochu_workspace_private.blocks b where b.owner_id = s.seller_id and b.other_id = w.buyer_id)
       and not exists (select 1 from hochu_deletion_private.markers k where k.user_id = w.buyer_id)
       and not exists (select 1 from hochu_deletion_private.markers k where k.user_id = s.seller_id)
  )
  select p.seller_id, count(*)::integer, (count(*) filter (where p.unanswered))::integer,
         (select max(d.sent_at) from gimmi_digest.sent d where d.user_id = p.seller_id), c.visit
    from pairs p join cand c on c.seller_id = p.seller_id
   group by p.seller_id, c.visit
$function$;
