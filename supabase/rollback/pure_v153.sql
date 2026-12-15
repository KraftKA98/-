-- Restore read APIs, preserve private records.
-- ГИММИ 152: новый каталог желаний («Лента · Карта · Созвездия»).
-- Одна функция только для чтения, без новых таблиц и без изменения данных:
--   cards — для открытых видимых желаний: число предложений и «шанс сделки» — оценка 5–95 по реальным признакам
--           желания с объяснением каждого слагаемого (это не вероятность и не гарантия, так и подписано на сайте);
--   map   — карта спроса: только агрегаты (сколько открытых желаний по категориям и городам за период), без людей.
-- Наружу не уходят ни id покупателей, ни контакты; о покупателе — один булев признак «уже завершал сделки».
-- Откат: supabase/rollback/20270108100000_gimmi_catalog_v152_rollback.sql (удаляет только эту функцию).

create or replace function public.gimmi_catalog_v152(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_ids uuid[];
  v_days integer := 7;
  v_city text;
  v_since timestamptz;
begin
  if p_action is null or p_action not in ('cards', 'map') then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  p_data := coalesce(p_data, '{}'::jsonb);

  if p_action = 'cards' then
    v_ids := array(select x::uuid from jsonb_array_elements_text(case when jsonb_typeof(p_data->'ids') = 'array' then p_data->'ids' else '[]'::jsonb end) x
                    where x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' limit 200);
    return coalesce((
      select jsonb_object_agg(r.id, jsonb_build_object(
               'offers', o.n,
               'chance', least(95, greatest(5, 50 + coalesce(f.total, 0))),
               'factors', coalesce(f.list, '[]'::jsonb)))
        from public.requests r
        cross join lateral (select count(*)::integer as n from public.offers x where x.request_id = r.id) o
        cross join lateral (select exists (select 1 from public.deals d where d.buyer_id = r.buyer_id and d.status = 'completed') as done) b
        cross join lateral (
          select sum(v.w)::integer as total,
                 jsonb_agg(jsonb_build_object('t', v.t, 'w', v.w) order by abs(v.w) desc, v.t) as list
            from (values
              (case when o.n = 0 then 'Пока нет предложений — твоё будет первым'
                    when o.n <= 2 then 'Мало конкурентов: предложений ' || o.n
                    when o.n >= 6 then 'Много предложений: ' || o.n end,
               case when o.n = 0 then 15 when o.n <= 2 then 8 when o.n >= 6 then -15 else 0 end),
              ('Есть фото', case when coalesce(cardinality(r.image_paths), 0) > 0 then 5 else 0 end),
              (case when length(btrim(coalesce(r.description, ''))) >= 60 then 'Подробное описание'
                    when length(btrim(coalesce(r.description, ''))) < 10 then 'Описание почти пустое' end,
               case when length(btrim(coalesce(r.description, ''))) >= 60 then 4
                    when length(btrim(coalesce(r.description, ''))) < 10 then -3 else 0 end),
              (case when r.created_at > now() - interval '1 day' then 'Свежее: опубликовано меньше суток назад'
                    when r.created_at > now() - interval '7 days' then 'Опубликовано на этой неделе'
                    when r.created_at < now() - interval '30 days' then 'Опубликовано больше месяца назад' end,
               case when r.created_at > now() - interval '1 day' then 8
                    when r.created_at > now() - interval '7 days' then 3
                    when r.created_at < now() - interval '30 days' then -8 else 0 end),
              ('Покупатель недавно подтвердил, что желание актуально',
               case when r.created_at <= now() - interval '7 days' and r.last_confirmed_at > now() - interval '7 days' then 5 else 0 end),
              ('Покупатель уже завершал сделки в ГИММИ', case when b.done then 10 else 0 end),
              ('Покупателю нужно срочно — решает быстро',
               case when coalesce(r.description, '') ~ '^Срок покупки: (Сегодня|На этой неделе)' then 6 else 0 end),
              ('Желание скоро закроется', case when r.expires_at is not null and r.expires_at < now() + interval '2 days' then -6 else 0 end)
            ) v(t, w)
           where v.t is not null and v.w <> 0) f
       where r.id = any (v_ids)
         and r.status = 'open' and not coalesce(r.is_hidden, false)
         and (r.expires_at is null or r.expires_at > now())), '{}'::jsonb);
  end if;

  -- map
  begin
    v_days := least(30, greatest(1, coalesce(nullif(p_data->>'days', '')::integer, 7)));
  exception when others then v_days := 7;
  end;
  v_city := nullif(btrim(coalesce(p_data->>'city', '')), '');
  v_since := now() - make_interval(days => v_days);
  return (
    with base as (
      select r.id, btrim(coalesce(r.city, '')) as city, coalesce(nullif(btrim(r.category), ''), 'Другое') as category, r.budget
        from public.requests r
       where r.status = 'open' and not coalesce(r.is_hidden, false)
         and (r.expires_at is null or r.expires_at > now())
         and r.created_at >= v_since),
    scoped as (select * from base where v_city is null or lower(city) = lower(v_city))
    select jsonb_build_object(
      'days', v_days,
      'city', v_city,
      'total', (select count(*) from scoped),
      'no_offers', (select count(*) from scoped s where not exists (select 1 from public.offers o where o.request_id = s.id)),
      'cities', coalesce((select jsonb_agg(jsonb_build_object('city', z.city, 'n', z.n) order by z.n desc, z.city)
                            from (select min(city) as city, count(*)::integer as n from base where city <> '' group by lower(city)
                                   order by count(*) desc, min(city) limit 12) z), '[]'::jsonb),
      'cats', coalesce((select jsonb_agg(jsonb_build_object('category', y.category, 'n', y.n, 'budget', y.budget, 'no_offers', y.no_offers) order by y.n desc, y.category)
                          from (select s.category, count(*)::integer as n,
                                       round((percentile_cont(0.5) within group (order by s.budget) filter (where s.budget > 0))::numeric) as budget,
                                       (count(*) filter (where not exists (select 1 from public.offers o where o.request_id = s.id)))::integer as no_offers
                                  from scoped s group by s.category order by count(*) desc, s.category limit 12) y), '[]'::jsonb)));
end $$;

comment on function public.gimmi_catalog_v152(text, jsonb) is
  'ГИММИ 152: каталог — cards (число предложений и оценка шанса с объяснением) и map (агрегаты спроса). Только чтение.';
revoke all on function public.gimmi_catalog_v152(text, jsonb) from public;
grant execute on function public.gimmi_catalog_v152(text, jsonb) to anon, authenticated;
CREATE OR REPLACE FUNCTION public.gimi_catalog_v138(p_filter jsonb DEFAULT '{}'::jsonb, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
      and (p_filter->>'since' is null or r.created_at>=(p_filter->>'since')::timestamptz)
      and (p_filter->'product' is null or public.gimi_product_match_v138(r.title,r.description,p_filter->'product'))
      and (ceiling_price is null or r.budget<=ceiling_price)
      and (not (p_filter->'smart' ? 'big') or r.budget>=100000 or p_filter->'smart' is null)
      and (not (p_filter->'smart' ? 'day') or r.created_at>statement_timestamp()-interval '24 hours' or p_filter->'smart' is null)
      and (not (p_filter->'smart' ? 'urgent') or public.gimmi_due_v149(r.description) >= (statement_timestamp() at time zone 'Asia/Yekaterinburg')::date or p_filter->'smart' is null)
      and (city_filter='' or strpos(replace(lower(pg_catalog.normalize(r.city,'NFKC')),'ё','е'),city_filter)>0)
      and (cardinality(q)=0 or public.gimmi_match_v149(concat_ws(' ',r.title,r.description,r.category,r.city),q)
        or exists(select 1 from unnest(aliases) alt where strpos(lower(concat_ws(' ',r.title,r.description,r.category,r.city)),alt)>0))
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
  ), pending as materialized (
    select * from filtered f
    where p_filter->'after' is null or
      (case when sort_by='cheap' then f.budget when sort_by='expensive' then -f.budget else 0 end,
       -extract(epoch from f.created_at)) >
      (case when sort_by='cheap' then (p_filter#>>'{after,budget}')::numeric when sort_by='expensive' then -(p_filter#>>'{after,budget}')::numeric else 0 end,
       -extract(epoch from (p_filter#>>'{after,created_at}')::timestamptz))
      or ((coalesce(sort_by,'new') not in ('cheap','expensive') or f.budget=(p_filter#>>'{after,budget}')::numeric)
       and f.created_at=(p_filter#>>'{after,created_at}')::timestamptz and f.id<(p_filter#>>'{after,id}')::uuid)
  ), slice as (
    select f.id, f.a, f.u, f.created_at, f.budget from pending f
    order by case when sort_by='cheap' then f.budget end asc nulls last,
      case when sort_by='expensive' then f.budget end desc nulls last, f.created_at desc, f.id desc
    limit 40 offset case when p_filter ? 'after' then 0 else p_offset end
  ), items as (
    select r.id,r.buyer_id,r.title,r.description,r.category,r.city,r.budget,r.status,r.created_at,r.is_hidden,
      r.image_paths,r.revision,r.valid_for_days,r.expires_at,r.last_confirmed_at,r.expired_at,r.quantity
    from slice s join public.requests r on r.id=s.id
  )
  select jsonb_build_object(
    'total',(select count(*) from filtered),
    'remaining',greatest(0,(select count(*) from pending)-40-case when p_filter ? 'after' then 0 else p_offset end),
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
$function$;
update gimmi_ops_v151.tasks set priority=20 where name='hochu-request-expiry-v248' and priority=12;
update gimmi_ops_v151.tasks set priority=50 where name='stars_detect_v151' and priority=75;
drop index if exists gimmi_ops_v151.ops_due_v153;
drop index if exists gimmi_ops_v151.ops_errors_v153;
-- retain data, revoke new API access when rolling back the client
revoke execute on function public.gimmi_lots_v153(uuid,text,jsonb),public.gimmi_pure_v153(text,jsonb),gimmi_pure.lot_api(uuid,text,jsonb),gimmi_pure.account(text,jsonb) from authenticated;
