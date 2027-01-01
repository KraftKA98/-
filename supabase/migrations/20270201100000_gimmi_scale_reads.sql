-- Аудит 164.3.136, PERF-002, PERF-003, PERF-004: запросы, которые росли вместе с каталогом.
-- Выдача не меняется: сверка прежних и новых ответов — supabase/tests/scale_reads_test.mjs.
set local lock_timeout = '2s';

-- pg_trgm входит в PostgreSQL и бесплатен; ставит его та же роль, что выполняет миграции.
create extension if not exists pg_trgm with schema extensions;

-- ---------- Слова поиска по индексу ----------
-- Тот же текст, по которому каталог ищет названия марок; concat_ws по тексту не зависит от настроек сеанса.
create or replace function gimmi_core.wish_text(t text, d text, c text, ci text) returns text
language sql immutable parallel safe set search_path = '' as $$ select lower(pg_catalog.concat_ws(' ', t, d, c, ci)) $$;
revoke all on function gimmi_core.wish_text(text, text, text, text) from public, anon, authenticated;
-- Индекс по выражению считает базовая операция от имени того, кто пишет желание: без этого права желание не создать и не изменить.
grant execute on function gimmi_core.wish_text(text, text, text, text) to authenticated, service_role;

create or replace function gimmi_core.like_text(t text) returns text
language sql immutable parallel safe set search_path = '' as $$ select replace(replace(replace(t, '\', '\\'), '%', '\%'), '_', '\_') $$;
revoke all on function gimmi_core.like_text(text) from public, anon, authenticated;

create index if not exists requests_search_trgm on public.requests using gin (
  (' ' || search_words || ' ') extensions.gin_trgm_ops,
  (replace(search_words, ' ', '')) extensions.gin_trgm_ops,
  gimmi_core.wish_text(title, description, category, city) extensions.gin_trgm_ops
) where status = 'open' and not is_hidden and expired_at is null;

-- Открытые желания, подходящие под слова. Индекс даёт запас (всё, что может подойти), решает прежняя gimmi_match_ready.
-- Отдельная функция с правами владельца: при политиках строк индекс по LIKE планировщику запрещён. Наружу уходят только номера
-- открытых желаний — они и так видны гостю; сами строки каталог читает под правами вызвавшего.
create or replace function public.gimmi_wish_search(p_terms text[], p_aliases text[]) returns setof uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_sql text; v_words text; v_any text[] := '{}'; v_term text; v_half int; v_part text[]; a text;
begin
  p_terms := coalesce(p_terms, '{}'); p_aliases := coalesce(p_aliases, '{}');
  if cardinality(p_terms) > 256 or cardinality(p_aliases) > 100 then
    raise exception 'Слишком много условий поиска' using errcode = '22023';
  end if;
  if cardinality(p_terms) > 0 then
    -- Отбор по индексу шире точного правила. Слово есть в тексте целиком либо, если в нём 5–40 букв, с одной правкой: правка попадает
    -- в одну из четырёх частей слова, три остальные целы. Слова короче трёх знаков индексу не помогают — их ищет strpos.
    for v_term in select t from unnest(p_terms) t where t <> '' order by length(t) desc limit 4 loop
      if length(v_term) < 3 then
        v_words := concat_ws(' and ', v_words, format('strpos(r.search_words, %L) > 0', v_term));
      else
        v_half := length(v_term) / 2;
        v_part := array[left(v_term, v_half / 2), substr(v_term, v_half / 2 + 1, v_half - v_half / 2),
                        substr(v_term, v_half + 1, v_half / 2), substr(v_term, v_half + v_half / 2 + 1)];
        v_words := concat_ws(' and ', v_words, format('((%1$s) like %2$L%3$s)', $q$' ' || r.search_words || ' '$q$, '%' || gimmi_core.like_text(v_term) || '%',
          case when v_term ~ '^[a-zа-я]{5,40}$' then format(' or (%s) ~ %L', $q$' ' || r.search_words || ' '$q$, ' (' || (
            select string_agg((select string_agg(case when x.k = y.k then format('[^ ]{%s,%s}', length(x.t) - 1, length(x.t) + 1) else x.t end, '' order by x.k)
                                 from unnest(v_part) with ordinality x(t, k)), '|' order by y.k)
              from generate_series(1, 4) y(k)) || ') ') else '' end));
      end if;
    end loop;
    if v_words is not null then
      v_words := format('((%s) or replace(r.search_words, '' '', '''') like %L) and ', v_words,
        '%' || gimmi_core.like_text(array_to_string(p_terms, '')) || '%');
    end if;
    v_any := v_any || format('(%s public.gimmi_match_ready(r.search_words, $1))', v_words);
  end if;
  foreach a in array p_aliases loop
    v_any := v_any || format('gimmi_core.wish_text(r.title, r.description, r.category, r.city) like %L',
      '%' || gimmi_core.like_text(a) || '%');
  end loop;
  if cardinality(v_any) = 0 then return; end if;
  v_sql := 'select r.id from public.requests r where r.status = ''open'' and not r.is_hidden and r.expired_at is null
    and (r.expires_at is null or r.expires_at > statement_timestamp()) and (' || array_to_string(v_any, ' or ') || ')';
  return query execute v_sql using p_terms;
end $$;
revoke all on function public.gimmi_wish_search(text[], text[]) from public, anon, authenticated;
grant execute on function public.gimmi_wish_search(text[], text[]) to anon, authenticated;

-- ---------- Готовые числа главной ----------
-- До двух тысяч желаний считаем точно, дальше — число, которое раз в минуту готовит задача. Задача стоит — считаем сами.
create or replace function gimmi_core.home_numbers() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_t0 timestamptz := clock_timestamp(); v jsonb;
begin
  select jsonb_build_object(
      'wishes', (select count(*) from public.requests r where r.status = 'open' and not r.is_hidden and r.expired_at is null and (r.expires_at is null or r.expires_at > now())),
      'done', (select count(*) from public.deals d where d.status = 'completed'),
      'sellers', (select count(distinct o.seller_id) from public.offers o),
      'offers', (select count(*) from public.offers o)) into v;
  insert into gimmi_core.control_cache as c (key, data, computed_at, duration_ms)
    values ('home_numbers', v, now(), (extract(epoch from clock_timestamp() - v_t0) * 1000)::int)
    on conflict (key) do update set data = excluded.data, computed_at = excluded.computed_at, duration_ms = excluded.duration_ms;
  return v;
end $$;
revoke all on function gimmi_core.home_numbers() from public, anon, authenticated;
insert into gimmi_ops_v151.tasks (name, fn, every, priority, description)
  values ('gimmi-home-numbers', 'gimmi_core.home_numbers()', interval '1 minute', 60, 'Число открытых желаний, сделок и продавцов для главной')
  on conflict (name) do update set fn = excluded.fn, every = excluded.every, enabled = true;

-- p_hidden и p_blocked — что человек сам убрал из ленты.
create or replace function public.gimmi_wish_total(p_hidden uuid[] default '{}', p_blocked uuid[] default '{}') returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare v bigint; v_ready bigint; v_uid uuid := auth.uid();
begin
  if v_uid is not null and not (hochu_deletion_private.allowed() and gimmi_access.allowed()) then return 0; end if;
  -- Автор желания гостю неизвестен, поэтому чёрный список у гостя, как и прежде, оставляет ленту пустой.
  if v_uid is null and cardinality(p_blocked) > 0 then return 0; end if;
  select count(*) into v from (select 1 from public.requests r where r.status = 'open' and not r.is_hidden and r.expired_at is null
    and (r.expires_at is null or r.expires_at > statement_timestamp()) and r.id <> all (p_hidden) and r.buyer_id <> all (p_blocked) order by r.created_at desc limit 2001) x;
  if v <= 2000 then return v; end if;
  select (c.data ->> 'wishes')::bigint into v_ready from gimmi_core.control_cache c where c.key = 'home_numbers' and c.computed_at > now() - interval '10 minutes';
  if v_ready is null then
    return (select count(*) from public.requests r where r.status = 'open' and not r.is_hidden and r.expired_at is null
      and (r.expires_at is null or r.expires_at > statement_timestamp()) and r.id <> all (p_hidden) and r.buyer_id <> all (p_blocked));
  end if;
  return greatest(v, v_ready - (select count(*) from public.requests r where r.status = 'open' and not r.is_hidden and r.expired_at is null
    and (r.expires_at is null or r.expires_at > statement_timestamp()) and (r.id = any (p_hidden) or r.buyer_id = any (p_blocked))));
end $$;
revoke all on function public.gimmi_wish_total(uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.gimmi_wish_total(uuid[], uuid[]) to anon, authenticated;

create or replace function public.gimi_trust_stats_v142() returns jsonb
language sql stable security definer set search_path = '' as $$
  -- Готовое число — только когда предложений много: на малой базе счёт мгновенный и всегда точный.
  select coalesce(
    (select jsonb_build_object('done', c.data -> 'done', 'sellers', c.data -> 'sellers') from gimmi_core.control_cache c
      where c.key = 'home_numbers' and c.computed_at > now() - interval '10 minutes' and (c.data ->> 'offers')::bigint > 5000),
    (select jsonb_build_object('done', (select count(*) from public.deals d where d.status = 'completed'),
                               'sellers', (select count(distinct o.seller_id) from public.offers o))))
$$;

create or replace function public.gimmi_home_bootstrap_v156(p_limit integer default 40) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_limit integer := least(greatest(coalesce(p_limit, 40), 1), 40);
  v_feed jsonb; v_ids jsonb := '[]'::jsonb; v_total bigint := 0;
  v_trust jsonb; v_crowd jsonb; v_corp jsonb; v_activity jsonb; v_roles jsonb;
begin
  -- Лента: правила RLS public.requests для SELECT.
  --   anon: guests_can_read_open_requests (status = 'open' и не истекло) + hochu_requests_visibility_v10 (not is_hidden);
  --   authenticated: requests_read (true) + account_deletion_guard_v31 (hochu_deletion_private.allowed()) + видимость.
  -- Страница — сорок последних по индексу, общее число — отдельно (PERF-002): раньше один перебор держал в памяти весь каталог.
  begin
    if v_uid is null or hochu_deletion_private.allowed() then
      select coalesce(jsonb_agg(to_jsonb(p) order by p.created_at desc, p.id desc), '[]'::jsonb),
             coalesce(jsonb_agg(to_jsonb(p.id) order by p.created_at desc, p.id desc), '[]'::jsonb)
        into v_feed, v_ids
        from (select r.id, case when v_uid is not null then r.buyer_id::text else '' end as buyer_id, r.title, r.description, r.category, r.city, r.budget, r.status, r.created_at, r.is_hidden,
                     r.image_paths, r.revision, r.valid_for_days, r.expires_at, r.last_confirmed_at, r.expired_at, r.quantity, r.attributes
                from public.requests r
               where r.status = 'open' and not r.is_hidden and r.expired_at is null
                 and (r.expires_at is null or r.expires_at > statement_timestamp())
               order by r.created_at desc, r.id desc limit v_limit) p;
      v_total := public.gimmi_wish_total();
    else
      v_feed := '[]'::jsonb;
    end if;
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
    'maintenance',public.gimmi_maintenance_status(),
    'v', 156,
    'now', clock_timestamp(),
    'feed', case when v_feed is null then null else jsonb_build_object('rows', v_feed, 'total', v_total) end,
    'trust', v_trust,
    'crowd', v_crowd,
    'corp', v_corp,
    'activity', case when v_activity is null then null else jsonb_build_object('ids', v_ids, 'rows', v_activity) end,
    'roles', v_roles);
end $$;

-- ---------- Число предложений: те же правила, но без вызова функции на каждое предложение ----------
create or replace function public.gimmi_offer_counts_v158(p_ids uuid[]) returns table (id uuid, n integer)
language plpgsql stable security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_blocked uuid[] := '{}';
begin
  if v_actor is not null and not public.hochu_account_active_v10() then raise exception 'Аккаунт недоступен' using errcode = '42501'; end if;
  if cardinality(p_ids) > 20000 then raise exception 'Слишком много желаний за запрос' using errcode = '22023'; end if;
  if v_actor is not null then
    if exists (select 1 from hochu_deletion_private.markers m where m.user_id = v_actor) then return; end if;
    v_blocked := array(select b.other_id from hochu_workspace_private.blocks b where b.owner_id = v_actor
                       union select b.owner_id from hochu_workspace_private.blocks b where b.other_id = v_actor);
  end if;
  return query
  -- not in по коротким спискам — одна готовая таблица на весь запрос; соединения здесь планировщик на малой базе ставил вложенными (секунды).
  select r.id, count(o.id)::integer
    from public.requests r
    left join public.offers o on o.request_id = r.id
     and o.id not in (select a.offer_id from gimmi_market.price_asks a where a.answer is false and a.offer_id is not null)
     and o.seller_id not in (select s.user_id from public.hochu_suspensions s)
     -- Новый аудит, п. 564: предложения, не прошедшие проверку, в счётчик не идут — покупатель их не видит.
     and (not exists (select 1 from gimmi_v151_safety.queue q where q.offer_id = o.id and q.status <> 'approved')
          or exists (select 1 from public.deals od where od.offer_id = o.id and od.status <> 'cancelled'))
   where r.id = any (p_ids) and not r.is_hidden
     and (r.buyer_id = v_actor or (r.status = 'open' and (r.expires_at is null or r.expires_at > now())))
     and r.buyer_id <> all (v_blocked)
     and r.buyer_id not in (select m.user_id from hochu_deletion_private.markers m)
     and r.buyer_id not in (select s.user_id from public.hochu_suspensions s)
   group by r.id;
end $$;

-- ---------- Подбор по подпискам: нет включённых подписок — нечего и искать (PERF-004) ----------
create or replace function public.hochu_matching_requests_v9() returns setof public.requests
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.seller_subscriptions s where s.seller_id = (select auth.uid()) and s.enabled) then return; end if;
  return query
  with mine as materialized (
    select k.category, s.city = '' as anywhere, lower(btrim(s.city)) as city, s.min_budget, s.max_budget
      from public.seller_subscriptions s
      cross join lateral (select s.category union select t.child from public.gimmi_category_tree_v158 t where t.parent = s.category) k(category)
     where s.seller_id = (select auth.uid()) and s.enabled
  )
  select r.* from public.requests r
  where r.status = 'open'
    and r.buyer_id <> (select auth.uid())
    and exists (
      select 1 from mine m
      where m.category = r.category
        and (m.anywhere or m.city = lower(btrim(r.city)))
        and (m.min_budget is null or r.budget >= m.min_budget)
        and (m.max_budget is null or r.budget <= m.max_budget)
    )
  order by r.created_at desc, r.id desc
  limit 100;
end $$;

-- ---------- Каталог (PERF-003) ----------
CREATE OR REPLACE FUNCTION public.gimi_catalog_v138(p_filter jsonb DEFAULT '{}'::jsonb, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
 SET plan_cache_mode TO 'force_custom_plan'
 SET jit TO 'off'
AS $function$
declare
  q text[] := string_to_array(public.gimmi_words_v149(left(array_to_string(array(select jsonb_array_elements_text(p_filter->'terms')),' '),20000)),' ');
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
  product_filter jsonb := p_filter->'product';
  -- PERF-003: «По шансу» оценивает две тысячи самых новых из подходящих; остальные идут следом по дате (fresh_only = -1000).
  fresh constant integer := 2000;
  stale constant integer := -1000;
  by_chance boolean := coalesce(sort_by='priority',false);
  all_counts boolean := coalesce((p_filter->>'counts')::boolean,false) or for_map or zero_only or competition is not null;
  after_at timestamptz := (p_filter#>>'{after,created_at}')::timestamptz;
  after_id uuid := (p_filter#>>'{after,id}')::uuid;
  found uuid[]; whole bigint; left_n bigint; page jsonb;
  result jsonb;
begin
  if pg_column_size(p_filter)>131072 or cardinality(q)>256 or cardinality(aliases)>100 or p_offset<0 then
    raise exception 'Слишком много условий поиска' using errcode='22023';
  end if;
  -- Пустой набор характеристик от старой вкладки не требует разбора каждого описания.
  if jsonb_typeof(product_filter) = 'object' and pg_column_size(product_filter) <= 16384
     and coalesce(product_filter->'brands', '[]'::jsonb) = '[]'::jsonb
     and coalesce(product_filter->>'model', '') = ''
     and coalesce(product_filter->'details', '{}'::jsonb) = '{}'::jsonb then
    product_filter := null;
  end if;
  -- Каталог без условий, новые сверху: страница по индексу, без перебора всех желаний. Скрытые и чёрный список учитываются.
  if cardinality(q)=0 and cardinality(aliases)=0 and cardinality(cats)=0 and city_filter='' and floor_price is null and ceiling_price is null
     and coalesce(sort_by,'new') not in ('priority','cheap','expensive') and not with_auctions and not with_counts and not all_counts and not for_map and not for_seller
     and band is null and product_filter is null and p_filter->>'since' is null and coalesce(p_filter->>'buyer_kind','') not in ('corp','private')
     and not coalesce(p_filter->'smart' ?| array['big','day','urgent'],false) then
    whole := public.gimmi_wish_total(hidden,blocked);
    select coalesce(jsonb_agg(i order by i.created_at desc,i.id desc),'[]') into page from (
      select null::integer priority,r.id,coalesce(public.gimmi_request_owner(r.id)::text,'') buyer_id,r.title,r.description,r.category,r.city,r.budget,r.status,r.created_at,r.is_hidden,
        r.image_paths,r.revision,r.valid_for_days,r.expires_at,r.last_confirmed_at,r.expired_at,r.quantity,r.attributes
      from public.requests r
      where r.status='open' and not r.is_hidden and r.expired_at is null and (r.expires_at is null or r.expires_at>statement_timestamp())
        and r.id<>all(hidden) and (cardinality(blocked)=0 or public.gimmi_request_owner(r.id)<>all(blocked))
        and (after_at is null or r.created_at<=after_at) and (after_at is null or r.created_at<after_at or r.id<after_id)
      order by r.created_at desc,r.id desc
      limit 40 offset case when p_filter ? 'after' then 0 else p_offset end) i;
    if p_filter ? 'after' then
      select count(*) into left_n from (select 1 from public.requests r
        where r.status='open' and not r.is_hidden and r.expired_at is null and (r.expires_at is null or r.expires_at>statement_timestamp())
          and r.id<>all(hidden) and (cardinality(blocked)=0 or public.gimmi_request_owner(r.id)<>all(blocked))
          and r.created_at<=after_at and (r.created_at<after_at or r.id<after_id)
        order by r.created_at desc limit 2001) x;
      if left_n>2000 then left_n := greatest(left_n,whole-p_offset); end if;
      left_n := left_n-40;
    else
      left_n := whole-40-p_offset;
    end if;
    return jsonb_build_object('total',whole,'remaining',greatest(0,left_n),'items',page,'activity','[]'::jsonb,'auctions','[]'::jsonb,'cells',null,'summary',null);
  end if;

  -- Слова ищет индекс; остальные условия проверяются только у найденных желаний.
  if cardinality(q)>0 or cardinality(aliases)>0 then
    found := array(select s from public.gimmi_wish_search(q,aliases) s);
  end if;

  with picked as (
    select r.id, r.budget, r.created_at, r.category, r.city,
      r.last_confirmed_at, case when by_chance then row_number() over (order by r.created_at desc, r.id desc) end place,
      case when r.budget>=150000 then 4 when r.budget>=70000 then 3 when r.budget>=30000 then 2 when r.budget>=10000 then 1 else 0 end price_band
    from public.requests r
    where r.status='open' and not r.is_hidden and r.expired_at is null
      and (r.expires_at is null or r.expires_at>statement_timestamp())
      and (not for_seller or (select auth.uid()) is null or public.gimmi_request_owner(r.id) is distinct from auth.uid())
      and r.id<>all(hidden) and (cardinality(blocked)=0 or public.gimmi_request_owner(r.id)<>all(blocked))
      and (case p_filter->>'buyer_kind' when 'corp' then public.gimmi_corp_catalog_mark(r.id) when 'private' then not public.gimmi_corp_catalog_mark(r.id) else true end)
      and (cardinality(cats)=0 or r.category=any(cats))
      and (floor_price is null or r.budget>=floor_price)
      and (p_filter->>'since' is null or r.created_at>=(p_filter->>'since')::timestamptz)
      and (product_filter is null or public.gimi_product_match_v138(r.title,r.description,product_filter))
      and (ceiling_price is null or r.budget<=ceiling_price)
      and (not (p_filter->'smart' ? 'big') or r.budget>=100000 or p_filter->'smart' is null)
      and (not (p_filter->'smart' ? 'day') or r.created_at>statement_timestamp()-interval '24 hours' or p_filter->'smart' is null)
      and (not (p_filter->'smart' ? 'urgent') or public.gimmi_due_v149(r.description) >= (statement_timestamp() at time zone 'Asia/Yekaterinburg')::date or p_filter->'smart' is null)
      and (city_filter='' or strpos(replace(lower(pg_catalog.normalize(r.city,'NFKC')),'ё','е'),city_filter)>0)
      -- Новый аудит, п. 417: запрос из одних знаков («%», «_») приходит без слов, только в aliases, и ищется буквально (gimmi_wish_search).
      and (found is null or r.id=any(found))
  ), candidates as materialized (
    select p.*, case when p.place<=fresh then (select public.gimmi_priority_v153(r.description,p.created_at,p.last_confirmed_at,0) from public.requests r where r.id=p.id) end base_priority
    from picked p
  ), batches as (
    select array_agg(id) ids from (
      select id,(row_number() over()-1)/100 grp from candidates where with_auctions
    ) z group by grp
  ), activity as materialized (
    -- ГИММИ 158 (AUDIT-071): число предложений для всех подходящих желаний — один запрос вместо пачек по 100.
    select x.id, x.n from public.gimmi_offer_counts_v158(array(select id from candidates where with_counts order by created_at desc, id desc limit case when all_counts then 20000 else fresh end)) x
  ), auctions as materialized (
    select (u->>'request_id')::uuid id, u
    from batches b cross join lateral jsonb_array_elements(
      case when with_auctions then public.hochu_auction_feed_v245(b.ids) else '[]'::jsonb end
    ) u
    where u->>'status'='active' and (not soon or (u->>'ends_at')::timestamptz<=statement_timestamp()+interval '24 hours')
  ), filtered as materialized (
    select c.*,u.u,case when by_chance then coalesce(c.base_priority-case when a.n=0 then 0 when a.n<3 then 7 else 12 end,stale) end priority,case when a.n=0 then 0 when a.n<5 then 1 when a.n>=5 then 2 end as comp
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
      r.image_paths,r.revision,r.valid_for_days,r.expires_at,r.last_confirmed_at,r.expired_at,r.quantity,r.attributes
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
       'budget',sum(budget),'usual',percentile_disc(0.5) within group (order by budget),'categories',(select jsonb_object_agg(category,n) from (
        select category,count(*) n from filtered where category is not null group by category
       ) g)) from filtered) end
  ) into result;
  return result;
end;
$function$;
