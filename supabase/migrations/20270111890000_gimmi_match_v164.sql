-- ГИММИ 164.3.90 (аудит, п. 279): «Подходит тебе» — желания по специализации продавца вместо поштучной «Оценки ИИ».
-- Специализация хранится в аккаунте, а не в браузере. Подбор — двумя способами:
--   • по словам — считает сама база, наружу ничего не уходит (переключатель match_feed);
--   • по смыслу — векторы текстов у поставщика модели в России (переключатель match_meaning и ключ функции gimmi-match).
-- Оба выключены до новой редакции: Правила рекомендаций и Политика о таком подборе ещё молчат.
-- Векторы хранятся массивом real[]: при нынешнем числе желаний перебор занимает миллисекунды, расширение pgvector не нужно.
-- Откат: supabase/rollback/20270111890000_gimmi_match_v164_rollback.sql
insert into gimmi_v156_private.flags (key, enabled, needs_edition, description) values
  ('match_feed', false, true, 'п. 279: раздел «Подходит тебе» в кабинете продавца — желания по его специализации. Подбор по словам, данные никуда не передаются'),
  ('match_meaning', false, true, 'п. 279: подбор по смыслу. Тексты желаний и специализации без контактов уходят модели Яндекса; нужен ключ функции gimmi-match')
on conflict (key) do nothing;

create schema gimmi_match;
revoke all on schema gimmi_match from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_match', 'market', 'cascade', 'Специализация продавца и векторы текстов для подбора желаний')
on conflict (schema_name) do nothing;

create table gimmi_match.settings (
  id boolean primary key default true check (id),
  token text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  min_cos real not null default 0.35 check (min_cos between 0 and 1)
);
insert into gimmi_match.settings default values;
create table gimmi_match.sellers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  about text not null check (char_length(about) between 8 and 400),
  vec real[],
  tries smallint not null default 0,
  updated_at timestamptz not null default now()
);
-- src — отпечаток текста: желание изменили — вектор считается заново.
create table gimmi_match.wishes (
  request_id uuid primary key references public.requests(id) on delete cascade,
  src text not null,
  vec real[],
  tries smallint not null default 0,
  updated_at timestamptz not null default now()
);
alter table gimmi_match.settings enable row level security;
alter table gimmi_match.sellers enable row level security;
alter table gimmi_match.wishes enable row level security;
revoke all on all tables in schema gimmi_match from public, anon, authenticated;

-- Почта, телефоны, ники и ссылки убираются до передачи и до сравнения.
create function gimmi_match.clean(p_text text, p_max integer)
returns text language sql immutable set search_path = '' as $function$
  select left(btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(coalesce(p_text, ''),
    '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}', ' ', 'g'),
    '(https?://|www\.|t\.me/|wa\.me/|vk\.(com|me)/)\S+', ' ', 'gi'),
    '(^|[^[:alnum:]_.])@[A-Za-z][[:alnum:]_]{3,31}', '\1 ', 'g'),
    '\+?\d[\d\s()\-]{7,}\d', ' ', 'g'), '\s+', ' ', 'g')), p_max);
$function$;

-- Основы значимых слов: «ремонт айфонов» и «Нужен ремонт iPhone» дают общие «ремонт» и «iphon».
create function gimmi_match.stems(p_text text)
returns text[] language sql immutable set search_path = '' as $function$
  select coalesce(array_agg(distinct s order by s), '{}'::text[])
    from unnest(tsvector_to_array(to_tsvector('pg_catalog.russian', coalesce(public.gimmi_words_v149(p_text), '')))) s
   where char_length(s) >= 3 and s ~ '[[:alpha:]]'
     and s <> all (array['прода', 'продаж', 'продава', 'куп', 'купл', 'покупк', 'нов', 'нужн', 'ищ', 'хоч', 'товар', 'услуг', 'магазин', 'доставк',
       'качествен', 'качеств', 'лучш', 'цен', 'дешев', 'люб', 'друг', 'разн', 'больш', 'мал', 'город', 'росс', 'опт', 'налич', 'заказ', 'работ', 'гарант', 'год', 'лет']);
$function$;

-- Одна и та же основа с разными окончаниями: «экран» и «экранов» словарь сводит к «экра» и «экран».
create function gimmi_match.same(a text, b text)
returns boolean language sql immutable set search_path = '' as $function$
  select a = b or (least(char_length(a), char_length(b)) >= 4 and abs(char_length(a) - char_length(b)) <= 2
    and left(a, least(char_length(a), char_length(b))) = left(b, least(char_length(a), char_length(b))));
$function$;

create function gimmi_match.unit(p_vec jsonb)
returns real[] language sql immutable set search_path = '' as $function$
  with v as (select x.value::real as y, x.ord from jsonb_array_elements_text(p_vec) with ordinality x(value, ord)),
       n as (select sqrt(sum(y::float8 * y)) as len, count(*) as dim from v)
  select case when n.dim between 64 and 1024 and n.len > 0 then (select array_agg((y / n.len)::real order by ord) from v) end from n;
$function$;

-- Какие тексты ждут вектора. Пять неудач подряд — текст больше не отправляется, пока его не изменят.
create function gimmi_match.queue(p_limit integer)
returns table (kind text, id uuid, body text, src text) language sql stable security definer set search_path = '' as $function$
  (select 'seller', s.user_id, gimmi_match.clean(s.about, 400), null::text from gimmi_match.sellers s
    where s.vec is null and s.tries < 5 order by s.updated_at limit p_limit)
  union all
  (select 'wish', q.id, q.body, q.src
     from (select r.id, r.created_at, t.body, md5(t.body) as src
             from public.requests r
             cross join lateral (select gimmi_match.clean(r.title || '. ' || r.category || '. ' || coalesce(r.description, ''), 900) as body) t
            where r.status = 'open' and not r.is_hidden and r.expired_at is null and (r.expires_at is null or r.expires_at > now())) q
     left join gimmi_match.wishes w on w.request_id = q.id and w.src = q.src
    where w.request_id is null or (w.vec is null and w.tries < 5)
    order by q.created_at desc limit p_limit);
$function$;

create function gimmi_match.sweep()
returns void language plpgsql security definer set search_path = '' as $function$
begin
  -- Желание закрыто или скрыто — его вектор больше не нужен.
  delete from gimmi_match.wishes w using public.requests r where r.id = w.request_id and (r.status <> 'open' or r.is_hidden or r.expired_at is not null);
  if not gimmi_v156_private.flag('match_meaning') or not exists (select 1 from gimmi_match.queue(1)) then return; end if;
  perform net.http_post(url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimmi-match',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-gimmi-token', (select token from gimmi_match.settings)),
    body := '{}'::jsonb, timeout_milliseconds := 25000);
end $function$;
insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, guard, description)
values ('gimmi-match-meaning', 'gimmi_match.sweep()', interval '5 minutes', 60, true, '2026-01-01 00:03:00+00',
        'exists (select 1 from gimmi_v156_private.flags where key = ''match_meaning'' and enabled) or exists (select 1 from gimmi_match.wishes)',
        'п. 279: векторы новых желаний и специализаций (функция gimmi-match)')
on conflict (name) do nothing;

-- Для серверной функции gimmi-match: взять тексты, вернуть векторы.
create function public.gimmi_match_pending(p_token text, p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_items jsonb;
begin
  if not exists (select 1 from gimmi_match.settings where token = p_token) or not gimmi_v156_private.flag('match_meaning') then
    return jsonb_build_object('ok', false);
  end if;
  create temp table if not exists pg_temp.gimmi_match_take (kind text, id uuid, body text, src text) on commit drop;
  truncate pg_temp.gimmi_match_take;
  insert into pg_temp.gimmi_match_take select * from gimmi_match.queue(least(greatest(coalesce(p_limit, 20), 1), 40));
  update gimmi_match.sellers s set tries = s.tries + 1 from pg_temp.gimmi_match_take t where t.kind = 'seller' and t.id = s.user_id;
  insert into gimmi_match.wishes as w (request_id, src, tries) select t.id, t.src, 1 from pg_temp.gimmi_match_take t where t.kind = 'wish'
  on conflict (request_id) do update set tries = case when w.src = excluded.src then w.tries + 1 else 1 end, vec = null, src = excluded.src, updated_at = now();
  select coalesce(jsonb_agg(jsonb_build_object('k', t.kind, 'id', t.id, 'text', t.body)), '[]'::jsonb) into v_items from pg_temp.gimmi_match_take t;
  return jsonb_build_object('ok', true, 'items', v_items);
end $function$;
create function public.gimmi_match_save(p_token text, p_items jsonb)
returns integer language plpgsql security definer set search_path = '' as $function$
declare v_n integer := 0; v_m integer;
begin
  if not exists (select 1 from gimmi_match.settings where token = p_token) then return 0; end if;
  update gimmi_match.sellers s set vec = x.vec, tries = 0
    from (select (i ->> 'id')::uuid as id, gimmi_match.unit(i -> 'vec') as vec from jsonb_array_elements(p_items) i where i ->> 'k' = 'seller') x
   where s.user_id = x.id and x.vec is not null;
  get diagnostics v_n = row_count;
  update gimmi_match.wishes w set vec = x.vec, tries = 0, updated_at = now()
    from (select (i ->> 'id')::uuid as id, gimmi_match.unit(i -> 'vec') as vec from jsonb_array_elements(p_items) i where i ->> 'k' = 'wish') x
   where w.request_id = x.id and x.vec is not null;
  get diagnostics v_m = row_count;
  return v_n + v_m;
end $function$;

-- Продавец: прочитать (без параметра), сохранить или стереть (пустая строка) свою специализацию.
create function public.gimmi_seller_about(p_text text default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_uid uuid := auth.uid(); v_text text := btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g'));
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if not gimmi_v156_private.flag('match_feed') then return jsonb_build_object('on', false); end if;
  if p_text is not null then
    if v_text = '' then
      delete from gimmi_match.sellers where user_id = v_uid;
    elsif char_length(v_text) not between 8 and 400 then
      raise exception 'Опиши, чем занимаешься, — от 8 до 400 знаков' using errcode = '22023';
    else
      insert into gimmi_match.sellers as s (user_id, about) values (v_uid, v_text)
      on conflict (user_id) do update set about = excluded.about, updated_at = now(),
        vec = case when s.about = excluded.about then s.vec end, tries = case when s.about = excluded.about then s.tries else 0 end;
    end if;
  end if;
  return jsonb_build_object('on', true, 'about', coalesce((select s.about from gimmi_match.sellers s where s.user_id = v_uid), ''));
end $function$;

-- «Подходит тебе»: до 20 открытых желаний с объяснением, почему показано. Своё, скрытое и то, куда ответ уже отправлен, не попадает.
create function public.gimmi_match_feed()
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare
  v_uid uuid := auth.uid(); v_me gimmi_match.sellers; v_stems text[]; v_city text; v_min real; v_items jsonb;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if not gimmi_v156_private.flag('match_feed') then return jsonb_build_object('on', false); end if;
  if not hochu_deletion_private.allowed() then return jsonb_build_object('on', true, 'about', '', 'items', '[]'::jsonb); end if;
  select * into v_me from gimmi_match.sellers where user_id = v_uid;
  if not found then return jsonb_build_object('on', true, 'about', '', 'items', '[]'::jsonb); end if;
  if not gimmi_v156_private.flag('match_meaning') then v_me.vec := null; end if;
  v_stems := gimmi_match.stems(gimmi_match.clean(v_me.about, 400));
  select lower(btrim(coalesce(city, ''))) into v_city from public.profiles where id = v_uid;
  select min_cos into v_min from gimmi_match.settings;
  with open as (
    select r.id, r.title, r.category, r.city, r.budget, r.quantity, r.created_at, r.buyer_id, r.status, r.is_hidden, r.expires_at, r.expired_at, r.valid_for_days, r.last_confirmed_at,
           gimmi_match.stems(r.title || ' ' || r.category) as head, gimmi_match.stems(gimmi_match.clean(r.description, 900)) as tail
      from public.requests r
     where r.status = 'open' and not r.is_hidden and r.expired_at is null and (r.expires_at is null or r.expires_at > now()) and r.buyer_id <> v_uid
       and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id = v_uid)
     order by r.created_at desc limit 2000
  ), hit as (
    select o.*, h.words, 2 * h.n_head + h.n_tail as pts,
           case when v_me.vec is null then null else (select sum(a * b) from gimmi_match.wishes w, unnest(w.vec, v_me.vec) u(a, b)
             where w.request_id = o.id and cardinality(w.vec) = cardinality(v_me.vec)) end as cos
      from open o cross join lateral (
        select array_agg(m.s order by m.s) filter (where m.in_head or m.in_tail) as words,
               count(*) filter (where m.in_head)::int as n_head, count(*) filter (where m.in_tail and not m.in_head)::int as n_tail
          from (select s, exists (select 1 from unnest(o.head) h where gimmi_match.same(s, h)) as in_head,
                          exists (select 1 from unnest(o.tail) h where gimmi_match.same(s, h)) as in_tail from unnest(v_stems) s) m) h
  ), best as (
    select h.*, greatest(least(95, 35 + 15 * h.pts) * (h.pts >= 2)::int, round(least(coalesce(h.cos, 0), 1) * 100) * (coalesce(h.cos, 0) >= v_min)::int)::int
             + 3 * (v_city <> '' and lower(btrim(h.city)) = v_city)::int as score
      from hit h where h.pts >= 2 or h.cos >= v_min
     order by score desc, h.created_at desc limit 20
  )
  select coalesce(jsonb_agg(jsonb_build_object('score', least(b.score, 100), 'words', coalesce(to_jsonb(b.words), '[]'::jsonb), 'city', v_city <> '' and lower(btrim(b.city)) = v_city,
           'r', jsonb_build_object('id', b.id, 'title', b.title, 'category', b.category, 'city', b.city, 'budget', b.budget, 'quantity', b.quantity, 'created_at', b.created_at,
             'buyer_id', b.buyer_id, 'status', b.status, 'is_hidden', b.is_hidden, 'expires_at', b.expires_at, 'expired_at', b.expired_at,
             'valid_for_days', b.valid_for_days, 'last_confirmed_at', b.last_confirmed_at)) order by b.score desc, b.created_at desc), '[]'::jsonb)
    into v_items from best b;
  return jsonb_build_object('on', true, 'about', v_me.about, 'meaning', v_me.vec is not null, 'items', v_items);
end $function$;

revoke all on all functions in schema gimmi_match from public, anon, authenticated;
revoke all on function public.gimmi_match_pending(text, integer), public.gimmi_match_save(text, jsonb) from public, anon, authenticated;
revoke all on function public.gimmi_seller_about(text), public.gimmi_match_feed() from public, anon;
grant execute on function public.gimmi_match_pending(text, integer), public.gimmi_match_save(text, jsonb) to service_role;
grant execute on function public.gimmi_seller_about(text), public.gimmi_match_feed() to authenticated;
comment on function public.gimmi_match_feed() is 'Подбор желаний по специализации продавца: до 20 штук, с совпавшими словами';
