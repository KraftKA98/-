-- Аудит 116, п. 726. Подбор желаний продавцу: включённые подписки раскрываются в «раздел и его подразделы» один раз,
-- а не функцией разделов на каждое открытое желание сайта. Список тот же: подписка на раздел включает подразделы.
-- Права и правила видимости прежние (функция работает от имени вызвавшего).

set local lock_timeout = '2s';
create or replace function public.hochu_matching_requests_v9()
returns setof public.requests language sql stable set search_path = '' as $function$
  with mine as materialized (
    select k.category, s.city = '' as anywhere, lower(btrim(s.city)) as city, s.min_budget, s.max_budget
      from public.seller_subscriptions s
      cross join lateral (select s.category union select t.child from public.gimmi_category_tree_v158 t where t.parent = s.category) k(category)
     where s.seller_id = (select auth.uid()) and s.enabled
  )
  select r.* from public.requests r
  where r.status = 'open'
    and r.buyer_id <> (select auth.uid())
    and exists (
      select 1 from mine m
      where m.category = r.category
        and (m.anywhere or m.city = lower(btrim(r.city)))
        and (m.min_budget is null or r.budget >= m.min_budget)
        and (m.max_budget is null or r.budget <= m.max_budget)
    )
  order by r.created_at desc, r.id desc
  limit 100;
$function$;
revoke all on function public.hochu_matching_requests_v9() from public, anon;
grant execute on function public.hochu_matching_requests_v9() to authenticated, service_role;
