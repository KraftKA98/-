-- ГИММИ 164.3.31 (аудит, п. 137): гостю не нужен идентификатор автора желания.
-- 1) Право гостя (anon) на таблицу requests — все столбцы, кроме buyer_id.
-- 2) Автора желания в каталоге отдаёт gimmi_request_owner: только вошедшему и только для открытого
--    нескрытого желания или своего. Каталог остаётся с правами вызывающего (RLS действует).
-- 3) Загрузка главной отдаёт buyer_id только вошедшему.
-- Вместо автора гость получает пустую строку, а не null: в клиенте «своё» проверяется как
--    r.buyer_id === me(), и у гостя me() = null — null дал бы ложное «моё желание».

create or replace function public.gimmi_request_owner(p_id uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select r.buyer_id from public.requests r
   where r.id = p_id and (select auth.uid()) is not null
     and ((r.status = 'open' and not r.is_hidden) or r.buyer_id = (select auth.uid()))
$$;
revoke all on function public.gimmi_request_owner(uuid) from public, anon;
-- anon вызывает её из каталога (права вызывающего) и всегда получает null.
grant execute on function public.gimmi_request_owner(uuid) to anon, authenticated;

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
      and (not for_seller or public.gimmi_request_owner(r.id) is distinct from auth.uid())
      and r.id<>all(hidden) and (cardinality(blocked)=0 or public.gimmi_request_owner(r.id)<>all(blocked))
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
      select id,(row_number() over()-1)/100 grp from candidates where with_auctions
    ) z group by grp
  ), activity as materialized (
    -- ГИММИ 158 (AUDIT-071): число предложений для всех подходящих желаний — один запрос вместо пачек по 100.
    select x.id, x.n from public.gimmi_offer_counts_v158(array(select id from candidates where with_counts)) x
  ), auctions as materialized (
    select (u->>'request_id')::uuid id, u
    from batches b cross join lateral jsonb_array_elements(
      case when with_auctions then public.hochu_auction_feed_v245(b.ids) else '[]'::jsonb end
    ) u
    where u->>'status'='active' and (not soon or (u->>'ends_at')::timestamptz<=statement_timestamp()+interval '24 hours')
  ), filtered as materialized (
    select c.*,u.u,c.base_priority-case when a.n=0 then 0 when a.n<3 then 7 else 12 end priority,case when a.n=0 then 0 when a.n<5 then 1 when a.n>=5 then 2 end as comp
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
    select f.id,f.priority, f.u, f.created_at, f.budget from pending f
    order by priority desc nulls last, case when sort_by='cheap' then f.budget end asc nulls last,
      case when sort_by='expensive' then f.budget end desc nulls last, f.created_at desc, f.id desc
    limit 40 offset case when p_filter ? 'after' then 0 else p_offset end
  ), slice_activity as materialized (
    -- Подробности (последнее предложение, своё ли желание) — только для 40 показанных карточек.
    select a from jsonb_array_elements(case when with_counts then public.hochu_guidance_v32('activity',
      jsonb_build_object('ids',(select coalesce(jsonb_agg(id),'[]'::jsonb) from slice))) else '[]'::jsonb end) a
  ), items as (
    select s.priority,r.id,coalesce(public.gimmi_request_owner(r.id)::text,'') buyer_id,r.title,r.description,r.category,r.city,r.budget,r.status,r.created_at,r.is_hidden,
      r.image_paths,r.revision,r.valid_for_days,r.expires_at,r.last_confirmed_at,r.expired_at,r.quantity
    from slice s join public.requests r on r.id=s.id
  )
  select jsonb_build_object(
    'total',(select count(*) from filtered),
    'remaining',greatest(0,(select count(*) from pending)-40-case when p_filter ? 'after' then 0 else p_offset end),
    'items',coalesce((select jsonb_agg(i order by priority desc nulls last, case when sort_by='cheap' then i.budget end asc nulls last,
       case when sort_by='expensive' then i.budget end desc nulls last,i.created_at desc,i.id desc) from items i),'[]'),
    'activity',coalesce((select jsonb_agg(a) from slice_activity),'[]'),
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

CREATE OR REPLACE FUNCTION public.gimmi_home_bootstrap_v156(p_limit integer DEFAULT 40)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_limit integer := least(greatest(coalesce(p_limit, 40), 1), 40);
  v_feed jsonb; v_ids jsonb := '[]'::jsonb; v_total bigint := 0;
  v_trust jsonb; v_crowd jsonb; v_corp jsonb; v_activity jsonb; v_roles jsonb;
begin
  -- Лента: правила RLS public.requests для SELECT.
  --   anon: guests_can_read_open_requests (status = 'open' и не истекло) + hochu_requests_visibility_v10 (not is_hidden);
  --   authenticated: requests_read (true) + account_deletion_guard_v31 (hochu_deletion_private.allowed()) + видимость.
  -- Выборка клиента добавляет is_hidden = false, expired_at is null, expires_at is null or > now().
  begin
    with visible as (
      select r.id, case when v_uid is not null then r.buyer_id::text else '' end as buyer_id, r.title, r.description, r.category, r.city, r.budget, r.status, r.created_at, r.is_hidden,
             r.image_paths, r.revision, r.valid_for_days, r.expires_at, r.last_confirmed_at, r.expired_at, r.quantity
      from public.requests r
      where r.status = 'open' and not r.is_hidden and r.expired_at is null
        and (r.expires_at is null or r.expires_at > now())
        and (v_uid is not null or r.expires_at is null or r.expires_at > statement_timestamp())
        and (v_uid is null or (select hochu_deletion_private.allowed()))
    ), page as (
      select * from visible order by created_at desc, id desc limit v_limit
    )
    select coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc, p.id desc) from page p), '[]'::jsonb),
           coalesce((select jsonb_agg(to_jsonb(p.id) order by p.created_at desc, p.id desc) from page p), '[]'::jsonb),
           (select count(*) from visible)
      into v_feed, v_ids, v_total;
  exception when others then v_feed := null; v_ids := '[]'::jsonb; v_total := null;
  end;

  begin v_trust := public.gimi_trust_stats_v142(); exception when others then v_trust := null; end;
  begin v_crowd := public.hochu_crowd_v43('feed', '{"offset":0}'::jsonb); exception when others then v_crowd := null; end;
  begin v_corp := public.gimi_corp_list_v145(null); exception when others then v_corp := null; end;
  begin
    v_activity := case when jsonb_array_length(v_ids) > 0
      then public.hochu_guidance_v32('activity', jsonb_build_object('ids', v_ids)) else '[]'::jsonb end;
  exception when others then v_activity := null; end;
  if v_uid is not null then
    begin
      v_roles := jsonb_build_object('admin', coalesce(public.hochu_is_admin(), false), 'owner', coalesce(public.hochu_is_owner_v11(), false));
    exception when others then v_roles := null; end;
  end if;

  return jsonb_build_object(
    'v', 156,
    'now', clock_timestamp(),
    'feed', case when v_feed is null then null else jsonb_build_object('rows', v_feed, 'total', v_total) end,
    'trust', v_trust,
    'crowd', v_crowd,
    'corp', v_corp,
    'activity', case when v_activity is null then null else jsonb_build_object('ids', v_ids, 'rows', v_activity) end,
    'roles', v_roles);
end
$function$;

-- 4) Правило чтения фото желаний (storage) обращалось к requests.buyer_id от имени гостя: без права
--    на столбец любой запрос гостя к storage.objects падал бы. Условие переносится в функцию с правами
--    владельца, а ограничения RLS таблицы requests повторяются в ней явно: гостю — только неистёкшее
--    желание, вошедшему — проверка удаления аккаунта (hochu_deletion_private.allowed()).
create or replace function public.gimmi_request_file_readable(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.requests r
     where r.id = case when split_part(p_name, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                       then split_part(p_name, '/', 2)::uuid end
       and r.buyer_id::text = split_part(p_name, '/', 1)
       and (r.buyer_id = (select auth.uid())
            or (r.status = 'open' and not r.is_hidden and p_name = any (r.image_paths)))
       and ((select auth.uid()) is not null or r.expires_at is null or r.expires_at > statement_timestamp())
       and ((select auth.uid()) is null or (select hochu_deletion_private.allowed())))
$$;
revoke all on function public.gimmi_request_file_readable(text) from public, anon;
grant execute on function public.gimmi_request_file_readable(text) to anon, authenticated;

drop policy if exists hochu_request_files_read_v240 on storage.objects;
create policy hochu_request_files_read_v240 on storage.objects for select to anon, authenticated
  using (bucket_id = 'hochu-request-images' and public.gimmi_request_file_readable(name));

revoke select on public.requests from anon;
grant select (id,title,description,category,city,budget,status,created_at,is_hidden,image_paths,revision,valid_for_days,expires_at,last_confirmed_at,expired_at,quantity,alt_options,alt_note) on public.requests to anon;
