-- ГИММИ 164.3.71 (аудит, п. 091): марка, модель и срок покупки — поле желания attributes, а не разбор текста в каждом месте.
-- Поле вычисляет база (generated stored) одной функцией gimmi_wish_attributes из строк, которые форма пишет в описание:
-- его нельзя рассинхронизировать с описанием, старые желания заполняются сами, старые версии сайта, навык Алисы и правка
-- желания продолжают работать без изменений. Ключи: brand, model, timing (Сегодня | На этой неделе | Не спешу), timing_date.
-- На поле переведены сохранённые поиски (matches), созвездия (feat), фильтр каталога (gimi_product_match_v138), подбор похожих
-- (gimi_v117_private.match) и срок покупки (gimmi_due_v149); каталог, главная и снимок аккаунта отдают поле сайту. Проверено на копии: тела функций рабочей базы совпадают с теми, что меняются здесь.
-- Откат: supabase/rollback/20270111640000_gimmi_wish_attributes_v164_rollback.sql
create or replace function public.gimmi_wish_attributes(p_description text)
returns jsonb
language sql
immutable
parallel safe
set search_path = ''
as $function$
  select jsonb_strip_nulls(jsonb_build_object(
    'brand', nullif(btrim(substring(p_description from '(?n)^[ \t]*Бренд / марка[ \t]*:[ \t]*([^\r\n]+)')), ''),
    'model', nullif(btrim(substring(p_description from '(?n)^[ \t]*Модель[ \t]*:[ \t]*([^\r\n]+)')), ''),
    'timing', t.m[1],
    'timing_date', t.m[2]))
  from (select regexp_match(coalesce(p_description, ''), '^Срок покупки: (Сегодня|На этой неделе|Не спешу)(?:\r?\nДата выбора срока: (\d{4}-\d\d-\d\d))?(?:\r?\n|$)') as m) t
$function$;

comment on function public.gimmi_wish_attributes(text) is 'ГИММИ 164.3.71: марка, модель и срок покупки из строк описания желания — для столбца requests.attributes';
-- Право вошедшему: столбец вычисляется при вставке желания от его имени. Право гостю: ею пользуется гостевой каталог
-- (gimmi_due_v149, gimi_product_match_v138 работают с правами вызывающего). Функция только разбирает переданный текст, из базы не читает.
revoke all on function public.gimmi_wish_attributes(text) from public, anon;
grant execute on function public.gimmi_wish_attributes(text) to anon, authenticated, service_role;

alter table public.requests add column if not exists attributes jsonb generated always as (public.gimmi_wish_attributes(description)) stored;
comment on column public.requests.attributes is 'Марка, модель, срок покупки (brand, model, timing, timing_date) — вычисляются из описания, п. 091';
-- Гость читает желания по столбцам: описание, из которого вычислено поле, ему уже доступно.
grant select (attributes) on public.requests to anon;

CREATE OR REPLACE FUNCTION hochu_search_private.matches(s public.saved_searches, r public.requests)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare actual_brand text; actual_model text; full_text text; k text;
begin
 if r.status<>'open' or r.is_hidden or r.buyer_id=s.user_id then return false;end if;
 if s.category<>'' and not(r.category=any(s.categories)) then return false;end if;
 if s.city<>'' and strpos(hochu_search_private.words(r.city),hochu_search_private.words(s.city))=0 then return false;end if;
 if (s.min_budget is not null and r.budget<s.min_budget) or (s.max_budget is not null and r.budget>s.max_budget) then return false;end if;
 full_text:=hochu_search_private.words(r.title||' '||r.description||' '||r.city||' '||r.category);
 if s.query<>'' and strpos(full_text,hochu_search_private.words(s.query))=0 then
  actual_brand:=r.attributes->>'brand';
  if actual_brand is not null then
   if not(hochu_search_private.words(actual_brand)=any(s.query_keys)) then return false;end if;
  elsif not exists(select 1 from unnest(s.query_keys) a where strpos(' '||full_text||' ',' '||a||' ')>0) then return false;end if;
 end if;
 if s.brand<>'' then
  actual_brand:=r.attributes->>'brand';
  if actual_brand is not null then
   if not(hochu_search_private.words(actual_brand)=any(s.brand_keys)) then return false;end if;
  elsif not exists(select 1 from unnest(s.brand_keys) a where strpos(' '||full_text||' ',' '||a||' ')>0) then return false;end if;
 end if;
 if s.model<>'' then
  actual_model:=r.attributes->>'model';
  if actual_model is not null then
   k:=hochu_search_private.model_key(actual_model);
   if not(k=any(s.model_keys)) and not exists(select 1 from unnest(s.brand_keys) b cross join unnest(s.model_keys) m where k=hochu_search_private.model_key(b)||m) then return false;end if;
  elsif not exists(select 1 from unnest(s.model_keys) m where strpos(hochu_search_private.model_key(r.title||' '||r.description),m)>0) then return false;end if;
 end if;
 return true;
end;$function$;

CREATE OR REPLACE FUNCTION gimmi_v151_stars.feat(r public.requests)
 RETURNS gimmi_v151_stars.feat
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select row(r.id, r.buyer_id, r.title, r.category, r.city, greatest(coalesce(r.quantity, 1), 1), r.created_at,
    gimi_v117_private.norm(r.category),
    x.brand, gimmi_v151_stars.key(x.brand), x.model, gimmi_v151_stars.model_key(x.brand, x.model),
    replace(replace(gimmi_v151_stars.key(gimi_v117_private.attr(r.description, 'Встроенная память')), 'гб', 'gb'), 'тб', 'tb'),
    gimmi_v151_stars.key(gimi_v117_private.attr(r.description, 'Размер')),
    gimmi_v151_stars.cond(r.title, r.description),
    coalesce(gimi_v117_private.norm(gimi_v117_private.attr(r.description, 'Получение')) in ('доставка', 'любой вариант'), false),
    gimi_v117_private.norm(r.city),
    (select cr.region from gimmi_v151_stars.city_regions cr where cr.city_key = gimi_v117_private.norm(r.city)),
    round(case when coalesce(r.description, '') ~ '(^|\n)Бюджет указан за штуку' then r.budget
               else r.budget / greatest(coalesce(r.quantity, 1), 1) end, 2),
    gimmi_v151_stars.deadline(r.description),
    gimmi_v151_stars.tokens(r.title), gimmi_v151_stars.grams(r.title),
    (select l.source_request_id from gimi_same_private.links l where l.request_id = r.id)
  )::gimmi_v151_stars.feat
  -- Строка желания может быть собрана в памяти, до записи (вступление в созвездие), — тогда поле ещё не вычислено.
  from (select a->>'brand' as brand, a->>'model' as model
          from (select coalesce(r.attributes, public.gimmi_wish_attributes(r.description)) as a) y) x
$function$;

CREATE OR REPLACE FUNCTION public.gimmi_due_v149(description text)
 RETURNS date
 LANGUAGE plpgsql
 IMMUTABLE STRICT
 SET search_path TO ''
AS $function$
declare a jsonb:=public.gimmi_wish_attributes(description); d date;
begin
 -- «Не спешу» и срок без даты выбора — без крайнего дня.
 if a->>'timing_date' is null or a->>'timing'='Не спешу' then return null; end if;
 d:=(a->>'timing_date')::date;
 return d+case when a->>'timing'='Сегодня' then 0 else 7-extract(isodow from d)::int end;
exception when invalid_datetime_format or datetime_field_overflow then return null;
end $function$;

CREATE OR REPLACE FUNCTION public.gimmi_account_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  c_limit constant integer := 1000;
  v_uid uuid := (select auth.uid());
  v_offers jsonb; v_images jsonb; v_deals jsonb; v_matching jsonb; v_linked jsonb; v_states jsonb; v_own jsonb;
begin
  if v_uid is null then return null; end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id), '[]'::jsonb) into v_offers
  from (select o.id, o.request_id, o.seller_id, o.price, o.description, o.created_at, o.valid_until
        from public.offers o order by o.created_at desc, o.id limit c_limit) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at, x.id), '[]'::jsonb) into v_images
  from (select i.id, i.offer_id, i.path, i.created_at
        from public.offer_images i order by i.created_at, i.id limit c_limit) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.selected_at desc, x.id), '[]'::jsonb) into v_deals
  from (select d.id, d.request_id, d.offer_id, d.buyer_id, d.seller_id, d.status, d.selected_at, d.completed_at, d.quantity, d.offer_price, d.offer_description
        from public.deals d order by d.selected_at desc, d.id limit c_limit) x;
  if greatest(jsonb_array_length(v_offers), jsonb_array_length(v_images), jsonb_array_length(v_deals)) >= c_limit then
    return jsonb_build_object('v', 1, 'uid', v_uid, 'big', true);
  end if;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at desc), '[]'::jsonb) into v_matching
  from public.hochu_matching_requests_v9() m;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc), '[]'::jsonb) into v_own
  from (select r.id, r.buyer_id, r.title, r.description, r.category, r.city, r.budget, r.status, r.created_at, r.is_hidden,
               r.image_paths, r.revision, r.valid_for_days, r.expires_at, r.last_confirmed_at, r.expired_at, r.quantity, r.attributes
        from public.requests r where r.buyer_id = v_uid
        order by r.created_at desc, r.id desc limit 40) x;

  -- Желания, на которые ссылаются предложения, сделки и подборка: своих нет в первой странице ленты. Не больше 400 строк —
  -- недостающие сайт дочитает прежним запросом.
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_linked
  from (
    select r.id, r.buyer_id, r.title, r.description, r.category, r.city, r.budget, r.status, r.created_at, r.is_hidden,
           r.image_paths, r.revision, r.valid_for_days, r.expires_at, r.last_confirmed_at, r.expired_at, r.quantity, r.attributes
    from public.requests r
    where r.id in (
      select (e.value ->> 'request_id')::uuid from jsonb_array_elements(v_offers) e
      union select (e.value ->> 'request_id')::uuid from jsonb_array_elements(v_deals) e
      union select (e.value ->> 'id')::uuid from jsonb_array_elements(v_matching) e
      except select (e.value ->> 'id')::uuid from jsonb_array_elements(v_own) e)
    order by r.created_at desc, r.id desc limit 400
  ) x;

  -- Статусы сделок — отдельная часть экрана: их сбой не должен мешать остальному (клиент запросит их прежним вызовом).
  begin
    v_states := public.gimi_states_v121();
  exception when others then v_states := null;
  end;

  return jsonb_build_object(
    'v', 1,
    'uid', v_uid,
    'now', clock_timestamp(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = v_uid),
    'admin', public.hochu_is_admin(),
    'owner', public.hochu_is_owner_v11(),
    'offers', v_offers,
    'images', v_images,
    'deals', v_deals,
    'reviews', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
                from (select s.id, s.deal_id, s.buyer_id, s.seller_id, s.rating, s.comment, s.created_at
                      from public.seller_reviews s order by s.created_at desc limit 500) x),
    'notices', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc), '[]'::jsonb)
                from (select n.id, n.title, n.body, n.offer_id, n.request_id, n.read_at, n.created_at, n.auction_event, n.request_event, n.question_id, n.qa_event
                      from public.notifications n where n.recipient_id = v_uid
                      order by n.created_at desc, n.id desc limit 51) x),
    'unread', (select count(*) from public.notifications n where n.recipient_id = v_uid and n.read_at is null),
    'own', v_own,
    'ownTotal', (select count(*) from public.requests r where r.buyer_id = v_uid),
    'subs', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
             from (select s.id, s.seller_id, s.category, s.city, s.min_budget, s.max_budget, s.enabled, s.created_at
                   from public.seller_subscriptions s) x),
    'matching', v_matching,
    'linked', v_linked,
    'states', v_states);
end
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
             r.image_paths, r.revision, r.valid_for_days, r.expires_at, r.last_confirmed_at, r.expired_at, r.quantity, r.attributes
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

CREATE OR REPLACE FUNCTION public.gimi_product_match_v138(p_title text, p_description text, p_product jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  brands text[] := array(select jsonb_array_elements_text(p_product->'brands'));
  d jsonb := p_product->'details';
  attrs jsonb := public.gimmi_wish_attributes(p_description);
  model text := p_product->>'model';
  description text := lower(pg_catalog.normalize(coalesce(p_description,''),'NFKC'));
  full_text text;
  actual text;
  label text;
  field text;
  prefix text;
  literal text;
  expected text;
begin
  if p_product is null then return true; end if;
  if cardinality(brands)>100 or pg_column_size(p_product)>16384 then return false; end if;
  description := translate(description,'ё’‘`‐‑–—','е''''''----');
  full_text := regexp_replace(translate(lower(pg_catalog.normalize(coalesce(p_title,''),'NFKC')),'ё’‘`‐‑–—','е''''''----')||' '||description,'[[:space:]]+',' ','g');
  foreach field in array array['brand','model','condition','gearbox','storage','size','year','mileage'] loop
    if field='brand' and cardinality(brands)=0 then continue; end if;
    if field='model' and coalesce(model,'')='' then continue; end if;
    if field='year' and nullif(d->>'yearMin','') is null and nullif(d->>'yearMax','') is null then continue; end if;
    if field='mileage' and nullif(d->>'mileageMax','') is null then continue; end if;
    if field not in ('brand','model','year','mileage') and nullif(d->>field,'') is null then continue; end if;
    label:=case field when 'condition' then 'состояние' when 'gearbox' then 'коробка передач'
      when 'storage' then 'встроенная память' when 'size' then 'размер'
      when 'year' then 'год выпуска(?: от)?' when 'mileage' then 'пробег(?: до)?, км' end;
    -- ГИММИ 164.3.71 (п. 091): марка и модель — из поля желания, остальные характеристики — как раньше.
    actual:=case when field in ('brand','model') then translate(lower(pg_catalog.normalize(attrs->>field,'NFKC')),'ё’‘`‐‑–—','е''''''----')
      else substring(description from ('(?:^|\n)'||label||': *([^\n\r]+)')) end;
    actual:=trim(regexp_replace(actual,'[[:space:]]+',' ','g'));
    if actual is null then
      if field not in ('brand','model') then return false; end if;
      -- Match complete words, escaping every non-alphanumeric in the literal.
      if not exists(select 1 from unnest(case when field='brand' then brands else array[model] end) t
          where length(t) between 1 and 150 and full_text ~ ('(^|[^[:alnum:]])'||regexp_replace(t,'([^[:alnum:] ])',chr(92)||chr(92)||chr(92)||'1','g')||'($|[^[:alnum:]])')) then
        return false;
      end if;
    elsif field='brand' then
      if actual<>all(brands) then return false; end if;
    elsif field='model' then
      if (p_product->>'exact')::boolean then
        foreach prefix in array brands loop
          if starts_with(actual,prefix||' ') then actual:=substr(actual,length(prefix)+2);exit;end if;
        end loop;
      end if;
      foreach literal in array array['галакси','айфон','редми','поко','камри','королла','гранта','солярис','лансер','цивик','+'] loop
        actual:=replace(actual,literal,case literal when 'галакси' then 'galaxy' when 'айфон' then 'iphone'
          when 'редми' then 'redmi' when 'поко' then 'poco' when 'камри' then 'camry' when 'королла' then 'corolla'
          when 'гранта' then 'granta' when 'солярис' then 'solaris' when 'лансер' then 'lancer' when 'цивик' then 'civic' else 'plus' end);
      end loop;
      actual:=regexp_replace(actual,'[^[:alnum:]]','','g');
      if (p_product->>'exact')::boolean then
        if actual is distinct from (p_product->>'modelKey') then return false; end if;
      elsif strpos(actual,p_product->>'modelKey')=0 then return false; end if;
    elsif field='year' then
      if actual !~ '^[0-9]{1,6}$' then return false; end if;
      if actual::int<nullif(d->>'yearMin','')::int or actual::int>nullif(d->>'yearMax','')::int then return false; end if;
    elsif field='mileage' then
      if actual !~ '^[0-9]{1,16}$' then return false; end if;
      if actual::numeric>(d->>'mileageMax')::numeric then return false; end if;
    else
      expected:=lower(d->>field);
      if field='storage' then
        actual:=regexp_replace(replace(actual,'gb','гб'),'[[:space:]]','','g');
        expected:=regexp_replace(replace(expected,'gb','гб'),'[[:space:]]','','g');
      end if;
      if actual is distinct from expected then return false; end if;
    end if;
  end loop;
  return true;
end
$function$;

CREATE OR REPLACE FUNCTION gimi_v117_private.match(p_uid uuid, p_title text, p_category text, p_city text, p_description text, p_alt text[], p_self uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tok text[] := gimi_v117_private.tokens(p_title);
  v_cat text := gimi_v117_private.norm(p_category);
  v_city text := gimi_v117_private.norm(p_city);
  v_attrs jsonb := public.gimmi_wish_attributes(p_description);
  v_brand text := gimi_v117_private.norm(v_attrs->>'brand');
  v_model text := gimi_v117_private.norm(v_attrs->>'model');
  v_cond text := gimi_v117_private.norm(gimi_v117_private.attr(p_description, 'Состояние'));
  v_recv text := gimi_v117_private.norm(gimi_v117_private.attr(p_description, 'Получение'));
  v_mem text := gimi_v117_private.norm(gimi_v117_private.attr(p_description, 'Встроенная память'));
  v_size text := gimi_v117_private.norm(gimi_v117_private.attr(p_description, 'Размер'));
  v_alt text[] := coalesce(p_alt, '{}'::text[]);
  v_type text[];
  x record;
  v_tok2 text[]; v_common text[]; v_b2 text; v_m2 text; v_k2 text; v_mem2 text; v_size2 text; v_city2 text;
  v_ok boolean; v_score integer; v_reasons text[]; v_diff boolean; v_need integer;
  v_groups jsonb := '[]'::jsonb; v_wishes jsonb := '[]'::jsonb;
begin
  if p_uid is null or v_cat is null or cardinality(v_tok) = 0 then
    return jsonb_build_object('groups', v_groups, 'wishes', v_wishes);
  end if;
  -- Слова названия, которые описывают сам товар, а не бренд и модель.
  v_type := array(select w from unnest(v_tok) as w
    where w <> all (gimi_v117_private.tokens(coalesce(v_brand, '') || ' ' || coalesce(v_model, ''))));

  for x in
    select q.* from (
      select 'group'::text as kind, g.id, g.title, g.category, g.city, g.description, null::numeric as budget, g.created_at,
             g.target_size, g.ends_at, g.wanted_price, g.creator_id as owner_id
        from public.hochu_crowd_campaigns_v200 g
       where g.status = 'open' and g.ends_at > clock_timestamp() and hochu_crowd_media_private.visible(g)
         and not exists (select 1 from public.hochu_crowd_bids_v200 b where b.campaign_id = g.id and b.seller_id = p_uid)
      union all
      select 'wish', r.id, r.title, r.category, r.city, r.description, r.budget, r.created_at,
             null::integer, null::timestamptz, null::numeric, r.buyer_id
        from public.requests r
       where r.status = 'open' and not r.is_hidden and r.expired_at is null
         and (r.expires_at is null or r.expires_at > clock_timestamp())
         and r.buyer_id <> p_uid and (p_self is null or r.id <> p_self)
         and not hochu_workspace_private.blocked(p_uid, r.buyer_id)
         and not exists (select 1 from public.deals d where d.request_id = r.id)
         and not exists (select 1 from public.hochu_suspensions s where s.user_id = r.buyer_id)
         and not exists (select 1 from hochu_deletion_private.markers k where k.user_id = r.buyer_id)
         and not exists (select 1 from hochu_workspace_private.hidden h where h.user_id = p_uid and h.request_id = r.id)
    ) q
    where gimi_v117_private.norm(q.category) = v_cat
    order by q.created_at desc limit 400
  loop
    v_ok := true; v_score := 1; v_diff := false; v_reasons := array['та же категория'];
    v_tok2 := gimi_v117_private.tokens(x.title);
    v_common := array(select w from unnest(v_tok) as w where w = any(v_tok2));
    v_attrs := public.gimmi_wish_attributes(x.description);
    v_b2 := gimi_v117_private.norm(v_attrs->>'brand');
    v_m2 := gimi_v117_private.norm(v_attrs->>'model');
    v_k2 := gimi_v117_private.norm(gimi_v117_private.attr(x.description, 'Состояние'));
    v_mem2 := gimi_v117_private.norm(gimi_v117_private.attr(x.description, 'Встроенная память'));
    v_size2 := gimi_v117_private.norm(gimi_v117_private.attr(x.description, 'Размер'));
    v_city2 := gimi_v117_private.norm(x.city);

    if v_brand is not null and v_b2 is not null then
      if v_brand = v_b2 then v_score := v_score + 3; v_reasons := array_append(v_reasons, ('тот же бренд')::text);
      elsif 'brand' = any(v_alt) then v_diff := true; v_reasons := array_append(v_reasons, ('другой бренд — в желании отмечено, что его можно рассмотреть')::text);
      else v_ok := false; end if;
    end if;
    if v_ok and v_model is not null and v_m2 is not null then
      if v_model = v_m2 then v_score := v_score + 3; v_reasons := array_append(v_reasons, ('та же модель')::text);
      elsif 'model' = any(v_alt) then v_diff := true; v_reasons := array_append(v_reasons, ('другая модель — в желании отмечено, что её можно рассмотреть')::text);
      else v_ok := false; end if;
    end if;
    if v_ok and v_mem is not null and v_mem2 is not null then
      if v_mem = v_mem2 then v_score := v_score + 1; v_reasons := array_append(v_reasons, ('тот же объём памяти')::text);
      elsif 'model' = any(v_alt) then v_diff := true; v_reasons := array_append(v_reasons, ('другой объём памяти')::text);
      else v_ok := false; end if;
    end if;
    if v_ok and v_size is not null and v_size2 is not null then
      if v_size = v_size2 then v_score := v_score + 1; v_reasons := array_append(v_reasons, ('тот же размер')::text);
      else v_ok := false; end if;
    end if;
    if v_ok and v_cond = 'новое' and v_k2 = 'б/у' then
      if 'used' = any(v_alt) then v_reasons := array_append(v_reasons, ('б/у вместо нового — в желании отмечено, что это можно рассмотреть')::text);
      else v_ok := false; end if;
    end if;
    if v_ok then
      if v_diff then
        -- Другой бренд или модель допустимы, но сам товар должен быть тем же.
        if cardinality(v_type) > 0 and not (v_type && v_tok2) then v_ok := false; end if;
      else
        v_need := least(2, cardinality(v_tok), greatest(cardinality(v_tok2), 1));
        if cardinality(v_common) < v_need
           and not (v_model is not null and v_model = v_m2 and (v_brand is null or v_b2 is null or v_brand = v_b2)) then
          v_ok := false;
        end if;
      end if;
    end if;
    if v_ok and cardinality(v_common) > 0 then
      v_score := v_score + 2 * cardinality(v_common);
      v_reasons := array_append(v_reasons, ('похожее название')::text);
    end if;
    if v_ok then
      if v_city is not null and v_city = v_city2 then
        v_score := v_score + 2; v_reasons := array_append(v_reasons, (('тот же город — ' || btrim(x.city)))::text);
      elsif v_recv in ('доставка', 'любой вариант') then
        v_reasons := array_append(v_reasons, (('другой город (' || btrim(x.city) || ') — в желании указано, что подойдёт доставка'))::text);
      else v_ok := false; end if;
    end if;
    continue when not v_ok;

    if x.kind = 'group' then
      v_groups := v_groups || jsonb_build_object('id', x.id, 'title', x.title, 'city', x.city, 'category', x.category,
        'target_size', x.target_size, 'ends_at', x.ends_at, 'wanted_price', x.wanted_price,
        'members', (select count(*) from public.hochu_crowd_members_v200 m where m.campaign_id = x.id),
        'joined', exists (select 1 from public.hochu_crowd_members_v200 m where m.campaign_id = x.id and m.buyer_id = p_uid),
        'creator', x.owner_id = p_uid,
        'score', v_score, 'reasons', to_jsonb(v_reasons), 'created_at', x.created_at);
    else
      v_wishes := v_wishes || jsonb_build_object('id', x.id, 'title', x.title, 'city', x.city, 'category', x.category,
        'budget', x.budget, 'score', v_score, 'reasons', to_jsonb(v_reasons), 'created_at', x.created_at);
    end if;
  end loop;

  return jsonb_build_object(
    'groups', coalesce((select jsonb_agg(e order by (e->>'score')::integer desc, e->>'created_at' desc)
      from (select e from jsonb_array_elements(v_groups) e order by (e->>'score')::integer desc, e->>'created_at' desc limit 4) s), '[]'::jsonb),
    'wishes', coalesce((select jsonb_agg(e order by (e->>'score')::integer desc, e->>'created_at' desc)
      from (select e from jsonb_array_elements(v_wishes) e order by (e->>'score')::integer desc, e->>'created_at' desc limit 4) s), '[]'::jsonb));
end $function$;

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
