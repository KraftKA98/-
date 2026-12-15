set local lock_timeout='2s';
-- Replaces only the two catalog reads. Abort on concurrent edits.
do $$begin
 if md5((select prosrc from pg_proc where oid='public.gimi_catalog_v138(jsonb,integer)'::regprocedure)) <> '1759db3d896c44dfd3be011bc6cc494d'
 or md5((select prosrc from pg_proc where oid='public.gimmi_catalog_v152(text,jsonb)'::regprocedure)) <> '5cb421d091134a6adee4057860b48835'
 or md5((select prosrc from pg_proc where oid='public.gimmi_due_v149(text)'::regprocedure)) <> 'c2462ed4bdc7c9b6a5db6aef87599b10'
 then raise exception 'Catalog changed';end if;
end$$;
create or replace function public.gimmi_priority_v153(body text, created timestamptz, confirmed timestamptz, replies integer) returns integer
 language sql stable set search_path='' as $$
 select case when due<today then -100 when due>=today then 8 else 0 end+
 case when replies=0 then 12 when replies<3 then 5 else 0 end+
 case when created>now()-interval '1 day' then 6 when confirmed>now()-interval '7 days' then 3 else 0 end
 from (select public.gimmi_due_v149(body) due,(now() at time zone 'Asia/Yekaterinburg')::date today) facts
$$;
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
               'offers', o.n, 'priority',public.gimmi_priority_v153(r.description,r.created_at,r.last_confirmed_at,o.n),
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
               case when public.gimmi_due_v149(r.description)>=(now() at time zone 'Asia/Yekaterinburg')::date then 6 else 0 end),
              ('Желание скоро закроется', case when r.expires_at is not null and r.expires_at < now() + interval '2 days' then -6 else 0 end)
            ) v(t, w)
           where v.t is not null and v.w <> 0) f
       where r.id = any (v_ids)
         and r.status = 'open' and not coalesce(r.is_hidden, false) and r.expired_at is null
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
       where r.status = 'open' and not coalesce(r.is_hidden, false) and r.expired_at is null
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
  with_counts boolean := coalesce((p_filter->>'counts')::boolean,false) or coalesce(sort_by='priority',false);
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
      case when sort_by='priority' then public.gimmi_priority_v153(r.description,r.created_at,r.last_confirmed_at,0) end base_priority,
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
    select c.*,a.a,u.u,c.base_priority-case when a.n=0 then 0 when a.n<3 then 7 else 12 end priority,case when a.n=0 then 0 when a.n<5 then 1 when a.n>=5 then 2 end as comp
    from candidates c left join activity a on a.id=c.id left join auctions u on u.id=c.id
    where (not with_auctions or u.id is not null) and (not zero_only or a.n=0)
      and (band is null or c.price_band=band)
      and (competition is null or competition=case when a.n=0 then 0 when a.n<5 then 1 when a.n>=5 then 2 end)
  ), pending as materialized (
    select * from filtered f
    where p_filter->'after' is null or
      (case when sort_by='priority' then -f.priority when sort_by='cheap' then f.budget when sort_by='expensive' then -f.budget else 0 end,
       -extract(epoch from f.created_at)) >
      (case when sort_by='priority' then -(p_filter#>>'{after,priority}')::integer when sort_by='cheap' then (p_filter#>>'{after,budget}')::numeric when sort_by='expensive' then -(p_filter#>>'{after,budget}')::numeric else 0 end,
       -extract(epoch from (p_filter#>>'{after,created_at}')::timestamptz))
      or ((coalesce(sort_by,'new') not in ('cheap','expensive') or f.budget=(p_filter#>>'{after,budget}')::numeric)
       and (sort_by is distinct from 'priority' or f.priority=(p_filter#>>'{after,priority}')::integer) and f.created_at=(p_filter#>>'{after,created_at}')::timestamptz and f.id<(p_filter#>>'{after,id}')::uuid)
  ), slice as (
    select f.id,f.priority, f.a, f.u, f.created_at, f.budget from pending f
    order by priority desc nulls last, case when sort_by='cheap' then f.budget end asc nulls last,
      case when sort_by='expensive' then f.budget end desc nulls last, f.created_at desc, f.id desc
    limit 40 offset case when p_filter ? 'after' then 0 else p_offset end
  ), items as (
    select s.priority,r.id,r.buyer_id,r.title,r.description,r.category,r.city,r.budget,r.status,r.created_at,r.is_hidden,
      r.image_paths,r.revision,r.valid_for_days,r.expires_at,r.last_confirmed_at,r.expired_at,r.quantity
    from slice s join public.requests r on r.id=s.id
  )
  select jsonb_build_object(
    'total',(select count(*) from filtered),
    'remaining',greatest(0,(select count(*) from pending)-40-case when p_filter ? 'after' then 0 else p_offset end),
    'items',coalesce((select jsonb_agg(i order by priority desc nulls last, case when sort_by='cheap' then i.budget end asc nulls last,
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
-- Optional diagnostic receipts. No free text, IP, URL, identity or session in measurements.
create schema gimmi_pure;
revoke all on schema gimmi_pure from public, anon, authenticated;
create table gimmi_pure.consent(
 actor uuid not null references auth.users(id) on delete cascade,
 at_time timestamptz not null default clock_timestamp(), version text not null default '153.0.0',
 enabled boolean not null, primary key(actor,at_time)
);
create table gimmi_pure.metrics(day date not null default current_date,device text not null, metric text not null, value integer not null, n integer not null default 1, primary key(day,device,metric,value));
alter table gimmi_pure.metrics enable row level security;
alter table gimmi_pure.consent enable row level security;
revoke all on all tables in schema gimmi_pure from public,anon,authenticated;
create function gimmi_pure.account(act text, input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); ok boolean; event text; dev text; amount integer;
begin
 if actor_id is null then raise insufficient_privilege;end if;
 select enabled into ok from gimmi_pure.consent where actor=actor_id and version='153.0.0' order by at_time desc limit 1;
 if act='consent' then
   perform pg_advisory_xact_lock(hashtextextended(actor_id::text,153));
   if jsonb_typeof(input->'enabled') is distinct from 'boolean' then raise invalid_parameter_value;end if;
   select enabled into ok from gimmi_pure.consent where actor=actor_id and version='153.0.0' order by at_time desc limit 1;
   if ok is distinct from (input->>'enabled')::boolean then
    insert into gimmi_pure.consent(actor,enabled) values(actor_id,(input->>'enabled')::boolean);
   end if;
   return input->'enabled';
 elsif act='status' then
   return jsonb_build_object('enabled',coalesce(ok,false),'version','153.0.0','at',(select max(at_time) from gimmi_pure.consent where actor=actor_id));
 elsif act='sample' then
   if ok is not true then return 'false';end if;
   event:=input->>'metric';dev:=input->>'device';
   if event not in ('LCP','INP','CLS','API','Load','View','Offline','PublishError','APIError','ImageError','JSError') or dev not in ('mobile','desktop') or (input->>'value')!~'^[0-9]{1,6}$' then raise invalid_parameter_value;end if;
   amount:=least(60000,(input->>'value')::int);
   amount:=case when amount<100 then amount when amount<1000 then amount/10*10 else amount/100*100 end;
   insert into gimmi_pure.metrics as m(device,metric,value) values(dev,event,amount)
   on conflict(day,device,metric,value) do update set n=m.n+1 where m.n<100000;
   return 'true';
 elsif act='report' then
   if public.hochu_is_admin() is not true then raise insufficient_privilege;end if;
   return (with dist as (select device,metric,value,sum(n) as n from gimmi_pure.metrics where day>=current_date-6 group by device,metric,value),
   ranks as (select *,sum(n) over(partition by device,metric order by value) as pos,sum(n) over(partition by device,metric) as total from dist)
   select coalesce(jsonb_agg(x),'[]') from (select device,metric,max(total) as total,min(value) filter(where pos>=total*.75) p75,min(value) filter(where pos>=total*.95) p95 from ranks group by device,metric order by device,metric) x);
 elsif act='awards' then
   return (
   with facts(code,at_time) as (
    select 'wish',created_at from public.requests where buyer_id=actor_id and not is_hidden
    union all select 'reply',o.created_at from public.offers o join public.requests r on r.id=o.request_id where r.buyer_id=actor_id and o.seller_id<>actor_id and not r.is_hidden
    union all select 'review',created_at from public.seller_reviews where buyer_id=actor_id
    union all select 'group',joined_at from public.hochu_crowd_members_v200 where buyer_id=actor_id
    union all select 'offer',o.created_at from public.offers o join public.requests r on r.id=o.request_id where o.seller_id=actor_id and r.buyer_id<>actor_id and not r.is_hidden
    union all select case when buyer_id=actor_id then 'buy' else 'sell' end,completed_at from public.deals where actor_id in (buyer_id,seller_id) and buyer_id<>seller_id and status='completed'
    union all select 'corp',d.completed_at from public.deals d join gimi_v145_private.corp_requests c on c.request_id=d.request_id where d.seller_id=actor_id and d.status='completed' and d.buyer_id<>actor_id
   ), ranked as (select code,at_time,row_number() over(partition by code order by at_time) as seq from facts)
   select coalesce(jsonb_object_agg(code,stats),'{}') from (select code,jsonb_build_object('count',count(*),'dates',jsonb_object_agg(seq::text,at_time) filter(where seq in (1,5,10))) stats from ranked group by code) t);
 end if;
 raise invalid_parameter_value;
end$$;
create function public.gimmi_pure_v153(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select gimmi_pure.account(p_action,p_data)
$$;
revoke all on function public.gimmi_pure_v153(text,jsonb),gimmi_pure.account(text,jsonb) from public,anon;
grant usage on schema gimmi_pure to authenticated;
grant execute on function public.gimmi_pure_v153(text,jsonb),gimmi_pure.account(text,jsonb) to authenticated;

-- Allocation is a purchasing plan, independent of the binding offer/deal.
create table gimmi_pure.lots(
 request_id uuid primary key references public.requests(id) on delete cascade,
 lines jsonb not null, revision uuid not null default gen_random_uuid()
);
create table gimmi_pure.bids(
 request_id uuid references gimmi_pure.lots on delete cascade,
 seller uuid references auth.users(id) on delete cascade,
 pos int check(pos between 1 and 50), amount numeric(14,2) not null check(amount>0 and amount<=1000000000),
 chosen boolean not null default false,primary key(request_id,seller,pos)
);
create unique index chosen_lot_v153 on gimmi_pure.bids(request_id,pos) where chosen;
alter table gimmi_pure.lots enable row level security;
alter table gimmi_pure.bids enable row level security;
revoke all on gimmi_pure.lots,gimmi_pure.bids from public,anon,authenticated;
create function gimmi_pure.lot_api(rid uuid,act text,input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 a uuid:=auth.uid(); own boolean; qty integer; budget numeric; lines jsonb; line jsonb; rev uuid;
 n integer:=0; total numeric:=0; i integer; v_seller uuid; price numeric;
begin
 if a is null or public.hochu_account_active_v10() is not true then raise insufficient_privilege;end if;
 if act='create' then perform public.gimi_corp_save_v145(rid,input-'lines');end if;
 select r.buyer_id=a,r.quantity,r.budget into own,qty,budget from public.requests r
 join gimi_v145_private.corp_requests c on c.request_id=r.id
 where r.id=rid and r.status='open' and not r.is_hidden and r.expired_at is null and (r.expires_at is null or r.expires_at>now())
 for share of r;
 if not found then raise insufficient_privilege;end if;
 select l.lines,l.revision into lines,rev from gimmi_pure.lots l where l.request_id=rid for update;
 if act='create' then
  if not own or rev is not null or jsonb_typeof(input->'lines') is distinct from 'array' or jsonb_array_length(input->'lines') not between 2 and 50 or octet_length((input->'lines')::text)>50000 then raise invalid_parameter_value;end if;
  for line in select value from jsonb_array_elements(input->'lines') loop
   if jsonb_typeof(line) is distinct from 'array' or jsonb_array_length(line)<>9 then raise invalid_parameter_value; end if;
   if coalesce(length(btrim(line->>0)),0)=0 or coalesce(line->>1,'')!~'^[1-9][0-9]{0,3}$' or coalesce(line->>2,'')!~'^[0-9]{1,9}([.][0-9]{1,2})?$' or (line->>2)::numeric<=0
    or exists(select 1 from jsonb_array_elements(line) e where jsonb_typeof(e)<>'string' or length(e::text)>302) then raise invalid_parameter_value;end if;
   n:=n+(line->>1)::integer;total:=total+(line->>1)::integer*(line->>2)::numeric;
  end loop;
  if n is distinct from qty or total is distinct from budget then raise exception 'Проверьте количество и итог';end if;
  insert into gimmi_pure.lots(request_id,lines) values(rid,input->'lines');
  return 'true';
 end if;
 if lines is null and act='get' then return 'null';end if;
 if rev is null then raise invalid_parameter_value;end if;
 if not own and not exists(select 1 from public.offers o where o.request_id=rid and o.seller_id=a and (o.valid_until is null or o.valid_until>now())) then
   if act='get' then return jsonb_build_object('lines',lines,'preview',true);end if;
   raise insufficient_privilege;
 end if;
 if act in ('bid','choose') then
  if rev is distinct from (input->>'revision')::uuid then raise exception 'Позиции изменились. Откройте список снова';end if;
  i:=(input->>'pos')::int;price:=(input->>'amount')::numeric;
  if i is null or i not between 1 and jsonb_array_length(lines) or price is null or price<=0 or price>1000000000 or round(price,2)<>price then raise invalid_parameter_value;end if;
  if act='bid' and not own then
   insert into gimmi_pure.bids as b(request_id,seller,pos,amount) values(rid,a,i,price)
   on conflict(request_id,seller,pos) do update set amount=excluded.amount where not b.chosen;
   if not found then raise exception 'Цена уже выбрана';end if;
  elsif act='choose' and own then
   v_seller:=(input->>'seller')::uuid;
   update gimmi_pure.bids set chosen=false where request_id=rid and pos=i;
   update gimmi_pure.bids set chosen=true where request_id=rid and seller=v_seller and pos=i and amount=price
    and exists(select 1 from public.offers o where o.request_id=rid and o.seller_id=v_seller and (o.valid_until is null or o.valid_until>now()));
   if not found then raise exception 'Предложение изменилось или недоступно';end if;
  else raise insufficient_privilege;end if;
 elsif act is distinct from 'get' then raise invalid_parameter_value;
 end if;
 return jsonb_build_object('lines',lines,'revision',rev,'owner',own,'bids',(
   select coalesce(jsonb_agg(jsonb_build_object('pos',pos,'seller',seller,'amount',amount,'chosen',chosen,'name',p.display_name) order by amount),'[]')
   from gimmi_pure.bids b join public.profiles p on p.id=b.seller where b.request_id=rid and (own or seller=a)
   and exists(select 1 from public.offers o where o.request_id=rid and o.seller_id=b.seller and (o.valid_until is null or o.valid_until>now()))));
end$$;
create function public.gimmi_lots_v153(p_request uuid,p_action text,p_data jsonb default '{}'::jsonb)
 returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.requests where id=p_request) then raise insufficient_privilege;end if;
 return gimmi_pure.lot_api(p_request,p_action,p_data);
end$$;
revoke all on function public.gimmi_lots_v153(uuid,text,jsonb),gimmi_pure.lot_api(uuid,text,jsonb) from public,anon;
grant execute on function public.gimmi_lots_v153(uuid,text,jsonb),gimmi_pure.lot_api(uuid,text,jsonb) to authenticated;

-- Low latency for expired requests. Existing priorities changed manually are left alone.
update gimmi_ops_v151.tasks set priority=12
 where name='hochu-request-expiry-v248' and priority=20;
update gimmi_ops_v151.tasks set priority=75
 where name='stars_detect_v151' and priority=50;
create index ops_due_v153 on gimmi_ops_v151.tasks(priority,next_run_at,name)
 where enabled and last_status is distinct from 'running';
create index ops_errors_v153 on gimmi_ops_v151.log(at desc) where error is not null;
