-- ГИМИ v147: проверка подлинности фото продавцов.
-- Слой 1: перцептивные отпечатки и поиск повторов у других продавцов. Слой 2: поиск по картинке в Яндексе (выключен до ключа).
-- Проверка ничего не блокирует: только пометки. Таблицы закрыты, наружу отдаётся итоговая пометка.
create schema if not exists gimi_v147_private;
revoke all on schema gimi_v147_private from public, anon, authenticated;

create table gimi_v147_private.settings (
  id boolean primary key default true check (id),
  layer2 boolean not null default false,
  daily_limit integer not null default 300 check (daily_limit between 0 and 100000),
  max_distance integer not null default 10 check (max_distance between 0 and 16),
  min_similarity numeric(4,3) not null default 0.930 check (min_similarity between 0.5 and 1),
  ads text[] not null default array['avito.ru','youla.ru','drom.ru','auto.ru','farpost.ru','irr.ru','cian.ru','domclick.ru','meshok.net','au.ru'],
  shops text[] not null default array['ozon.ru','wildberries.ru','market.yandex.ru','megamarket.ru','aliexpress.ru','dns-shop.ru','mvideo.ru','eldorado.ru','citilink.ru','lamoda.ru','leroymerlin.ru','lemanapro.ru','sima-land.ru','detmir.ru','sportmaster.ru','apple.com','samsung.com','mi.com','lg.com','bosch.ru'],
  sweep_token text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  updated_at timestamptz not null default now()
);
insert into gimi_v147_private.settings(id) values (true);

create table gimi_v147_private.prints (
  id bigint generated always as identity primary key,
  bucket text not null check (bucket in ('hochu-offer-images', 'hochu-request-images')),
  path text not null check (char_length(path) between 40 and 300),
  owner_id uuid not null,
  hash text not null check (hash ~ '^[0-9a-f]{16}$'),
  bands integer[] not null,          -- 8 частей отпечатка по 8 бит: номер_части*256 + значение
  sig text not null check (char_length(sig) = 256 and sig ~ '^[0-9a-f]+$'),
  source text not null default 'server' check (source in ('server', 'client')),
  created_at timestamptz not null default now(),
  unique (bucket, path)
);
create index prints_bands_v147 on gimi_v147_private.prints using gin (bands);
create index prints_owner_v147 on gimi_v147_private.prints(owner_id);
create index prints_hash_v147 on gimi_v147_private.prints(hash);

create table gimi_v147_private.marks (
  bucket text not null,
  path text not null,
  owner_id uuid not null,
  offer_id uuid,
  level text not null check (level in ('dup', 'ads', 'web', 'own')),
  kind text not null default '' check (kind in ('', 'shop', 'ad', 'site')),
  match_bucket text, match_path text, match_owner uuid,
  distance integer, similarity numeric(4,3),
  pages jsonb not null default '[]'::jsonb,   -- найденные страницы: видит только администратор
  status text not null default 'new' check (status in ('new', 'false_positive', 'confirmed')),
  silent boolean not null default false,       -- фото, загруженные до включения проверки: пометка только в админке
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (bucket, path)
);
create index marks_offer_v147 on gimi_v147_private.marks(offer_id);
create index marks_admin_v147 on gimi_v147_private.marks(level, status, created_at desc);

create table gimi_v147_private.web_cache (
  hash text primary key check (hash ~ '^[0-9a-f]{16}$'),
  pages jsonb not null default '[]'::jsonb,
  checked_at timestamptz not null default now()
);
create table gimi_v147_private.usage (
  day date primary key,
  n integer not null default 0
);

alter table gimi_v147_private.settings enable row level security;
alter table gimi_v147_private.prints enable row level security;
alter table gimi_v147_private.marks enable row level security;
alter table gimi_v147_private.web_cache enable row level security;
alter table gimi_v147_private.usage enable row level security;
-- Политик нет намеренно: таблицы читают и меняют только функции ниже.
revoke all on all tables in schema gimi_v147_private from public, anon, authenticated;

create function gimi_v147_private.service_only() returns void
language plpgsql stable set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Недоступно' using errcode = '42501'; end if;
end $$;
revoke all on function gimi_v147_private.service_only() from public, anon, authenticated;

create function gimi_v147_private.hamming(a text, b text) returns integer
language sql immutable set search_path = '' as $$
  select bit_count((('x' || a)::bit(64)) # (('x' || b)::bit(64)))::integer
$$;
revoke all on function gimi_v147_private.hamming(text, text) from public, anon, authenticated;

-- Функция проверки: сохранить отпечаток и вернуть похожие фото ДРУГИХ владельцев (подтверждает совпадение сама функция по подписи).
create function public.gimi_photo_print_v147(p_bucket text, p_path text, p_hash text, p_sig text, p_source text default 'server', p_web boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_offer uuid; v_set gimi_v147_private.settings; v_bands integer[]; v_cands jsonb; v_web text := 'off'; v_pages jsonb; v_n integer;
  v_today date := (now() at time zone 'Asia/Yekaterinburg')::date; v_condition text := '';
begin
  perform gimi_v147_private.service_only();
  if p_bucket not in ('hochu-offer-images', 'hochu-request-images') or p_hash !~ '^[0-9a-f]{16}$' or char_length(p_sig) <> 256 or p_sig !~ '^[0-9a-f]+$' then return jsonb_build_object('ok', false, 'reason', 'bad_input'); end if;
  if not exists (select 1 from storage.objects where bucket_id = p_bucket and name = p_path) then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  v_owner := split_part(p_path, '/', 1)::uuid;
  select * into v_set from gimi_v147_private.settings;
  select array_agg(i * 256 + get_byte(decode(p_hash, 'hex'), i)) into v_bands from generate_series(0, 7) i;
  insert into gimi_v147_private.prints(bucket, path, owner_id, hash, bands, sig, source) values (p_bucket, p_path, v_owner, p_hash, v_bands, p_sig, case when p_source = 'client' then 'client' else 'server' end)
    on conflict (bucket, path) do update set hash = excluded.hash, bands = excluded.bands, sig = excluded.sig, source = excluded.source, created_at = now();
  select coalesce(jsonb_agg(jsonb_build_object('bucket', c.bucket, 'path', c.path, 'owner', c.owner_id, 'sig', c.sig, 'distance', c.d) order by c.d, c.created_at), '[]'::jsonb) into v_cands
  from (select p.bucket, p.path, p.owner_id, p.sig, p.created_at, gimi_v147_private.hamming(p.hash, p_hash) d
        from gimi_v147_private.prints p
        where p.bands && v_bands and p.owner_id <> v_owner and not (p.bucket = p_bucket and p.path = p_path)
          and gimi_v147_private.hamming(p.hash, p_hash) <= v_set.max_distance
        order by d, p.created_at limit 20) c;
  if p_bucket = 'hochu-offer-images' then
    begin v_offer := split_part(p_path, '/', 2)::uuid; exception when others then v_offer := null; end;
    select case when o.description ~* 'Состояние:\s*(б\s*/?\s*у|подерж)' or r.description ~* 'Состояние:\s*(б\s*/?\s*у|подерж)' then 'used'
                when o.description ~* 'Состояние:\s*нов' or r.description ~* 'Состояние:\s*нов' then 'new' else '' end
      into v_condition from public.offers o join public.requests r on r.id = o.request_id where o.id = v_offer;
    -- Слой 2: только первое фото отклика, только когда включён, и не чаще дневного лимита. Результат по тому же отпечатку берётся из памяти.
    if v_set.layer2 and p_web and v_offer is not null and not exists (select 1 from gimi_v147_private.marks m where m.offer_id = v_offer and m.path <> p_path and m.level in ('ads', 'web', 'own')) then
      select pages into v_pages from gimi_v147_private.web_cache where hash = p_hash and checked_at > now() - interval '90 days';
      if found then v_web := 'cached';
      else
        insert into gimi_v147_private.usage(day, n) values (v_today, 1) on conflict (day) do update set n = gimi_v147_private.usage.n + 1 where gimi_v147_private.usage.n < v_set.daily_limit returning n into v_n;
        v_web := case when v_n is null or v_n > v_set.daily_limit then 'limit' else 'call' end;
      end if;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'owner', v_owner, 'offer', v_offer, 'candidates', v_cands, 'web', v_web, 'pages', coalesce(v_pages, '[]'::jsonb), 'condition', coalesce(v_condition, ''),
    'min_similarity', v_set.min_similarity, 'ads', to_jsonb(v_set.ads), 'shops', to_jsonb(v_set.shops));
end $$;

-- Функция проверки: записать итог. Красная пометка (повтор) важнее остальных и ими не перезаписывается.
create function public.gimi_photo_mark_v147(p_bucket text, p_path text, p_level text, p_kind text default '', p_match jsonb default null, p_pages jsonb default '[]'::jsonb, p_hash text default null, p_silent boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := split_part(p_path, '/', 1)::uuid; v_offer uuid;
begin
  perform gimi_v147_private.service_only();
  if p_level not in ('dup', 'ads', 'web', 'own') then return jsonb_build_object('ok', false); end if;
  if p_bucket = 'hochu-offer-images' then begin v_offer := split_part(p_path, '/', 2)::uuid; exception when others then v_offer := null; end; end if;
  if p_hash ~ '^[0-9a-f]{16}$' and p_level <> 'dup' then
    insert into gimi_v147_private.web_cache(hash, pages) values (p_hash, coalesce(p_pages, '[]'::jsonb)) on conflict (hash) do update set pages = excluded.pages, checked_at = now();
  end if;
  insert into gimi_v147_private.marks(bucket, path, owner_id, offer_id, level, kind, match_bucket, match_path, match_owner, distance, similarity, pages, silent)
  values (p_bucket, p_path, v_owner, v_offer, p_level, coalesce(p_kind, ''), p_match->>'bucket', p_match->>'path', nullif(p_match->>'owner', '')::uuid, (p_match->>'distance')::integer, (p_match->>'similarity')::numeric, coalesce(p_pages, '[]'::jsonb), coalesce(p_silent, false))
  on conflict (bucket, path) do update set level = excluded.level, kind = excluded.kind, match_bucket = excluded.match_bucket, match_path = excluded.match_path, match_owner = excluded.match_owner,
    distance = excluded.distance, similarity = excluded.similarity, pages = excluded.pages, updated_at = now()
  where gimi_v147_private.marks.level <> 'dup' or excluded.level = 'dup';
  return jsonb_build_object('ok', true);
end $$;

-- Фоновая досчитка: фото откликов и желаний без отпечатка (порциями). Доступ — по служебному токену.
create function public.gimi_photo_pending_v147(p_token text, p_limit integer default 10) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform gimi_v147_private.service_only();
  if not (coalesce(p_token, '') <> '' and exists (select 1 from gimi_v147_private.settings where sweep_token = p_token)) then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('bucket', x.bucket, 'path', x.path, 'silent', x.silent))
    from (select 'hochu-offer-images' bucket, i.path, i.created_at < now() - interval '1 day' silent, i.created_at from public.offer_images i
            where not exists (select 1 from gimi_v147_private.prints p where p.bucket = 'hochu-offer-images' and p.path = i.path)
              and exists (select 1 from storage.objects o where o.bucket_id = 'hochu-offer-images' and o.name = i.path)
          union all
          select 'hochu-request-images', u.path, true, r.created_at from public.requests r cross join lateral unnest(r.image_paths) u(path)
            where not exists (select 1 from gimi_v147_private.prints p where p.bucket = 'hochu-request-images' and p.path = u.path)
              and exists (select 1 from storage.objects o where o.bucket_id = 'hochu-request-images' and o.name = u.path)
          order by 4 limit greatest(1, least(coalesce(p_limit, 10), 25))) x), '[]'::jsonb));
end $$;

-- Пометки для показа. Видят участники отклика (продавец и автор желания) и администратор. Ссылки наружу не отдаются.
create function public.gimi_photo_marks_v147(p_paths text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('path', m.path, 'level', m.level, 'kind', m.kind, 'offer', m.offer_id, 'mine', m.owner_id = (select auth.uid()))), '[]'::jsonb)
  from gimi_v147_private.marks m
  join public.offers o on o.id = m.offer_id
  join public.requests r on r.id = o.request_id
  where (select auth.uid()) is not null and m.bucket = 'hochu-offer-images' and m.path = any (p_paths[1:200])
    and m.status <> 'false_positive' and not m.silent
    and (o.seller_id = (select auth.uid()) or r.buyer_id = (select auth.uid()) or public.hochu_is_admin())
$$;

-- Админка: случаи, статусы, настройки, счётчики.
create function public.gimi_photo_admin_v147(p_action text, p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_set gimi_v147_private.settings; v_today date := (now() at time zone 'Asia/Yekaterinburg')::date; v_list text[];
begin
  if (select auth.uid()) is null or not public.hochu_is_admin() then raise exception 'Нет доступа' using errcode = '42501'; end if;
  if p_action = 'list' then
    return coalesce((select jsonb_agg(to_jsonb(x)) from (
      select m.bucket, m.path, m.level, m.kind, m.status, m.silent, m.created_at, m.offer_id, m.owner_id, coalesce(po.display_name, '') owner_name,
             m.match_bucket, m.match_path, m.match_owner, coalesce(pm.display_name, '') match_name, m.distance, m.similarity, m.pages, o.request_id
      from gimi_v147_private.marks m
      left join public.profiles po on po.id = m.owner_id
      left join public.profiles pm on pm.id = m.match_owner
      left join public.offers o on o.id = m.offer_id
      where m.level = any (case when coalesce(p_data->>'level', '') in ('dup', 'ads', 'web') then array[p_data->>'level'] else array['dup', 'ads'] end)
        and (coalesce(p_data->>'status', '') = '' or m.status = p_data->>'status')
      order by m.created_at desc limit 100) x), '[]'::jsonb);
  elsif p_action = 'status' then
    if p_data->>'status' not in ('new', 'false_positive', 'confirmed') then raise exception 'Неверный статус' using errcode = '22023'; end if;
    update gimi_v147_private.marks set status = p_data->>'status', updated_at = now() where bucket = p_data->>'bucket' and path = p_data->>'path';
    return jsonb_build_object('ok', found);
  elsif p_action = 'save' then
    if not public.hochu_is_owner_v11() then raise exception 'Настройки меняет владелец площадки' using errcode = '42501'; end if;
    if p_data ? 'ads' then select array_agg(distinct lower(btrim(v))) into v_list from jsonb_array_elements_text(p_data->'ads') v where btrim(v) ~* '^[a-z0-9.-]+\.[a-z0-9-]{2,}$';
      update gimi_v147_private.settings set ads = coalesce(v_list[1:200], '{}'); end if;
    if p_data ? 'shops' then select array_agg(distinct lower(btrim(v))) into v_list from jsonb_array_elements_text(p_data->'shops') v where btrim(v) ~* '^[a-z0-9.-]+\.[a-z0-9-]{2,}$';
      update gimi_v147_private.settings set shops = coalesce(v_list[1:500], '{}'); end if;
    update gimi_v147_private.settings set
      layer2 = coalesce((p_data->>'layer2')::boolean, layer2),
      daily_limit = coalesce((p_data->>'daily_limit')::integer, daily_limit),
      max_distance = coalesce((p_data->>'max_distance')::integer, max_distance),
      min_similarity = coalesce((p_data->>'min_similarity')::numeric, min_similarity),
      updated_at = now();
  elsif p_action <> 'settings' then raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  select * into v_set from gimi_v147_private.settings;
  return jsonb_build_object('layer2', v_set.layer2, 'daily_limit', v_set.daily_limit, 'max_distance', v_set.max_distance, 'min_similarity', v_set.min_similarity, 'ads', to_jsonb(v_set.ads), 'shops', to_jsonb(v_set.shops),
    'used_today', coalesce((select n from gimi_v147_private.usage where day = v_today), 0),
    'used_month', coalesce((select sum(n) from gimi_v147_private.usage where day >= date_trunc('month', v_today)::date), 0),
    'prints', (select count(*) from gimi_v147_private.prints),
    'open_cases', (select count(*) from gimi_v147_private.marks where level in ('dup', 'ads') and status = 'new'),
    'can_save', public.hochu_is_owner_v11());
end $$;

revoke all on function public.gimi_photo_print_v147(text, text, text, text, text, boolean), public.gimi_photo_mark_v147(text, text, text, text, jsonb, jsonb, text, boolean), public.gimi_photo_pending_v147(text, integer) from public, anon, authenticated;
grant execute on function public.gimi_photo_print_v147(text, text, text, text, text, boolean), public.gimi_photo_mark_v147(text, text, text, text, jsonb, jsonb, text, boolean), public.gimi_photo_pending_v147(text, integer) to service_role;
revoke all on function public.gimi_photo_marks_v147(text[]), public.gimi_photo_admin_v147(text, jsonb) from public, anon;
grant execute on function public.gimi_photo_marks_v147(text[]), public.gimi_photo_admin_v147(text, jsonb) to authenticated;

-- Каждые 10 минут: если есть фото откликов без отпечатка, функция проверки досчитывает их (страховка на случай, когда сайт её не вызвал).
create function gimi_v147_private.sweep() returns void
language plpgsql security definer set search_path = '' as $$
declare v_token text;
begin
  if not exists (select 1 from public.offer_images i where i.created_at > now() - interval '2 days' and not exists (select 1 from gimi_v147_private.prints p where p.bucket = 'hochu-offer-images' and p.path = i.path)) then return; end if;
  select sweep_token into v_token from gimi_v147_private.settings;
  perform net.http_post(url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimi-photo-auth-v147', headers := jsonb_build_object('Content-Type', 'application/json', 'x-gimi-sweep', v_token), body := '{"sweep":true}'::jsonb, timeout_milliseconds := 20000);
end $$;
revoke all on function gimi_v147_private.sweep() from public, anon, authenticated;
select cron.schedule('gimi-photo-sweep-v147', '*/10 * * * *', 'select gimi_v147_private.sweep()');
