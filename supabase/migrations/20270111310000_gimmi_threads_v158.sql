-- ГИММИ 158 (AUDIT-037): список переписок по предложениям — собеседник, последняя реплика и время одним запросом.
-- Только участники: продавец предложения и автор желания. Имя — то же, что уже видно в шапке переписки
-- (публичный профиль, gimmi_public_profile_v157). Текст реплики обрезан до 140 символов.
create or replace function public.gimmi_offer_threads_v158()
returns table (offer_id uuid, other_id uuid, other_name text, my_role text, last_body text, last_at timestamptz, last_mine boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select auth.uid() as id),
  mine as (
    select o.id as offer_id,
           case when o.seller_id = me.id then r.buyer_id else o.seller_id end as other_id,
           case when o.seller_id = me.id then 'seller' else 'buyer' end as my_role
    from public.offers o
    join public.requests r on r.id = o.request_id
    cross join me
    where me.id is not null and (o.seller_id = me.id or r.buyer_id = me.id)
  )
  select m.offer_id, m.other_id, nullif(pg_catalog.btrim(p.display_name), ''), m.my_role,
         pg_catalog.left(l.body, 140), l.created_at, l.sender_id = (select id from me)
  from mine m
  left join public.profiles p on p.id = m.other_id
  left join lateral (
    select x.body, x.created_at, x.sender_id from public.messages x
    where x.offer_id = m.offer_id order by x.created_at desc, x.id desc limit 1
  ) l on true
  order by l.created_at desc nulls last, m.offer_id
$$;

revoke all on function public.gimmi_offer_threads_v158() from public, anon;
grant execute on function public.gimmi_offer_threads_v158() to authenticated;
