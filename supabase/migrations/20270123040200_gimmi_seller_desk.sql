-- Новый аудит, п. 504: «Кабинет продавца → Настройки» — карточка магазина и девять плиток с живыми числами.
-- Одна функция вместо семи запросов: магазины человека (и как владельца, и как сотрудника), приглашения и числа.
-- Отдаёт только своё: чужие магазины, ключи целиком (хранится только отпечаток) и данные покупателей в ответ не входят.
-- Откат: supabase/rollback/20270123040200_gimmi_seller_desk_rollback.sql
create function public.gimmi_seller_desk()
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  return jsonb_build_object(
    'level', hochu_social_private.plan(v_me),
    'shops', coalesce((select jsonb_agg(x.item order by x.role desc, x.name) from (
        select s.name, z.role, jsonb_build_object(
            'id', s.id, 'name', s.name, 'city', s.city, 'url', s.url, 'active', s.active, 'network_enabled', s.network_enabled,
            'role', z.role, 'level', hochu_social_private.plan(s.owner_id),
            'products', (select count(*) from hochu_growth_private.products p where p.shop_id = s.id and p.active),
            'store', (select jsonb_build_object('slug', f.slug, 'enabled', f.enabled) from hochu_social_private.storefronts f where f.shop_id = s.id))
          || case when z.role = 3 then jsonb_build_object('token_prefix', s.token_prefix,
              'team', (select count(*) from hochu_social_private.team t where t.shop_id = s.id and t.status = 'active'),
              'invited', (select count(*) from hochu_social_private.team t where t.shop_id = s.id and t.status = 'pending')) else '{}'::jsonb end as item
          from hochu_growth_private.shops s
          -- Отключённый магазин владелец видит: иначе его негде включить обратно. Роль 0 — сотрудник, у владельца которого закончился тариф.
          cross join lateral (select case when s.owner_id = v_me then 3 else hochu_social_private.shop_role(s.id) end as role) z
         where s.owner_id = v_me or exists (select 1 from hochu_social_private.team t where t.shop_id = s.id and t.user_id = v_me and t.status = 'active')) x), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('shop_id', t.shop_id, 'name', s.name, 'role', t.role) order by s.name)
        from hochu_social_private.team t join hochu_growth_private.shops s on s.id = t.shop_id where t.user_id = v_me and t.status = 'pending'), '[]'::jsonb),
    'templates', (select count(*) from hochu_workspace_private.templates t where t.user_id = v_me),
    'auctions', (select count(distinct a.request_id) from hochu_auction_private.auctions a join public.offers o on o.request_id = a.request_id and o.seller_id = v_me
        where a.ends_at > now() and a.starts_at <= now()),
    'quotes', (select count(*) from hochu_growth_private.quotes q join public.offers o on o.id = q.offer_id
        where o.seller_id = v_me and q.status in ('offered', 'approved') and q.expires_at > now()),
    'signs', (select count(*) from gimmi_points.signs g join hochu_growth_private.shops s on s.id = g.shop_id where s.owner_id = v_me),
    'check', (select v.status from public.hochu_business_verifications_v181 v where v.seller_id = v_me));
end $function$;
revoke all on function public.gimmi_seller_desk() from public, anon;
grant execute on function public.gimmi_seller_desk() to authenticated;
