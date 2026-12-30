-- 951 / 957 / 982: выдаём только явно разрешённые открытые желания; порог конкретной
-- страницы проверяет только серверная задача. Ни id авторов, ни число авторов наружу не выходят.
create function public.gimmi_seo_allowed(p_ids uuid[]) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when p_ids is null or cardinality(p_ids) not between 1 and 5000 then '{}'::uuid[] else
    coalesce((select array_agg(r.id order by r.id)
      from public.requests r
      join gimmi_v157_private.publicity p on p.user_id=r.buyer_id and p.seo is true
      where r.id = any(p_ids) and r.status='open' and not r.is_hidden and r.expired_at is null
        and (r.expires_at is null or r.expires_at > statement_timestamp())
        and exists (select 1 from gimmi_v157_private.consents c where c.user_id=r.buyer_id
          and c.doc='publicity' and c.revoked_at is null and c.details->>'seo_opt_in'='true')), '{}'::uuid[]) end
$$;
revoke all on function public.gimmi_seo_allowed(uuid[]) from public, anon, authenticated;
grant execute on function public.gimmi_seo_allowed(uuid[]) to anon, authenticated;

-- Только id уже отобранных сборкой карточек: поиск по первичному ключу вместо
-- чистки всех названий города. На странице должны остаться все переданные желания.
create function public.gimmi_seo_page_ready(p_ids uuid[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_ids is null or cardinality(p_ids) not between 3 and 5000 then false else
    coalesce((with allowed as materialized (select unnest(public.gimmi_seo_allowed(p_ids)) as id)
      select count(distinct r.buyer_id) >= 3
        and count(*) = (select count(distinct id) from unnest(p_ids) as u(id))
      from allowed a join public.requests r on r.id=a.id), false) end
$$;
revoke all on function public.gimmi_seo_page_ready(uuid[]) from public, anon, authenticated;
grant execute on function public.gimmi_seo_page_ready(uuid[]) to service_role;
-- Старое имя сохраняем для отката; публичный произвольный подсчёт больше не нужен.
-- Оптимизируем и его: очищаем только разные написания, не каждую строку.
create or replace function public.gimmi_seo_city_ready(p_city text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_city is null or char_length(p_city) not between 2 and 60 then false else
    exists (
      with open_authors as materialized (
        select distinct r.city,r.buyer_id from public.requests r
        where r.status='open' and not r.is_hidden and r.expired_at is null
          and (r.expires_at is null or r.expires_at > statement_timestamp())
      ), city_spellings as materialized (
        select distinct city from open_authors
      ), matched as materialized (
        select city from city_spellings where gimmi_pure.city_key(city) = gimmi_pure.city_key(p_city)
      )
      select 1 from open_authors r join matched m on m.city=r.city
      join gimmi_v157_private.publicity p on p.user_id=r.buyer_id and p.seo is true
      where exists (select 1 from gimmi_v157_private.consents c where c.user_id=r.buyer_id
          and c.doc='publicity' and c.revoked_at is null and c.details->>'seo_opt_in'='true')
      having count(distinct r.buyer_id) >= 3) end
$$;
revoke all on function public.gimmi_seo_city_ready(text) from public, anon, authenticated;
grant execute on function public.gimmi_seo_city_ready(text) to service_role;
