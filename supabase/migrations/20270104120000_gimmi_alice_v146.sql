-- ГИМИ v146: навык Алисы. Привязка аккаунта одноразовым кодом, публикация желания голосом
-- через те же проверки, что и на сайте (права, лимиты, триггеры таблицы requests).
create schema if not exists gimi_v146_private;
revoke all on schema gimi_v146_private from public, anon, authenticated;

create table gimi_v146_private.settings (
  id boolean primary key default true check (id),
  pepper text not null
);
insert into gimi_v146_private.settings(pepper) values (encode(extensions.gen_random_bytes(32), 'hex'));

-- Одноразовые коды: хранится только отпечаток кода, сам код нигде не записывается.
create table gimi_v146_private.codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null,
  yandex_id text not null check (char_length(yandex_id) between 8 and 200),
  id_kind text not null check (id_kind in ('user', 'application')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index codes_hash_v146 on gimi_v146_private.codes(code_hash) where used_at is null;
create index codes_yandex_v146 on gimi_v146_private.codes(yandex_id);

create table gimi_v146_private.links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  yandex_id text not null unique check (char_length(yandex_id) between 8 and 200),
  id_kind text not null check (id_kind in ('user', 'application')),
  linked_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index links_user_v146 on gimi_v146_private.links(user_id);

create table gimi_v146_private.attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  ok boolean not null,
  at timestamptz not null default now()
);
create index attempts_user_v146 on gimi_v146_private.attempts(user_id, at);

create table gimi_v146_private.rate (
  yandex_id text not null,
  bucket timestamptz not null,
  n integer not null default 1,
  primary key (yandex_id, bucket)
);

alter table gimi_v146_private.settings enable row level security;
alter table gimi_v146_private.codes enable row level security;
alter table gimi_v146_private.links enable row level security;
alter table gimi_v146_private.attempts enable row level security;
alter table gimi_v146_private.rate enable row level security;
-- Политик нет намеренно: таблицы читают и меняют только функции ниже.
revoke all on all tables in schema gimi_v146_private from public, anon, authenticated;

create function gimi_v146_private.code_hash(p_code text) returns text
language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(p_code, (select pepper from gimi_v146_private.settings), 'sha256'), 'hex')
$$;
revoke all on function gimi_v146_private.code_hash(text) from public, anon, authenticated;

create function gimi_v146_private.service_only() returns void
language plpgsql stable set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Недоступно' using errcode = '42501';
  end if;
end $$;

create function gimi_v146_private.find_link(p_user_id text, p_app_id text) returns gimi_v146_private.links
language sql stable security definer set search_path = '' as $$
  select l from gimi_v146_private.links l
  where l.yandex_id in (nullif(p_user_id, ''), nullif(p_app_id, ''))
  order by (l.id_kind = 'user') desc limit 1
$$;
revoke all on function gimi_v146_private.find_link(text, text) from public, anon, authenticated;

-- Вебхук: ограничение частоты и состояние привязки.
create function public.gimi_alice_touch_v146(p_user_id text, p_app_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_key text := coalesce(nullif(p_user_id, ''), nullif(p_app_id, '')); v_n integer; v_link gimi_v146_private.links; v_profile record;
begin
  perform gimi_v146_private.service_only();
  if v_key is null then return jsonb_build_object('limited', false, 'linked', false); end if;
  insert into gimi_v146_private.rate(yandex_id, bucket) values (v_key, date_trunc('minute', now()))
    on conflict (yandex_id, bucket) do update set n = gimi_v146_private.rate.n + 1 returning n into v_n;
  if random() < 0.02 then delete from gimi_v146_private.rate where bucket < now() - interval '1 hour'; end if;
  if v_n > 30 then return jsonb_build_object('limited', true, 'linked', false); end if;
  v_link := gimi_v146_private.find_link(p_user_id, p_app_id);
  if v_link.id is null then return jsonb_build_object('limited', false, 'linked', false); end if;
  update gimi_v146_private.links set last_used_at = now() where id = v_link.id and (last_used_at is null or last_used_at < now() - interval '5 minutes');
  select display_name, city into v_profile from public.profiles where id = v_link.user_id;
  return jsonb_build_object('limited', false, 'linked', true, 'city', coalesce(v_profile.city, ''));
end $$;

-- Вебхук: новый одноразовый код на 10 минут. Прежние неиспользованные коды этого устройства гасятся.
create function public.gimi_alice_code_v146(p_user_id text, p_app_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_kind text := case when nullif(p_user_id, '') is not null then 'user' else 'application' end;
  v_key text := coalesce(nullif(p_user_id, ''), nullif(p_app_id, '')); v_code text; v_hash text; v_try integer := 0; v_recent integer;
begin
  perform gimi_v146_private.service_only();
  if v_key is null then return jsonb_build_object('ok', false, 'reason', 'no_id'); end if;
  select count(*) into v_recent from gimi_v146_private.codes where yandex_id = v_key and created_at > now() - interval '1 hour';
  if v_recent >= 12 then return jsonb_build_object('ok', false, 'reason', 'too_many'); end if;
  update gimi_v146_private.codes set used_at = now() where yandex_id = v_key and used_at is null;
  delete from gimi_v146_private.codes where created_at < now() - interval '2 days';
  loop
    v_try := v_try + 1;
    v_code := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
    v_hash := gimi_v146_private.code_hash(v_code);
    exit when not exists (select 1 from gimi_v146_private.codes where code_hash = v_hash and used_at is null and expires_at > now());
    if v_try > 20 then return jsonb_build_object('ok', false, 'reason', 'busy'); end if;
  end loop;
  insert into gimi_v146_private.codes(code_hash, yandex_id, id_kind, expires_at) values (v_hash, v_key, v_kind, now() + interval '10 minutes');
  return jsonb_build_object('ok', true, 'code', v_code, 'expires_at', now() + interval '10 minutes');
end $$;

-- Вебхук: «отвяжи аккаунт».
create function public.gimi_alice_unlink_voice_v146(p_user_id text, p_app_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  perform gimi_v146_private.service_only();
  delete from gimi_v146_private.links where yandex_id in (nullif(p_user_id, ''), nullif(p_app_id, ''));
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'removed', v_n);
end $$;

-- Вебхук: публикация желания от имени привязанного пользователя.
-- Вставка идёт в ту же таблицу requests с теми же условиями, что и у политики вставки на сайте,
-- и под идентификатором пользователя — поэтому срабатывают все триггеры и лимиты сайта.
create function public.gimi_alice_publish_v146(p_user_id text, p_app_id text, p_title text, p_description text, p_category text, p_city text, p_budget numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_link gimi_v146_private.links; v_id uuid; v_old text := current_setting('request.jwt.claims', true); v_msg text; v_reason text;
begin
  perform gimi_v146_private.service_only();
  v_link := gimi_v146_private.find_link(p_user_id, p_app_id);
  if v_link.id is null then return jsonb_build_object('ok', false, 'reason', 'not_linked'); end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 4 and 120 then return jsonb_build_object('ok', false, 'reason', 'title'); end if;
  if char_length(btrim(coalesce(p_city, ''))) not between 2 and 100 then return jsonb_build_object('ok', false, 'reason', 'city'); end if;
  if p_budget is null or p_budget < 1 or p_budget > 1000000000 then return jsonb_build_object('ok', false, 'reason', 'budget'); end if;
  if char_length(coalesce(p_category, '')) not between 2 and 80 then return jsonb_build_object('ok', false, 'reason', 'category'); end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_link.user_id, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  begin
    if auth.uid() is distinct from v_link.user_id then raise exception 'Account authorization required'; end if;
    -- Те же условия, что в политиках вставки requests для вошедшего пользователя.
    if not hochu_deletion_private.allowed() then v_reason := 'account';
    elsif not public.hochu_can_post_v10('request') then
      v_reason := case when exists (select 1 from public.hochu_suspensions where user_id = v_link.user_id) then 'account' else 'limit_day' end;
    else
      insert into public.requests(buyer_id, title, description, category, city, budget, image_paths, valid_for_days, quantity)
      values (v_link.user_id, btrim(p_title), left(coalesce(p_description, ''), 2000), p_category, btrim(p_city), round(p_budget), '{}', 30, 1)
      returning id into v_id;
    end if;
  exception when others then
    get stacked diagnostics v_msg = message_text;
    v_reason := case
      when v_msg ilike 'Publication limit exceeded%' then 'limit_day'
      when v_msg like 'Лимит публикаций исчерпан%' then 'quota'
      when v_msg ilike 'Account%' or v_msg like '%аккаунт%' then 'account'
      else 'other' end;
    if v_reason = 'other' then raise warning 'gimi_alice_publish_v146: %', v_msg; end if;
  end;
  perform set_config('request.jwt.claims', coalesce(v_old, ''), true);
  if v_id is null then return jsonb_build_object('ok', false, 'reason', coalesce(v_reason, 'other')); end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- Вебхук: до трёх последних открытых желаний с числом откликов и минимальной ценой. Данные продавцов не отдаются.
create function public.gimi_alice_wishes_v146(p_user_id text, p_app_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_link gimi_v146_private.links;
begin
  perform gimi_v146_private.service_only();
  v_link := gimi_v146_private.find_link(p_user_id, p_app_id);
  if v_link.id is null then return jsonb_build_object('ok', false, 'reason', 'not_linked'); end if;
  return jsonb_build_object('ok', true, 'wishes', coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'offers', o.n, 'min_price', o.min_price) order by r.created_at desc)
    from (select id, title, created_at from public.requests where buyer_id = v_link.user_id and status = 'open' and not is_hidden
          and (expires_at is null or expires_at > now()) order by created_at desc limit 3) r
    cross join lateral (select count(*) n, min(price) min_price from public.offers where request_id = r.id) o), '[]'::jsonb));
end $$;

-- Сайт: ввод кода в профиле. Не больше 5 неверных вводов за 15 минут на пользователя.
create function public.gimi_alice_confirm_v146(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_code text := regexp_replace(coalesce(p_code, ''), '\D', '', 'g'); v_wrong integer; v_row gimi_v146_private.codes;
begin
  if v_uid is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if not public.hochu_account_active_v10() then raise exception 'Аккаунт недоступен' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':alice-v146', 0));
  select count(*) into v_wrong from gimi_v146_private.attempts where user_id = v_uid and not ok and at > now() - interval '15 minutes';
  if v_wrong >= 5 then return jsonb_build_object('ok', false, 'reason', 'locked', 'left', 0); end if;
  if char_length(v_code) = 6 then
    select * into v_row from gimi_v146_private.codes where code_hash = gimi_v146_private.code_hash(v_code) and used_at is null and expires_at > now() limit 1 for update;
  end if;
  if v_row.id is null then
    insert into gimi_v146_private.attempts(user_id, ok) values (v_uid, false);
    delete from gimi_v146_private.attempts where at < now() - interval '2 days';
    return jsonb_build_object('ok', false, 'reason', case when v_wrong + 1 >= 5 then 'locked' else 'wrong' end, 'left', greatest(0, 4 - v_wrong));
  end if;
  update gimi_v146_private.codes set used_at = now() where id = v_row.id;
  insert into gimi_v146_private.attempts(user_id, ok) values (v_uid, true);
  insert into gimi_v146_private.links(user_id, yandex_id, id_kind) values (v_uid, v_row.yandex_id, v_row.id_kind)
    on conflict (yandex_id) do update set user_id = excluded.user_id, id_kind = excluded.id_kind, linked_at = now(), last_used_at = null;
  return jsonb_build_object('ok', true);
end $$;

create function public.gimi_alice_links_v146() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', id_kind, 'linked_at', linked_at, 'last_used_at', last_used_at) order by linked_at desc), '[]'::jsonb)
  from gimi_v146_private.links where user_id = auth.uid()
$$;

create function public.gimi_alice_unlink_v146(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if auth.uid() is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  delete from gimi_v146_private.links where id = p_id and user_id = auth.uid();
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n > 0);
end $$;

revoke all on function public.gimi_alice_touch_v146(text, text), public.gimi_alice_code_v146(text, text), public.gimi_alice_unlink_voice_v146(text, text),
  public.gimi_alice_publish_v146(text, text, text, text, text, text, numeric), public.gimi_alice_wishes_v146(text, text) from public, anon, authenticated;
grant execute on function public.gimi_alice_touch_v146(text, text), public.gimi_alice_code_v146(text, text), public.gimi_alice_unlink_voice_v146(text, text),
  public.gimi_alice_publish_v146(text, text, text, text, text, text, numeric), public.gimi_alice_wishes_v146(text, text) to service_role;
revoke all on function public.gimi_alice_confirm_v146(text), public.gimi_alice_links_v146(), public.gimi_alice_unlink_v146(uuid) from public, anon;
grant execute on function public.gimi_alice_confirm_v146(text), public.gimi_alice_links_v146(), public.gimi_alice_unlink_v146(uuid) to authenticated;
revoke all on function gimi_v146_private.service_only() from public, anon, authenticated;
