-- Аудит 986: EXPLAIN на 332 тыс. пар показал 66 млн сравнений. Группируем одинаковые признаки желаний, вычитаем точные исключения.
set local lock_timeout = '2s';
create or replace function gimmi_digest.plan_slice(p_ids uuid[])
returns table (seller_id uuid, wishes integer, unanswered integer, last_sent timestamptz, visit timestamptz)
language sql stable security definer set search_path = '' set jit='off' set enable_nestloop='off' set work_mem='48MB' as $function$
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
       and not exists(select 1 from hochu_deletion_private.markers k where k.user_id=v.seller_id)
  ), subs as materialized (
    select s.seller_id,s.category,lower(btrim(s.city)) city,s.min_budget,s.max_budget
    from public.seller_subscriptions s join cand c on c.seller_id=s.seller_id where s.enabled
  ), wk0 as materialized (
    select r.id,r.buyer_id,lower(btrim(r.city)) city,r.budget,r.category
    from public.requests r where r.status='open' and not r.is_hidden and r.created_at>now()-interval '7 days'
      and not exists(select 1 from hochu_deletion_private.markers k where k.user_id=r.buyer_id)
  ), categories as materialized (
    select d.category,public.gimmi_category_keys_v158(d.category) as keys from (select distinct category from wk0) d
  ), wk as materialized (
    select w.*,not exists(select 1 from public.offers o where o.request_id=w.id) as unanswered
    from wk0 w
  ), groups as materialized (
    -- Сначала одинаковые признаки желаний в одну группу; бюджет не округляем.
    select w.category,w.city,w.budget,count(*)::integer wishes,count(*) filter(where w.unanswered)::integer unanswered
      from wk w group by w.category,w.city,w.budget
  ), group_matches as materialized (
    -- Пересекающиеся подписки на одну и ту же группу считаются только один раз.
    select distinct s.seller_id,g.category,g.city,g.budget,g.wishes,g.unanswered
      from groups g join categories c on c.category=g.category cross join lateral unnest(c.keys) k(key)
      join subs s on s.category=k.key and (s.city='' or s.city=g.city)
       and (s.min_budget is null or g.budget>=s.min_budget) and (s.max_budget is null or g.budget<=s.max_budget)
  ), totals as materialized (
    select g.seller_id,sum(g.wishes)::integer wishes,sum(g.unanswered)::integer unanswered
     from group_matches g group by g.seller_id
  ), exclusions as materialized (
    -- Вычитаем только реальные исключения (собственное желание, свой ответ, блокировки).
    -- UNION исключает двойное вычитание одного и того же желания.
    select c.seller_id,w.id as wish_id from cand c join wk w on w.buyer_id=c.seller_id
    union
    select c.seller_id,o.request_id from cand c join public.offers o on o.seller_id=c.seller_id join wk w on w.id=o.request_id
    union
    select c.seller_id,w.id from cand c join hochu_workspace_private.blocks b on b.owner_id=c.seller_id join wk w on w.buyer_id=b.other_id
    union
    select c.seller_id,w.id from cand c join hochu_workspace_private.blocks b on b.other_id=c.seller_id join wk w on w.buyer_id=b.owner_id
  ), deductions as materialized (
    select e.seller_id,count(*)::integer wishes,count(*) filter(where w.unanswered)::integer unanswered
     from exclusions e join wk w on w.id=e.wish_id
     join group_matches g on g.seller_id=e.seller_id and g.category=w.category and g.city is not distinct from w.city and g.budget is not distinct from w.budget
     group by e.seller_id
  )
  select t.seller_id,(t.wishes-coalesce(d.wishes,0))::integer,(t.unanswered-coalesce(d.unanswered,0))::integer,
    (select max(h.sent_at) from gimmi_digest.sent h where h.user_id=t.seller_id),c.visit
  from totals t join cand c on c.seller_id=t.seller_id left join deductions d on d.seller_id=t.seller_id
  where t.wishes>coalesce(d.wishes,0)

$function$;
