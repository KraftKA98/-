-- Новый аудит, п. 417: поиск каталога прощает опечатки и понимает знаки «%» и «_».
--
-- 1) public.gimmi_search_fix(p_words) — сайт зовёт её, только когда точных совпадений ноль. Для каждого слова запроса
--    отвечает: встречается ли оно в названиях и категориях открытых желаний (known) и, если нет, какое слово оттуда
--    самое похожее (near). Похожее — это слово на ту же букву, до которого не больше одной правки при 5–6 буквах,
--    двух при 7–10 и трёх при более длинных (правка — заменить, вставить или убрать букву). Расстояние считает своя
--    функция gimmi_edit_distance: расширений pg_trgm и fuzzystrmatch в рабочей базе нет, и ставить их здесь не нужно.
--    Слова с цифрами (модели) и короче пяти букв не исправляются.
--    Функция читает только открытые видимые желания — те же, что каталог отдаёт гостю, — и возвращает одни слова.
-- 2) public.gimi_catalog_v138 — запрос из одних знаков («%», «_») ищется буквально (сайт присылает его в aliases).
--    Остальное тело функции — без изменений, взято с актуального стенда. Уже выложенный сайт таких запросов не
--    присылает (aliases у него пуст, когда слов нет), поэтому для него ответ прежний.

-- Расстояние между словами в правках, не дальше p_max (дальше считать незачем — вернётся p_max + 1).
create or replace function public.gimmi_edit_distance(a text, b text, p_max integer default 3)
returns integer
language plpgsql
immutable strict
set search_path = ''
as $function$
declare
  la integer := char_length(a); lb integer := char_length(b);
  prev integer[]; cur integer[]; i integer; j integer; cost integer; best integer;
begin
  if abs(la - lb) > p_max then return p_max + 1; end if;
  if la = 0 or lb = 0 then return greatest(la, lb); end if;
  prev := array(select generate_series(0, lb));
  for i in 1..la loop
    cur := array[i]; best := i;
    for j in 1..lb loop
      cost := least(prev[j + 1] + 1, cur[j] + 1, prev[j] + (substr(a, i, 1) <> substr(b, j, 1))::integer);
      cur := cur || cost;
      if cost < best then best := cost; end if;
    end loop;
    if best > p_max then return p_max + 1; end if;
    prev := cur;
  end loop;
  return prev[lb + 1];
end $function$;

revoke all on function public.gimmi_edit_distance(text, text, integer) from public, anon, authenticated;
comment on function public.gimmi_edit_distance(text, text, integer) is
  'Новый аудит, п. 417: число правок между двумя словами (не дальше p_max). Служебная, вызывается из gimmi_search_fix.';

create or replace function public.gimmi_search_fix(p_words text[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  with ask as (
    select w, min(ord) ord, case when char_length(w) <= 6 then 1 when char_length(w) <= 10 then 2 else 3 end lim
    from (select replace(lower(pg_catalog.normalize(x, 'NFKC')), 'ё', 'е') w, ord
          from unnest(p_words[1:12]) with ordinality t(x, ord)) a
    where w ~ '^[a-zа-я0-9]{1,40}$'
    group by w
  ), dict as materialized (
    select d.word, count(*) uses
    from public.requests r
    cross join lateral regexp_split_to_table(replace(lower(r.title || ' ' || r.category), 'ё', 'е'), '[^a-zа-я0-9]+') d(word)
    where r.status = 'open' and not r.is_hidden and r.expired_at is null
      and (r.expires_at is null or r.expires_at > statement_timestamp())
      and exists (select 1 from ask)
      and char_length(d.word) between 1 and 40
    group by d.word
  )
  select coalesce(jsonb_agg(jsonb_build_object('word', a.w, 'known', k.known, 'near', n.word) order by a.ord), '[]'::jsonb)
  from ask a
  cross join lateral (select exists (select 1 from dict d where strpos(d.word, a.w) > 0) known) k
  left join lateral (
    select c.word
    from (
      select d.word, d.uses, public.gimmi_edit_distance(a.w, d.word, a.lim) dist
      from dict d
      where d.word ~ '^[a-zа-я]+$' and left(d.word, 1) = left(a.w, 1) and abs(char_length(d.word) - char_length(a.w)) <= a.lim
    ) c
    where c.dist <= a.lim
    -- при равном числе правок — слово короче: поиск ищет и по части слова, короткое находит больше
    order by c.dist, char_length(c.word), c.uses desc, c.word
    limit 1
  ) n on not k.known and a.w ~ '^[a-zа-я]{5,40}$'
$function$;

revoke all on function public.gimmi_search_fix(text[]) from public, anon, authenticated;
grant execute on function public.gimmi_search_fix(text[]) to anon, authenticated;
comment on function public.gimmi_search_fix(text[]) is
  'Новый аудит, п. 417: для слов запроса без точных совпадений — есть ли слово в названиях и категориях открытых желаний и самое похожее слово оттуда. Доступна гостю, отдаёт только слова.';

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
      -- Новый аудит, п. 417: запрос из одних знаков («%», «_») приходит без слов, только в aliases, и ищется буквально.
      -- Раньше пустой список слов означал «подходит всё», и счёт расходился со списком на экране.
      and ((cardinality(q)=0 and cardinality(aliases)=0)
        or (cardinality(q)>0 and public.gimmi_match_v149(concat_ws(' ',r.title,r.description,r.category,r.city),q))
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
       'budget',sum(budget),'categories',(select jsonb_object_agg(category,n) from (
        select category,count(*) n from filtered where category is not null group by category
       ) g)) from filtered) end
  ) into result;
  return result;
end;
$function$;
