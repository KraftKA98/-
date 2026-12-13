-- This is an invoker query. Both table privileges and the caller's requests RLS apply.
-- The additional aggregates use only the existing public, visibility-checked summaries.
create or replace function public.gimi_catalog_v138(p_filter jsonb default '{}', p_offset integer default 0)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $page$
declare
  q text[] := array(select jsonb_array_elements_text(p_filter->'terms'));
  aliases text[] := array(select jsonb_array_elements_text(p_filter->'aliases'));
  cats text[] := array(select jsonb_array_elements_text(p_filter->'categories'));
  blocked uuid[] := array(select value::uuid from jsonb_array_elements_text(p_filter->'blocked'));
  hidden uuid[] := array(select value::uuid from jsonb_array_elements_text(p_filter->'hidden'));
  city_filter text := coalesce(p_filter->>'city','');
  floor_price numeric := nullif(p_filter->>'min','')::numeric;
  ceiling_price numeric := nullif(p_filter->>'max','')::numeric;
  sort_by text := p_filter->>'sort';
  with_auctions boolean := coalesce((p_filter->>'auction')::boolean,false);
  soon boolean := coalesce((p_filter->>'soon')::boolean,false);
  with_counts boolean := coalesce((p_filter->>'counts')::boolean,false);
  for_map boolean := coalesce((p_filter->>'map')::boolean,false);
  for_seller boolean := coalesce((p_filter->>'seller')::boolean,false);
  band integer := (p_filter->>'band')::integer;
  competition integer := (p_filter->>'comp')::integer;
  zero_only boolean := coalesce(p_filter->'smart' ? 'zero',false);
  result jsonb;
begin
  if pg_column_size(p_filter)>131072 or cardinality(q)>256 or cardinality(aliases)>100 or p_offset<0 then
    raise exception 'Слишком много условий поиска' using errcode='22023';
  end if;
  with candidates as materialized (
    select r.id, r.budget, r.created_at, r.category, r.city,
      case when r.budget>=150000 then 4 when r.budget>=70000 then 3 when r.budget>=30000 then 2 when r.budget>=10000 then 1 else 0 end price_band
    from public.requests r
    where r.status='open' and not r.is_hidden and r.expired_at is null
      and (r.expires_at is null or r.expires_at>statement_timestamp())
      and (not for_seller or r.buyer_id is distinct from auth.uid())
      and r.id<>all(hidden) and r.buyer_id<>all(blocked)
      and (cardinality(cats)=0 or r.category=any(cats))
      and (floor_price is null or r.budget>=floor_price)
      and (ceiling_price is null or r.budget<=ceiling_price)
      and (not (p_filter->'smart' ? 'big') or r.budget>=100000 or p_filter->'smart' is null)
      and (not (p_filter->'smart' ? 'day') or r.created_at>statement_timestamp()-interval '24 hours' or p_filter->'smart' is null)
      and (not (p_filter->'smart' ? 'urgent') or r.description ~ '^Срок покупки: (Сегодня|На этой неделе)' or p_filter->'smart' is null)
      and (city_filter='' or strpos(replace(lower(pg_catalog.normalize(r.city,'NFKC')),'ё','е'),city_filter)>0)
      and (cardinality(q)=0 or exists (
        select 1 from lateral (
          select regexp_replace(translate(lower(pg_catalog.normalize(
            concat_ws(' ',r.title,r.description,r.category,r.city),'NFKC')),'ё’‘`‐‑–—','е''''''----'),'[[:space:]]+',' ','g') raw_text
        ) t cross join lateral (
          select regexp_replace(regexp_replace(regexp_replace(regexp_replace(t.raw_text,
             'айфон(ы|а|ов)?','iphone ','g'),'самсун[гк]','samsung','g'),'к?сяоми','xiaomi','g'),'эпп?л','apple','g') normalized
        ) n
        where not exists (select 1 from unnest(q) term where strpos(n.normalized,term)=0)
          or exists(select 1 from unnest(aliases) alias where strpos(t.raw_text,alias)>0)
      ))
  ), batches as (
    select array_agg(id) ids from (
      select id,(row_number() over()-1)/100 grp from candidates where with_counts or with_auctions
    ) z group by grp
  ), activity as materialized (
    select (a->>'request_id')::uuid id, (a->>'offer_count')::int n, a
    from batches b cross join lateral jsonb_array_elements(
      case when with_counts then public.hochu_guidance_v32('activity',jsonb_build_object('ids',b.ids)) else '[]'::jsonb end
    ) a
  ), auctions as materialized (
    select (u->>'request_id')::uuid id, u
    from batches b cross join lateral jsonb_array_elements(
      case when with_auctions then public.hochu_auction_feed_v245(b.ids) else '[]'::jsonb end
    ) u
    where u->>'status'='active' and (not soon or (u->>'ends_at')::timestamptz<=statement_timestamp()+interval '24 hours')
  ), filtered as materialized (
    select c.*,a.a,u.u,case when a.n=0 then 0 when a.n<5 then 1 when a.n>=5 then 2 end as comp
    from candidates c left join activity a on a.id=c.id left join auctions u on u.id=c.id
    where (not with_auctions or u.id is not null) and (not zero_only or a.n=0)
      and (band is null or c.price_band=band)
      and (competition is null or competition=case when a.n=0 then 0 when a.n<5 then 1 when a.n>=5 then 2 end)
  ), slice as (
    select f.id, f.a, f.u, f.created_at, f.budget from filtered f
    order by case when sort_by='cheap' then f.budget end asc nulls last,
      case when sort_by='expensive' then f.budget end desc nulls last, f.created_at desc, f.id desc
    limit 40 offset p_offset
  ), items as (
    select r.id,r.buyer_id,r.title,r.description,r.category,r.city,r.budget,r.status,r.created_at,r.is_hidden,
      r.image_paths,r.revision,r.valid_for_days,r.expires_at,r.last_confirmed_at,r.expired_at,r.quantity
    from slice s join public.requests r on r.id=s.id
  )
  select jsonb_build_object(
    'total',(select count(*) from filtered),
    'items',coalesce((select jsonb_agg(i order by case when sort_by='cheap' then i.budget end asc nulls last,
       case when sort_by='expensive' then i.budget end desc nulls last,i.created_at desc,i.id desc) from items i),'[]'),
    'activity',coalesce((select jsonb_agg(a) from slice where a is not null),'[]'),
    'auctions',coalesce((select jsonb_agg(u) from slice where u is not null),'[]'),
    'cells',case when for_map then (select jsonb_agg(g) from (
       select price_band,comp,count(*) n from filtered group by price_band,comp
    ) g) end,
    'summary',case when for_seller then (select jsonb_build_object('cities',count(distinct city),
       'budget',sum(budget),'categories',(select jsonb_object_agg(category,n) from (
        select category,count(*) n from filtered where category is not null group by category
       ) g)) from filtered) end
  ) into result;
  return result;
end;
$page$;
revoke all on function public.gimi_catalog_v138(jsonb,integer) from public;
grant execute on function public.gimi_catalog_v138(jsonb,integer) to anon,authenticated;
