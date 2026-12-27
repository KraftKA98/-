-- Откат 20270128110400_gimmi_match_once.sql: прежний подбор с вызовом функции разделов на каждое желание.
CREATE OR REPLACE FUNCTION public.hochu_matching_requests_v9()
 RETURNS SETOF requests
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select r.* from public.requests r
  where r.status = 'open'
    and r.buyer_id <> (select auth.uid())
    and exists (
      select 1 from public.seller_subscriptions s
      where s.seller_id = (select auth.uid()) and s.enabled
        and s.category = any(public.gimmi_category_keys_v158(r.category))
        and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))
        and (s.min_budget is null or r.budget >= s.min_budget)
        and (s.max_budget is null or r.budget <= s.max_budget)
    )
  order by r.created_at desc
  limit 100;
$function$

;
