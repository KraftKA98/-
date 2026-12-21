-- ГИММИ 164.3.1 (аудит, п. 263): автор желания видит, скольким продавцам уходит оповещение о нём.
-- Рассылка идёт через очередь в течение минуты, поэтому считаются не готовые уведомления, а подписки продавцов
-- по тем же условиям, что в gimmi_outbox.request_match (категория, город, бюджет; не больше 250).
-- Чужое, скрытое или закрытое желание — null.
create or replace function public.gimmi_wish_reach(p_request uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (select least(count(distinct s.seller_id), 250)::integer
            from public.seller_subscriptions s
           where s.enabled and s.category = any(public.gimmi_category_keys_v158(r.category))
             and s.seller_id <> r.buyer_id
             and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))
             and (s.min_budget is null or r.budget >= s.min_budget)
             and (s.max_budget is null or r.budget <= s.max_budget))
    from public.requests r
   where r.id = p_request and r.buyer_id = (select auth.uid()) and r.status = 'open' and not r.is_hidden;
$$;
revoke all on function public.gimmi_wish_reach(uuid) from public, anon;
grant execute on function public.gimmi_wish_reach(uuid) to authenticated;
