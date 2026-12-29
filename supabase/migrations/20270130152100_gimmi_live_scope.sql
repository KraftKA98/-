-- Два индексируемых поиска, объединённых под прежними правами RLS.
create or replace function public.gimmi_live_scope()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  with own as (
    select r.id, r.created_at from public.requests r where r.buyer_id = (select auth.uid())
    order by r.created_at desc limit 500
  ), near as (
    select u.id, u.created_at from (
      (select o.id, o.created_at from public.offers o where o.seller_id = (select auth.uid())
       order by o.created_at desc limit 500)
      union
      (select q.id, q.created_at from (select w.id from own w order by w.created_at desc limit 200) w
       cross join lateral (select o.id, o.created_at from public.offers o where o.request_id = w.id order by o.created_at desc limit 500) q
       order by q.created_at desc limit 500)
    ) u order by u.created_at desc limit 500
  ), chats as (
    select c.id, c.last_message_at from public.hochu_direct_chats_v237 c order by c.last_message_at desc nulls last limit 500
  )
  select case when (select auth.uid()) is null then null else jsonb_build_object(
    'req', (select coalesce(jsonb_agg(w.id order by w.created_at desc), '[]'::jsonb) from own w),
    'offer', (select coalesce(jsonb_agg(n.id order by n.created_at desc), '[]'::jsonb) from near n),
    'chat', (select coalesce(jsonb_agg(c.id order by c.last_message_at desc nulls last), '[]'::jsonb) from chats c)) end;
$function$;
