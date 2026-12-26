-- ГИММИ (новый аудит, п. 409): что видит гость по точной ссылке на группу «Вместе дешевле».
-- Только товар, категория, город, число людей (от трёх), сколько их нужно до следующей скидки, сколько дней осталось и проверен ли
-- продавец. Цен, бюджетов, имён и номеров людей в ответе нет. Закрытая или неизвестная группа — пусто. Списка групп функция не даёт.
create function public.gimmi_star_preview(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    -- название без модели берётся из желания: если в нём есть сумма, показываем категорию
    'title', case when (s.profile).model is null and s.title ~* '(\d\s*(₽|руб|тыс|т\.?\s?р|к\M)|\d{4,}|\d{1,3}\s\d{3})' then s.category else s.title end,
    'category', s.category,
    'city', case when s.scope = 'region' and s.region is not null then s.region else s.city end,
    'people', case when n.people >= 3 then n.people end,
    'goal', (select min(t.min_buyers) from gimmi_v151_stars.offers o join gimmi_v151_stars.offer_tiers t on t.offer_id = o.id
              where o.star_id = s.id and o.status = 'active' and o.valid_until > now() and t.active and t.min_buyers > n.people
                and t.unit_price < coalesce((select min(x.unit_price) from gimmi_v151_stars.offer_tiers x
                                              where x.offer_id = o.id and x.active and x.min_buyers <= n.people), 'infinity'::numeric)),
    'days', greatest(1, ceil(extract(epoch from c.ends_at - now()) / 86400))::integer,
    'verified', (select bool_or(gimmi_core.seller_status(o.seller_id) not in ('individual', 'business')) from gimmi_v151_stars.offers o
                  where o.star_id = s.id and o.status = 'active' and o.valid_until > now()))
  from gimmi_v151_stars.stars s
  join public.hochu_crowd_campaigns_v200 c on c.id = s.campaign_id
  cross join lateral (select count(*)::integer as people from public.hochu_crowd_members_v200 m where m.campaign_id = s.campaign_id) n
  where s.id = p_id and gimmi_v151_stars.status_of(s.id) in ('collecting', 'offer', 'threshold')
$$;
revoke all on function public.gimmi_star_preview(uuid) from public;
grant execute on function public.gimmi_star_preview(uuid) to anon, authenticated;
comment on function public.gimmi_star_preview(uuid) is 'Гостю: группа «Вместе дешевле» по точной ссылке — без цен, имён и бюджетов (новый аудит, п. 409)';
