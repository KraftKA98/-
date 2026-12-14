-- ГИММИ 151 (поток biz).
--  CL-069 — интеграции кабинета продавца: МойСклад, amoCRM, Битрикс24, 1С. Токены — только на сервере (Supabase Vault,
--           если доступен vault.create_secret; иначе pgcrypto с ключом из секрета Edge Function). Клиенту токен не отдаётся
--           никогда — только маска. Все подключения ВЫКЛЮЧЕНЫ по умолчанию (providers.enabled = false): в кабинете — «Скоро».
--  CL-075 — партнёрские комиссии: расширение v148 (ожидание из настроек, программы/сети, CSV, учёт переходов по программам,
--           постбэки конверсий с проверкой секрета, статистика комиссий). settings.enabled v148 остаётся false.
-- Откат: supabase/rollback/20270107128000_gimmi_biz_v151_rollback.sql
create schema if not exists gimmi_v151_biz;
revoke all on schema gimmi_v151_biz from public, anon, authenticated;

/* =====================================================================================================================
   CL-069. Интеграции продавца
   ===================================================================================================================== */
-- Выключатели сервисов на всю площадку. Пока владелец не включит сервис, продавцы видят «Скоро».
create table if not exists gimmi_v151_biz.providers (
  provider text primary key check (provider in ('moysklad', 'amocrm', 'bitrix24', 'onec')),
  title text not null,
  enabled boolean not null default false,
  sort smallint not null default 0
);
insert into gimmi_v151_biz.providers(provider, title, sort) values
  ('moysklad', 'МойСклад', 1), ('onec', '1С', 2), ('amocrm', 'amoCRM', 3), ('bitrix24', 'Битрикс24', 4)
on conflict (provider) do nothing;

create table if not exists gimmi_v151_biz.settings (
  id integer primary key default 1 check (id = 1),
  -- Токен фонового вызова Edge Function (как sweep_token v147): знает только база и функция.
  tick_token text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  function_url text not null default 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimmi-integrations-v151',
  import_every interval not null default interval '6 hours',
  updated_at timestamptz not null default now()
);
insert into gimmi_v151_biz.settings default values on conflict (id) do nothing;

create table if not exists gimmi_v151_biz.integrations (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users(id) on delete cascade,
  provider text not null references gimmi_v151_biz.providers(provider),
  active boolean not null default true,                  -- пауза продавцом
  status text not null default 'new' check (status in ('new', 'ok', 'error', 'off')),
  config jsonb not null default '{}'::jsonb,              -- только несекретное: домен, воронка, флажки
  secret_ref uuid,                                        -- vault.secrets.id
  secret_enc bytea,                                       -- запасной путь: pgcrypto
  secret_mask text not null default '',
  secret_set_at timestamptz,
  token_expires_at timestamptz,
  onec_login text unique,
  onec_hash text,
  last_check_at timestamptz,
  last_error text not null default '',
  last_sync_at timestamptz,
  sync_stats jsonb not null default '{}'::jsonb,
  sync_requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (seller_id, provider)
);
create index if not exists integrations_provider_v151 on gimmi_v151_biz.integrations(provider);

-- Журнал событий: без токенов и без персональных данных покупателей.
create table if not exists gimmi_v151_biz.events (
  id bigint generated always as identity primary key,
  integration_id uuid not null references gimmi_v151_biz.integrations(id) on delete cascade,
  at timestamptz not null default now(),
  level text not null default 'info' check (level in ('info', 'warn', 'error')),
  message text not null check (char_length(message) <= 500)
);
create index if not exists events_integration_v151 on gimmi_v151_biz.events(integration_id, at desc);

-- Ассортимент, цены и остатки, импортированные из МойСклад / 1С. Видит только сам продавец.
create table if not exists gimmi_v151_biz.stock (
  id bigint generated always as identity primary key,
  integration_id uuid not null references gimmi_v151_biz.integrations(id) on delete cascade,
  seller_id uuid not null,
  ext_id text not null,
  name text not null,
  article text not null default '',
  price numeric(14, 2),
  quantity numeric(14, 3),
  run_id bigint not null default 0,
  updated_at timestamptz not null default now(),
  tsv tsvector generated always as (to_tsvector('russian', name || ' ' || article)) stored,
  unique (integration_id, ext_id)
);
create index if not exists stock_tsv_v151 on gimmi_v151_biz.stock using gin (tsv);
create index if not exists stock_seller_v151 on gimmi_v151_biz.stock(seller_id);

-- Очередь выгрузки в CRM/учёт. Уникальность (интеграция, вид, объект) — повтор события не создаёт второй лид.
create table if not exists gimmi_v151_biz.outbox (
  id bigint generated always as identity primary key,
  integration_id uuid not null references gimmi_v151_biz.integrations(id) on delete cascade,
  kind text not null check (kind in ('offer', 'deal')),
  ref_id uuid not null,
  state text not null default 'pending' check (state in ('pending', 'done', 'failed')),
  attempts integer not null default 0,
  next_at timestamptz not null default now(),
  ext_id text not null default '',
  last_error text not null default '',
  created_at timestamptz not null default now(),
  done_at timestamptz,
  unique (integration_id, kind, ref_id)
);
create index if not exists outbox_due_v151 on gimmi_v151_biz.outbox(next_at) where state = 'pending';

-- 1С (CommerceML 2): сессии обмена и присланные куски файлов до команды import.
create table if not exists gimmi_v151_biz.onec_sessions (
  token text primary key,
  integration_id uuid not null references gimmi_v151_biz.integrations(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '1 hour'
);
create table if not exists gimmi_v151_biz.onec_files (
  integration_id uuid not null references gimmi_v151_biz.integrations(id) on delete cascade,
  filename text not null check (filename ~ '^[A-Za-z0-9_./-]{1,120}$'),
  part integer not null,
  data bytea not null,
  at timestamptz not null default now(),
  primary key (integration_id, filename, part)
);

alter table gimmi_v151_biz.providers enable row level security;
alter table gimmi_v151_biz.settings enable row level security;
alter table gimmi_v151_biz.integrations enable row level security;
alter table gimmi_v151_biz.events enable row level security;
alter table gimmi_v151_biz.stock enable row level security;
alter table gimmi_v151_biz.outbox enable row level security;
alter table gimmi_v151_biz.onec_sessions enable row level security;
alter table gimmi_v151_biz.onec_files enable row level security;

create or replace function gimmi_v151_biz.service_only() returns void language plpgsql stable set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Недоступно' using errcode = '42501'; end if;
end $$;

create or replace function gimmi_v151_biz.log(p_id uuid, p_level text, p_message text) returns void language sql security definer set search_path = '' as $$
  insert into gimmi_v151_biz.events(integration_id, level, message) values (p_id, p_level, left(coalesce(p_message, ''), 500))
$$;

/* ---------- Хранение секретов ----------
   Основной путь — Supabase Vault (vault.create_secret / vault.decrypted_secrets). Если Vault недоступен — pgcrypto
   (pgp_sym_encrypt) ключом, который передаёт Edge Function из своего секрета GIMMI_INTEGRATIONS_KEY. Ключ в базе не хранится. */
create or replace function gimmi_v151_biz.has_vault() returns boolean language sql stable set search_path = '' as $$
  select to_regprocedure('vault.create_secret(text,text,text,uuid)') is not null and to_regprocedure('vault.update_secret(uuid,text,text,text,uuid)') is not null
$$;

create or replace function gimmi_v151_biz.secret_put(p_id uuid, p_secret text, p_key text, p_mask text) returns text language plpgsql security definer set search_path = '' as $$
declare v_ref uuid; v_mode text;
begin
  if p_secret is null or char_length(p_secret) not between 4 and 8000 then raise exception 'Пустой или слишком длинный секрет' using errcode = '22023'; end if;
  select secret_ref into v_ref from gimmi_v151_biz.integrations where id = p_id for update;
  if not found then raise exception 'Подключение не найдено' using errcode = 'P0002'; end if;
  if gimmi_v151_biz.has_vault() then
    if v_ref is null then
      execute 'select vault.create_secret($1, $2, $3)' into v_ref using p_secret, 'gimmi_biz_v151_' || p_id::text, 'ГИММИ: токен интеграции продавца';
    else
      execute 'select vault.update_secret($1, $2)' using v_ref, p_secret;
    end if;
    update gimmi_v151_biz.integrations set secret_ref = v_ref, secret_enc = null, secret_mask = left(coalesce(p_mask, ''), 80), secret_set_at = now(), updated_at = now() where id = p_id;
    v_mode := 'vault';
  else
    if coalesce(char_length(p_key), 0) < 32 then raise exception 'Хранилище секретов не настроено' using errcode = '55000'; end if;
    update gimmi_v151_biz.integrations set secret_enc = extensions.pgp_sym_encrypt(p_secret, p_key, 'cipher-algo=aes256'), secret_ref = null,
      secret_mask = left(coalesce(p_mask, ''), 80), secret_set_at = now(), updated_at = now() where id = p_id;
    v_mode := 'pgcrypto';
  end if;
  return v_mode;
end $$;

create or replace function gimmi_v151_biz.secret_get(p_id uuid, p_key text) returns text language plpgsql security definer set search_path = '' as $$
declare v gimmi_v151_biz.integrations; v_out text;
begin
  select * into v from gimmi_v151_biz.integrations where id = p_id;
  if v.secret_ref is not null then
    execute 'select decrypted_secret from vault.decrypted_secrets where id = $1' into v_out using v.secret_ref;
    return v_out;
  elsif v.secret_enc is not null then
    if coalesce(char_length(p_key), 0) < 32 then return null; end if;
    return extensions.pgp_sym_decrypt(v.secret_enc, p_key);
  end if;
  return null;
end $$;

create or replace function gimmi_v151_biz.secret_drop(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_ref uuid;
begin
  select secret_ref into v_ref from gimmi_v151_biz.integrations where id = p_id;
  if v_ref is not null and to_regclass('vault.secrets') is not null then execute 'delete from vault.secrets where id = $1' using v_ref; end if;
  update gimmi_v151_biz.integrations set secret_ref = null, secret_enc = null, secret_mask = '', secret_set_at = null, token_expires_at = null, updated_at = now() where id = p_id;
end $$;

-- Несекретные настройки: только известные ключи, короткие значения. Домены — только у своих сервисов.
create or replace function gimmi_v151_biz.clean_config(p_provider text, p jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare v jsonb := '{}'::jsonb; k text; b text[] := array['import', 'export', 'orders', 'send_phone', 'tasks'];
begin
  p := coalesce(p, '{}'::jsonb);
  foreach k in array b loop if p ? k then v := v || jsonb_build_object(k, coalesce((p->>k)::boolean, false)); end if; end loop;
  if p_provider = 'amocrm' then
    if coalesce(p->>'subdomain', '') <> '' then
      if lower(p->>'subdomain') !~ '^[a-z0-9][a-z0-9-]{0,62}$' then raise exception 'Поддомен amoCRM — только латиница, цифры и дефис' using errcode = '22023'; end if;
      v := v || jsonb_build_object('subdomain', lower(p->>'subdomain'));
    end if;
    if p ? 'pipeline_id' then v := v || jsonb_build_object('pipeline_id', nullif(regexp_replace(coalesce(p->>'pipeline_id', ''), '[^0-9]', '', 'g'), '')::bigint); end if;
    if p ? 'status_id' then v := v || jsonb_build_object('status_id', nullif(regexp_replace(coalesce(p->>'status_id', ''), '[^0-9]', '', 'g'), '')::bigint); end if;
    if p ? 'won_status_id' then v := v || jsonb_build_object('won_status_id', nullif(regexp_replace(coalesce(p->>'won_status_id', ''), '[^0-9]', '', 'g'), '')::bigint); end if;
    if p ? 'redirect_uri' and coalesce(p->>'redirect_uri', '') ~ '^https://[^\s]{3,300}$' then v := v || jsonb_build_object('redirect_uri', p->>'redirect_uri'); end if;
    if p ? 'auth_mode' then v := v || jsonb_build_object('auth_mode', case when p->>'auth_mode' = 'oauth' then 'oauth' else 'long_token' end); end if;
  elsif p_provider = 'bitrix24' then
    if p ? 'responsible_id' then v := v || jsonb_build_object('responsible_id', nullif(regexp_replace(coalesce(p->>'responsible_id', ''), '[^0-9]', '', 'g'), '')::bigint); end if;
    if p ? 'entity' then v := v || jsonb_build_object('entity', case when p->>'entity' = 'deal' then 'deal' else 'lead' end); end if;
    if coalesce(p->>'portal', '') <> '' then
      if lower(p->>'portal') !~ '^[a-z0-9][a-z0-9.-]{1,120}\.[a-z]{2,24}$' then raise exception 'Адрес портала Битрикс24 указан неверно' using errcode = '22023'; end if;
      v := v || jsonb_build_object('portal', lower(p->>'portal'));
    end if;
  elsif p_provider = 'moysklad' then
    if p ? 'organization' then v := v || jsonb_build_object('organization', left(coalesce(p->>'organization', ''), 200)); end if;
    if p ? 'agent' then v := v || jsonb_build_object('agent', left(coalesce(p->>'agent', ''), 200)); end if;
    if p ? 'price_type' then v := v || jsonb_build_object('price_type', left(coalesce(p->>'price_type', ''), 100)); end if;
  end if;
  return v;
end $$;

-- Как интеграция выглядит для её владельца: без токена, только маска.
create or replace function gimmi_v151_biz.view(i gimmi_v151_biz.integrations) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', i.id, 'provider', i.provider, 'active', i.active, 'status', i.status, 'config', i.config,
    'has_secret', i.secret_ref is not null or i.secret_enc is not null, 'secret_mask', i.secret_mask, 'secret_set_at', i.secret_set_at,
    'token_expires_at', i.token_expires_at, 'onec_login', i.onec_login, 'last_check_at', i.last_check_at, 'last_error', i.last_error,
    'last_sync_at', i.last_sync_at, 'sync_stats', i.sync_stats,
    'stock', (select count(*) from gimmi_v151_biz.stock s where s.integration_id = i.id),
    'pending', (select count(*) from gimmi_v151_biz.outbox o where o.integration_id = i.id and o.state = 'pending'),
    'failed', (select count(*) from gimmi_v151_biz.outbox o where o.integration_id = i.id and o.state = 'failed'),
    'sent', (select count(*) from gimmi_v151_biz.outbox o where o.integration_id = i.id and o.state = 'done'))
$$;

/* ---------- Клиент: только владелец кабинета (auth.uid() = seller_id). Сотрудники команды продавца сюда не попадают. ---------- */
create or replace function public.gimmi_biz_integrations_v151() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.hochu_account_active_v10() then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  return jsonb_build_object(
    'providers', (select jsonb_agg(jsonb_build_object('provider', p.provider, 'title', p.title, 'enabled', p.enabled) order by p.sort) from gimmi_v151_biz.providers p),
    'items', coalesce((select jsonb_agg(gimmi_v151_biz.view(i) order by i.created_at) from gimmi_v151_biz.integrations i where i.seller_id = v_uid), '[]'::jsonb),
    'site_url', 'https://xn--c1akap.xn--p1ai/');
end $$;

create or replace function public.gimmi_biz_integration_v151(p_action text, p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v gimmi_v151_biz.integrations; v_prov text := p_data->>'provider'; v_pass text; v_before bigint;
begin
  if v_uid is null or not public.hochu_account_active_v10() then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  select * into v from gimmi_v151_biz.integrations where seller_id = v_uid and provider = v_prov;
  if p_action = 'events' then
    if v.id is null then return jsonb_build_object('events', '[]'::jsonb); end if;
    v_before := nullif(p_data->>'before', '')::bigint;
    return jsonb_build_object('events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'level', e.level, 'message', e.message) order by e.id desc)
      from (select * from gimmi_v151_biz.events e where e.integration_id = v.id and (v_before is null or e.id < v_before) order by e.id desc limit 30) e), '[]'::jsonb));
  end if;
  if v.id is null then raise exception 'Подключение не найдено' using errcode = 'P0002'; end if;
  if p_action = 'config' then
    update gimmi_v151_biz.integrations set config = config || gimmi_v151_biz.clean_config(v.provider, p_data->'config'), updated_at = now() where id = v.id returning * into v;
    perform gimmi_v151_biz.log(v.id, 'info', 'Настройки сохранены');
  elsif p_action in ('pause', 'resume') then
    update gimmi_v151_biz.integrations set active = (p_action = 'resume'), updated_at = now() where id = v.id returning * into v;
    perform gimmi_v151_biz.log(v.id, 'info', case when p_action = 'pause' then 'Синхронизация на паузе' else 'Синхронизация возобновлена' end);
  elsif p_action = 'forget' then
    perform gimmi_v151_biz.secret_drop(v.id);
    update gimmi_v151_biz.integrations set status = 'off', onec_login = null, onec_hash = null, updated_at = now() where id = v.id returning * into v;
    delete from gimmi_v151_biz.onec_sessions where integration_id = v.id;
    perform gimmi_v151_biz.log(v.id, 'warn', 'Токен удалён. Обмен остановлен');
  elsif p_action = 'delete' then
    perform gimmi_v151_biz.secret_drop(v.id);
    delete from gimmi_v151_biz.integrations where id = v.id;
    return jsonb_build_object('ok', true, 'deleted', true);
  elsif p_action = 'retry' then
    update gimmi_v151_biz.outbox set state = 'pending', attempts = 0, next_at = now(), last_error = '' where integration_id = v.id and state = 'failed';
    perform gimmi_v151_biz.log(v.id, 'info', 'Неотправленные записи поставлены в очередь заново');
  elsif p_action = 'sync' then
    if v.sync_requested_at > now() - interval '10 minutes' then raise exception 'Синхронизация уже запрошена — подожди 10 минут' using errcode = '55000'; end if;
    update gimmi_v151_biz.integrations set sync_requested_at = now() where id = v.id returning * into v;
  elsif p_action = 'onec_credentials' then
    if v.provider <> 'onec' then raise exception 'Только для 1С' using errcode = '22023'; end if;
    if not (select enabled from gimmi_v151_biz.providers where provider = 'onec') then raise exception 'Подключение 1С пока недоступно' using errcode = '55000'; end if;
    v_pass := encode(extensions.gen_random_bytes(12), 'base64');
    v_pass := translate(v_pass, '+/=', 'xyz');
    update gimmi_v151_biz.integrations set onec_login = coalesce(onec_login, 'g' || encode(extensions.gen_random_bytes(5), 'hex')),
      onec_hash = extensions.crypt(v_pass, extensions.gen_salt('bf', 8)), secret_mask = '••••' || right(v_pass, 3), secret_set_at = now(), updated_at = now()
      where id = v.id returning * into v;
    perform gimmi_v151_biz.log(v.id, 'info', 'Выданы новые логин и пароль для обмена с 1С');
    -- Пароль показывается один раз; в базе — только его хеш.
    return jsonb_build_object('ok', true, 'item', gimmi_v151_biz.view(v), 'login', v.onec_login, 'password', v_pass);
  else
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  return jsonb_build_object('ok', true, 'item', gimmi_v151_biz.view(v));
end $$;

-- Подсказка в форме предложения: что из импортированного ассортимента продавца подходит к желанию. Только своё.
create or replace function public.gimmi_biz_stock_hint_v151(p_request uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_req public.requests; v_words text; v_q tsquery;
begin
  if v_uid is null then return jsonb_build_object('items', '[]'::jsonb); end if;
  if not exists (select 1 from gimmi_v151_biz.integrations i join gimmi_v151_biz.providers p on p.provider = i.provider
                 where i.seller_id = v_uid and p.enabled and i.active and exists (select 1 from gimmi_v151_biz.stock s where s.integration_id = i.id)) then
    return jsonb_build_object('items', '[]'::jsonb, 'has_stock', false);
  end if;
  select * into v_req from public.requests where id = p_request and status = 'open' and not is_hidden and buyer_id <> v_uid;
  if v_req.id is null then return jsonb_build_object('items', '[]'::jsonb, 'has_stock', true); end if;
  v_words := gimi_v148_private.words(v_req.title);
  if v_words = '' then return jsonb_build_object('items', '[]'::jsonb, 'has_stock', true); end if;
  v_q := to_tsquery('russian', replace(v_words, ' & ', ' | '));
  if numnode(v_q) = 0 then return jsonb_build_object('items', '[]'::jsonb, 'has_stock', true); end if;
  return jsonb_build_object('has_stock', true, 'items', coalesce((select jsonb_agg(x) from (
    select s.name, s.article, s.price, s.quantity, p.title as source, i.last_sync_at as synced_at
    from gimmi_v151_biz.stock s join gimmi_v151_biz.integrations i on i.id = s.integration_id join gimmi_v151_biz.providers p on p.provider = i.provider
    where s.seller_id = v_uid and i.active and p.enabled and s.tsv @@ v_q and coalesce(s.quantity, 1) > 0 and coalesce(s.price, 1) > 0
    order by ts_rank_cd(s.tsv, to_tsquery('russian', v_words)) desc, ts_rank_cd(s.tsv, v_q) desc, s.price nulls last limit 3) x), '[]'::jsonb));
end $$;

/* ---------- Данные для выгрузки: минимум. Имя в ГИММИ и ссылка на желание; телефон — только если продавец включил
   передачу, а покупатель сам открыл номер (существующий механизм hochu_phone_v39: phone_contacts.hidden = false). ---------- */
create or replace function gimmi_v151_biz.payload(o gimmi_v151_biz.outbox) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i gimmi_v151_biz.integrations; v_offer public.offers; v_req public.requests; v_deal public.deals; v_name text; v_phone text := ''; v_lead text := '';
begin
  select * into i from gimmi_v151_biz.integrations where id = o.integration_id;
  if o.kind = 'deal' then
    select * into v_deal from public.deals where id = o.ref_id;
    select * into v_offer from public.offers where id = v_deal.offer_id;
    select ext_id into v_lead from gimmi_v151_biz.outbox where integration_id = o.integration_id and kind = 'offer' and ref_id = v_deal.offer_id and state = 'done';
  else
    select * into v_offer from public.offers where id = o.ref_id;
  end if;
  if v_offer.id is null then return null; end if;
  select * into v_req from public.requests where id = v_offer.request_id;
  if v_req.id is null or v_offer.seller_id <> i.seller_id then return null; end if;
  select display_name into v_name from public.profiles where id = v_req.buyer_id;
  if coalesce((i.config->>'send_phone')::boolean, false) and hochu_calls_private.allowed_pair(v_req.buyer_id, i.seller_id) then
    select phone into v_phone from hochu_calls_private.phone_contacts where user_id = v_req.buyer_id and not hidden and phone <> '';
  end if;
  return jsonb_build_object('kind', o.kind, 'outbox_id', o.id, 'ref_id', o.ref_id, 'lead_ext_id', coalesce(v_lead, ''),
    'request_id', v_req.id, 'title', v_req.title, 'category', v_req.category, 'city', v_req.city, 'budget', v_req.budget, 'quantity', v_req.quantity,
    'offer_price', coalesce(v_deal.offer_price, v_offer.price), 'offer_text', left(coalesce(v_deal.offer_description, v_offer.description), 1000),
    'buyer_name', coalesce(nullif(btrim(v_name), ''), 'Покупатель ГИММИ'), 'buyer_phone', coalesce(v_phone, ''),
    'link', 'https://xn--c1akap.xn--p1ai/?wish=' || v_req.id::text, 'created_at', coalesce(v_deal.selected_at, v_offer.created_at));
end $$;

-- Новые отклики и выбор покупателя → очередь. Ошибка здесь не должна мешать самому отклику или сделке.
create or replace function gimmi_v151_biz.enqueue_offer() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    insert into gimmi_v151_biz.outbox(integration_id, kind, ref_id)
    select i.id, 'offer', new.id from gimmi_v151_biz.integrations i join gimmi_v151_biz.providers p on p.provider = i.provider
    where i.seller_id = new.seller_id and p.enabled and i.active and i.status = 'ok' and i.provider in ('amocrm', 'bitrix24')
      and coalesce((i.config->>'export')::boolean, false)
    on conflict (integration_id, kind, ref_id) do nothing;
  exception when others then raise warning 'gimmi biz v151 enqueue_offer: %', sqlerrm;
  end;
  return null;
end $$;
create or replace function gimmi_v151_biz.enqueue_deal() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    insert into gimmi_v151_biz.outbox(integration_id, kind, ref_id)
    select i.id, 'deal', new.id from gimmi_v151_biz.integrations i join gimmi_v151_biz.providers p on p.provider = i.provider
    where i.seller_id = new.seller_id and p.enabled and i.active and i.status = 'ok'
      and ((i.provider in ('amocrm', 'bitrix24') and coalesce((i.config->>'export')::boolean, false))
        or (i.provider in ('moysklad', 'onec') and coalesce((i.config->>'orders')::boolean, false)))
    on conflict (integration_id, kind, ref_id) do nothing;
  exception when others then raise warning 'gimmi biz v151 enqueue_deal: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists gimmi_biz_offer_v151 on public.offers;
create trigger gimmi_biz_offer_v151 after insert on public.offers for each row execute function gimmi_v151_biz.enqueue_offer();
drop trigger if exists gimmi_biz_deal_v151 on public.deals;
create trigger gimmi_biz_deal_v151 after insert on public.deals for each row execute function gimmi_v151_biz.enqueue_deal();

-- Повтор с экспоненциальной задержкой: 1, 4, 16, 64 минуты, ~4 и ~17 часов; после 6 попыток — «не отправлено» (можно повторить вручную).
create or replace function gimmi_v151_biz.backoff(p_attempt integer) returns interval language sql immutable set search_path = '' as $$
  select make_interval(mins => least(power(4, greatest(p_attempt - 1, 0))::integer, 1440))
$$;

/* ---------- Сервер: только Edge Function gimmi-integrations-v151 с сервисным ключом ---------- */
create or replace function public.gimmi_biz_svc_v151(p_action text, p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v gimmi_v151_biz.integrations; v_id uuid := nullif(p_data->>'id', '')::uuid; v_user uuid := nullif(p_data->>'user', '')::uuid;
  v_prov text := p_data->>'provider'; v_run bigint; v_n integer; v_res jsonb; v_cap integer := 50000; v_have integer; v_token text; r gimmi_v151_biz.outbox;
begin
  perform gimmi_v151_biz.service_only();
  if p_action = 'tick_auth' then
    return jsonb_build_object('ok', exists (select 1 from gimmi_v151_biz.settings where tick_token = coalesce(p_data->>'token', '') and char_length(tick_token) >= 32));
  elsif p_action = 'prepare' then
    -- Первое сохранение подключения. Сервис должен быть включён на площадке; аккаунт — активен.
    if v_user is null or not exists (select 1 from auth.users where id = v_user) or exists (select 1 from public.hochu_suspensions where user_id = v_user)
       or exists (select 1 from hochu_deletion_private.markers where user_id = v_user) then
      raise exception 'Аккаунт недоступен' using errcode = '42501';
    end if;
    if not coalesce((select enabled from gimmi_v151_biz.providers where provider = v_prov), false) then raise exception 'Подключение этого сервиса пока недоступно' using errcode = '55000'; end if;
    insert into gimmi_v151_biz.integrations(seller_id, provider, config) values (v_user, v_prov, gimmi_v151_biz.clean_config(v_prov, p_data->'config'))
    on conflict (seller_id, provider) do update set config = gimmi_v151_biz.integrations.config || excluded.config, updated_at = now()
    returning * into v;
    return jsonb_build_object('id', v.id, 'config', v.config);
  elsif p_action = 'get' then
    -- Подключение продавца: для действий из кабинета (проверка, синхронизация).
    select * into v from gimmi_v151_biz.integrations where seller_id = v_user and provider = v_prov;
    if v.id is null then return jsonb_build_object('ok', false); end if;
    return jsonb_build_object('ok', true, 'id', v.id, 'provider', v.provider, 'config', v.config, 'active', v.active, 'status', v.status,
      'enabled', (select enabled from gimmi_v151_biz.providers where provider = v.provider), 'token_expires_at', v.token_expires_at, 'has_secret', v.secret_ref is not null or v.secret_enc is not null);
  elsif p_action = 'sync_claim' then
    -- «Синхронизировать сейчас» не чаще раза в 10 минут на подключение.
    update gimmi_v151_biz.integrations set sync_requested_at = now()
    where seller_id = v_user and provider = v_prov and (sync_requested_at is null or sync_requested_at < now() - interval '10 minutes') returning * into v;
    return jsonb_build_object('ok', v.id is not null);
  elsif p_action = 'secret_put' then
    return jsonb_build_object('mode', gimmi_v151_biz.secret_put(v_id, p_data->>'secret', p_data->>'key', p_data->>'mask'));
  elsif p_action = 'secret_get' then
    return jsonb_build_object('secret', gimmi_v151_biz.secret_get(v_id, p_data->>'key'));
  elsif p_action = 'state' then
    update gimmi_v151_biz.integrations set
      status = coalesce(p_data->>'status', status),
      last_check_at = case when p_data ? 'checked' then now() else last_check_at end,
      last_error = case when p_data ? 'error' then left(coalesce(p_data->>'error', ''), 300) else last_error end,
      config = config || gimmi_v151_biz.clean_config(provider, p_data->'config'),
      token_expires_at = case when p_data ? 'token_expires_at' then nullif(p_data->>'token_expires_at', '')::timestamptz else token_expires_at end,
      updated_at = now()
    where id = v_id returning * into v;
    if p_data ? 'log' then perform gimmi_v151_biz.log(v_id, coalesce(p_data->>'level', 'info'), p_data->>'log'); end if;
    return jsonb_build_object('ok', v.id is not null, 'item', gimmi_v151_biz.view(v));
  elsif p_action = 'log' then
    perform gimmi_v151_biz.log(v_id, coalesce(p_data->>'level', 'info'), p_data->>'message');
    return jsonb_build_object('ok', true);
  elsif p_action = 'stock_begin' then
    select coalesce(max(run_id), 0) + 1 into v_run from gimmi_v151_biz.stock where integration_id = v_id;
    return jsonb_build_object('run', v_run);
  elsif p_action = 'stock_upsert' then
    select * into v from gimmi_v151_biz.integrations where id = v_id;
    select count(*) into v_have from gimmi_v151_biz.stock where integration_id = v_id;
    with src as (
      select distinct on (left(x->>'ext_id', 120)) left(x->>'ext_id', 120) ext_id, left(btrim(x->>'name'), 300) name, left(coalesce(x->>'article', ''), 120) article,
        case when (x->>'price') ~ '^[0-9]+(\.[0-9]+)?$' then round((x->>'price')::numeric, 2) end price,
        case when (x->>'quantity') ~ '^-?[0-9]+(\.[0-9]+)?$' then round((x->>'quantity')::numeric, 3) end quantity
      from jsonb_array_elements(coalesce(p_data->'items', '[]'::jsonb)) x
      where coalesce(x->>'ext_id', '') <> '' and char_length(btrim(coalesce(x->>'name', ''))) between 1 and 300)
    insert into gimmi_v151_biz.stock(integration_id, seller_id, ext_id, name, article, price, quantity, run_id)
    select v_id, v.seller_id, s.ext_id, s.name, s.article, s.price, s.quantity, coalesce((p_data->>'run')::bigint, 0) from src s
    where exists (select 1 from gimmi_v151_biz.stock t where t.integration_id = v_id and t.ext_id = s.ext_id) or v_have < v_cap
    on conflict (integration_id, ext_id) do update set name = excluded.name, article = case when excluded.article <> '' then excluded.article else gimmi_v151_biz.stock.article end,
      price = coalesce(excluded.price, gimmi_v151_biz.stock.price), quantity = coalesce(excluded.quantity, gimmi_v151_biz.stock.quantity),
      run_id = excluded.run_id, updated_at = now();
    get diagnostics v_n = row_count;
    return jsonb_build_object('stored', v_n);
  elsif p_action = 'stock_finish' then
    v_n := 0;
    if coalesce((p_data->>'ok')::boolean, false) and coalesce((p_data->>'full')::boolean, true) then
      delete from gimmi_v151_biz.stock where integration_id = v_id and run_id <> (p_data->>'run')::bigint;
      get diagnostics v_n = row_count;
    end if;
    update gimmi_v151_biz.integrations set last_sync_at = case when (p_data->>'ok')::boolean then now() else last_sync_at end,
      sync_stats = coalesce(p_data->'stats', '{}'::jsonb) || jsonb_build_object('removed', v_n), updated_at = now() where id = v_id;
    perform gimmi_v151_biz.log(v_id, case when (p_data->>'ok')::boolean then 'info' else 'error' end, p_data->>'message');
    return jsonb_build_object('ok', true, 'removed', v_n);
  elsif p_action = 'due' then
    -- Что сделать в фоне: выгрузка из очереди (порция) и плановый импорт остатков.
    return jsonb_build_object(
      'outbox', coalesce((select jsonb_agg(o.id) from (select o.id from gimmi_v151_biz.outbox o join gimmi_v151_biz.integrations i on i.id = o.integration_id
          join gimmi_v151_biz.providers p on p.provider = i.provider
          where o.state = 'pending' and o.next_at <= now() and i.active and i.status = 'ok' and p.enabled and i.provider in ('amocrm', 'bitrix24', 'moysklad')
          order by o.next_at limit least(coalesce((p_data->>'limit')::integer, 20), 50)) o), '[]'::jsonb),
      'imports', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'user', i.seller_id, 'provider', i.provider)) from (select i.* from gimmi_v151_biz.integrations i
          join gimmi_v151_biz.providers p on p.provider = i.provider join gimmi_v151_biz.settings s on true
          where p.enabled and i.active and i.status = 'ok' and i.provider = 'moysklad' and coalesce((i.config->>'import')::boolean, false)
            and (i.last_sync_at is null or i.last_sync_at < now() - s.import_every or i.sync_requested_at > coalesce(i.last_sync_at, '-infinity'))
          order by i.last_sync_at nulls first limit 3) i), '[]'::jsonb));
  elsif p_action = 'outbox_take' then
    -- Берём запись «в работу» на 10 минут (повторный параллельный вызов её не возьмёт).
    update gimmi_v151_biz.outbox o set attempts = o.attempts + 1, next_at = now() + interval '10 minutes'
    where o.id = (p_data->>'outbox')::bigint and o.state = 'pending' and o.next_at <= now() returning * into r;
    if r.id is null then return jsonb_build_object('ok', false); end if;
    select * into v from gimmi_v151_biz.integrations where id = r.integration_id;
    v_res := gimmi_v151_biz.payload(r);
    if v_res is null then
      update gimmi_v151_biz.outbox set state = 'done', done_at = now(), last_error = 'объект удалён' where id = r.id;
      return jsonb_build_object('ok', false, 'skipped', true);
    end if;
    return jsonb_build_object('ok', true, 'id', v.id, 'user', v.seller_id, 'provider', v.provider, 'config', v.config, 'attempt', r.attempts, 'payload', v_res);
  elsif p_action = 'outbox_done' then
    update gimmi_v151_biz.outbox set state = 'done', done_at = now(), ext_id = left(coalesce(p_data->>'ext_id', ''), 100), last_error = ''
    where id = (p_data->>'outbox')::bigint returning integration_id into v_id;
    if v_id is not null then perform gimmi_v151_biz.log(v_id, 'info', p_data->>'message'); end if;
    return jsonb_build_object('ok', v_id is not null);
  elsif p_action = 'outbox_fail' then
    update gimmi_v151_biz.outbox set last_error = left(coalesce(p_data->>'error', ''), 300),
      state = case when coalesce((p_data->>'retry')::boolean, true) and attempts < 6 then 'pending' else 'failed' end,
      next_at = now() + case when (p_data->>'retry_after_ms') ~ '^[0-9]{1,9}$' then greatest(make_interval(secs => (p_data->>'retry_after_ms')::numeric / 1000), gimmi_v151_biz.backoff(attempts)) else gimmi_v151_biz.backoff(attempts) end
    where id = (p_data->>'outbox')::bigint returning * into r;
    if r.id is not null then perform gimmi_v151_biz.log(r.integration_id, case when r.state = 'failed' then 'error' else 'warn' end,
      coalesce(p_data->>'message', 'Не отправлено') || case when r.state = 'failed' then ' — попытки исчерпаны' else ' — повторим позже' end); end if;
    return jsonb_build_object('ok', r.id is not null, 'state', r.state);
  elsif p_action = 'onec_auth' then
    -- Вход 1С: логин/пароль из кабинета (Basic) или кука сессии обмена.
    if coalesce(p_data->>'session', '') <> '' then
      select i.* into v from gimmi_v151_biz.onec_sessions s join gimmi_v151_biz.integrations i on i.id = s.integration_id
      where s.token = p_data->>'session' and s.expires_at > now();
    else
      select * into v from gimmi_v151_biz.integrations where onec_login = p_data->>'login' and onec_hash is not null and onec_hash = extensions.crypt(coalesce(p_data->>'password', ''), onec_hash);
    end if;
    if v.id is null or not v.active or not (select enabled from gimmi_v151_biz.providers where provider = 'onec') then return jsonb_build_object('ok', false); end if;
    v_token := null;
    if coalesce(p_data->>'session', '') = '' then
      delete from gimmi_v151_biz.onec_sessions where expires_at < now();
      v_token := encode(extensions.gen_random_bytes(24), 'hex');
      insert into gimmi_v151_biz.onec_sessions(token, integration_id) values (v_token, v.id);
      update gimmi_v151_biz.integrations set status = 'ok', last_check_at = now(), last_error = '' where id = v.id;
    end if;
    return jsonb_build_object('ok', true, 'id', v.id, 'config', v.config, 'session', v_token);
  elsif p_action = 'onec_file' then
    if (select coalesce(sum(octet_length(data)), 0) from gimmi_v151_biz.onec_files where integration_id = v_id) > 16 * 1024 * 1024 then
      raise exception 'Файл обмена больше 16 МБ' using errcode = '54000';
    end if;
    insert into gimmi_v151_biz.onec_files(integration_id, filename, part, data)
    values (v_id, p_data->>'filename', coalesce((select max(part) + 1 from gimmi_v151_biz.onec_files where integration_id = v_id and filename = p_data->>'filename'), 0), decode(p_data->>'b64', 'base64'));
    return jsonb_build_object('ok', true);
  elsif p_action = 'onec_take' then
    -- Склеенный файл для разбора; после чтения куски удаляются.
    select encode(string_agg(data, ''::bytea order by part), 'base64') into v_token from gimmi_v151_biz.onec_files where integration_id = v_id and filename = p_data->>'filename';
    delete from gimmi_v151_biz.onec_files where integration_id = v_id and filename = p_data->>'filename';
    return jsonb_build_object('b64', coalesce(v_token, ''));
  elsif p_action = 'onec_orders' then
    -- Заказы для 1С (mode=query). Отданные помечаются на час; после mode=success — «выгружено», без подтверждения — отдадим снова.
    v_res := coalesce((select jsonb_agg(gimmi_v151_biz.payload(o) order by o.id) from gimmi_v151_biz.outbox o
      where o.id in (select x.id from gimmi_v151_biz.outbox x where x.integration_id = v_id and x.kind = 'deal' and x.state = 'pending' and x.next_at <= now() order by x.id limit 100)), '[]'::jsonb);
    update gimmi_v151_biz.outbox set next_at = now() + interval '1 hour', attempts = attempts + 1
    where id in (select x.id from gimmi_v151_biz.outbox x where x.integration_id = v_id and x.kind = 'deal' and x.state = 'pending' and x.next_at <= now() order by x.id limit 100);
    return jsonb_build_object('orders', v_res);
  elsif p_action = 'onec_orders_done' then
    update gimmi_v151_biz.outbox set state = 'done', done_at = now() where integration_id = v_id and kind = 'deal' and state = 'pending' and next_at > now();
    get diagnostics v_n = row_count;
    if v_n > 0 then perform gimmi_v151_biz.log(v_id, 'info', '1С забрала заказов: ' || v_n); end if;
    return jsonb_build_object('ok', true, 'n', v_n);
  end if;
  raise exception 'Неизвестное действие' using errcode = '22023';
end $$;

-- Фоновая работа (через диспетчер gimmi_ops_v151): будит Edge Function, только если есть что делать и сервис включён.
create or replace function gimmi_v151_biz.kick() returns void language plpgsql security definer set search_path = '' as $$
declare s gimmi_v151_biz.settings;
begin
  delete from gimmi_v151_biz.events where at < now() - interval '90 days';
  delete from gimmi_v151_biz.onec_sessions where expires_at < now();
  delete from gimmi_v151_biz.onec_files where at < now() - interval '1 day';
  if not exists (select 1 from gimmi_v151_biz.providers where enabled) then return; end if;
  if not exists (select 1 from gimmi_v151_biz.outbox o join gimmi_v151_biz.integrations i on i.id = o.integration_id where o.state = 'pending' and o.next_at <= now() and i.active and i.status = 'ok' and i.provider <> 'onec')
     and not exists (select 1 from gimmi_v151_biz.integrations i, gimmi_v151_biz.settings st where i.provider = 'moysklad' and i.active and i.status = 'ok'
                     and coalesce((i.config->>'import')::boolean, false) and (i.last_sync_at is null or i.last_sync_at < now() - st.import_every or i.sync_requested_at > coalesce(i.last_sync_at, '-infinity'))) then
    return;
  end if;
  select * into s from gimmi_v151_biz.settings;
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null then
    execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 30000)'
      using s.function_url, jsonb_build_object('Content-Type', 'application/json', 'x-gimmi-tick', s.tick_token), '{"action":"tick"}'::jsonb;
  end if;
end $$;

revoke all on all functions in schema gimmi_v151_biz from public, anon, authenticated;
revoke all on function public.gimmi_biz_integrations_v151(), public.gimmi_biz_integration_v151(text, jsonb), public.gimmi_biz_stock_hint_v151(uuid) from public, anon;
grant execute on function public.gimmi_biz_integrations_v151(), public.gimmi_biz_integration_v151(text, jsonb), public.gimmi_biz_stock_hint_v151(uuid) to authenticated;
revoke all on function public.gimmi_biz_svc_v151(text, jsonb) from public, anon, authenticated;
grant execute on function public.gimmi_biz_svc_v151(text, jsonb) to service_role;

/* =====================================================================================================================
   CL-075. Партнёрские комиссии (расширение v148)
   ===================================================================================================================== */
-- Сети — справочник форматов (постбэк, ссылки). Условия и ставки — только из договора с сетью, здесь не выдумываются.
create table if not exists gimmi_v151_biz.networks (
  code text primary key,
  title text not null,
  site text not null default '',
  postback text not null default 'generic' check (postback in ('admitad', 'generic', 'none')),
  note text not null default '',
  sort smallint not null default 0
);
insert into gimmi_v151_biz.networks(code, title, site, postback, note, sort) values
  ('admitad', 'Admitad', 'https://www.admitad.ru/', 'admitad', 'Постбэк веб-мастера: макросы [[[subid]]], [[[admitad_id]]], [[[payment_status]]], [[[payment_sum]]], [[[order_sum]]], [[[currency]]]. Подписи у постбэка нет — секрет в адресе.', 1),
  ('yandex_market', 'Яндекс Маркет — реферальная программа', 'https://yandex.ru/support/market-distr/ru/', 'none', 'Ссылки — через API link/create (clid или place_id, vid, erid). erid обязателен в ссылке. Заказы — отчётом API, постбэка в документации нет.', 2),
  ('ozon', 'Ozon Партнёры', 'https://www.ozon.ru/', 'generic', 'Условия и формат отчётов — в кабинете программы.', 3),
  ('aliexpress', 'AliExpress Portals', 'https://portals.aliexpress.com/', 'generic', 'Доступность для сайтов из России проверить при регистрации.', 4),
  ('wildberries', 'Wildberries', 'https://www.wildberries.ru/', 'generic', 'Наличие программы для сайтов проверить при регистрации.', 5),
  ('cityads', 'CityAds', 'https://cityads.com/', 'generic', 'CPA-сеть; формат постбэка — в кабинете.', 6),
  ('advcake', 'Advcake', 'https://advcake.com/', 'generic', 'CPA-сеть; формат постбэка — в кабинете.', 7),
  ('direct', 'Прямой договор с магазином', '', 'generic', '', 9)
on conflict (code) do nothing;

create table if not exists gimmi_v151_biz.programs (
  id uuid primary key default gen_random_uuid(),
  network text not null references gimmi_v151_biz.networks(code),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  -- Шаблон партнёрской ссылки: {url} — адрес товара (кодируется), {subid} — номер перехода, {erid} — токен маркировки.
  link_template text not null default '' check (link_template = '' or link_template ~ '^https://'),
  subid_param text not null default 'subid' check (subid_param ~ '^[a-z_][a-z0-9_]{0,30}$'),
  erid_in_link boolean not null default false,
  rate_note text not null default '' check (char_length(rate_note) <= 200),    -- ставка справочно, из договора
  enabled boolean not null default false,
  postback_hash text not null default '',                                         -- sha256 секрета постбэка (сам секрет показывается один раз)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Подтверждённые покупки, отмены и возвраты. Без персональных данных: сумма, комиссия, статус, номер перехода.
create table if not exists gimmi_v151_biz.conversions (
  id bigint generated always as identity primary key,
  program_id uuid not null references gimmi_v151_biz.programs(id) on delete cascade,
  external_id text not null check (char_length(external_id) between 1 and 120),
  click_id bigint,
  feed_id uuid,
  status text not null check (status in ('pending', 'approved', 'declined', 'returned')),
  order_sum numeric(14, 2),
  commission numeric(14, 2),
  currency text not null default 'RUB',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (program_id, external_id)
);
create index if not exists conversions_time_v151 on gimmi_v151_biz.conversions(created_at);
create table if not exists gimmi_v151_biz.conversion_events (
  conversion_id bigint not null references gimmi_v151_biz.conversions(id) on delete cascade,
  digest text not null,
  at timestamptz not null default now(),
  status text not null,
  primary key (conversion_id, digest)
);
alter table gimmi_v151_biz.networks enable row level security;
alter table gimmi_v151_biz.programs enable row level security;
alter table gimmi_v151_biz.conversions enable row level security;
alter table gimmi_v151_biz.conversion_events enable row level security;

-- v148: ожидание и свежесть — в настройках; фиды — программа, формат (YML/CSV), разметка колонок CSV, города доставки.
alter table gimi_v148_private.settings add column if not exists wait_hours integer not null default 24 check (wait_hours between 1 and 720);
alter table gimi_v148_private.settings add column if not exists stale_days integer not null default 3 check (stale_days between 1 and 30);
alter table gimi_v148_private.feeds add column if not exists program_id uuid references gimmi_v151_biz.programs(id) on delete set null;
alter table gimi_v148_private.feeds add column if not exists format text not null default 'yml' check (format in ('yml', 'csv'));
alter table gimi_v148_private.feeds add column if not exists csv_map jsonb not null default '{}'::jsonb;
alter table gimi_v148_private.feeds add column if not exists cities text[] not null default '{}';
alter table gimi_v148_private.feeds add column if not exists last_ok_at timestamptz;
alter table gimi_v148_private.items add column if not exists stock integer;
alter table gimi_v148_private.clicks add column if not exists token uuid not null default gen_random_uuid();
alter table gimi_v148_private.clicks add column if not exists program_id uuid;
create unique index if not exists clicks_token_v151 on gimi_v148_private.clicks(token);
create index if not exists feeds_program_v151 on gimi_v148_private.feeds(program_id);
update gimi_v148_private.feeds set last_ok_at = last_import_at where last_ok_at is null and last_import_at is not null and last_status not like 'ошибка%';

-- Фид показывается, только если он включён, у него есть рекламодатель и erid, а его программа (если задана) включена.
create or replace function gimi_v148_private.labelled(f gimi_v148_private.feeds) returns boolean language sql stable set search_path = '' as $$
  select f.enabled and btrim(f.advertiser) <> '' and btrim(f.erid) <> ''
    and (f.program_id is null or exists (select 1 from gimmi_v151_biz.programs p where p.id = f.program_id and p.enabled))
$$;
revoke all on function gimi_v148_private.labelled(gimi_v148_private.feeds) from public, anon, authenticated;

-- Свежесть: товары фида, который давно не обновлялся успешно, не показываются (цена и наличие могли измениться).
create or replace function gimi_v148_private.fresh(f gimi_v148_private.feeds) returns boolean language sql stable set search_path = '' as $$
  select coalesce(f.last_ok_at, f.last_import_at) > now() - make_interval(days => (select stale_days from gimi_v148_private.settings))
$$;
revoke all on function gimi_v148_private.fresh(gimi_v148_private.feeds) from public, anon, authenticated;

create or replace function public.gimi_shops_feeds_v148() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform gimi_v148_private.service_only();
  return jsonb_build_object('feeds', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'url', url, 'shop', shop, 'format', format, 'csv_map', csv_map) order by created_at)
    from gimi_v148_private.feeds where enabled), '[]'::jsonb));
end $$;

create or replace function public.gimi_shops_upsert_v148(p_feed uuid, p_run bigint, p_items jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_set gimi_v148_private.settings; v_left integer; v_new integer := 0; v_upd integer := 0; v_total integer; v_mapped integer;
begin
  perform gimi_v148_private.service_only();
  select * into v_set from gimi_v148_private.settings;
  create temp table if not exists shops_src_v151 (offer_key text, name text, price numeric, picture text, url text, gimi_category text, stock integer) on commit drop;
  truncate shops_src_v151;
  insert into shops_src_v151
  select distinct on (left(i->>'id', 120)) left(i->>'id', 120), left(btrim(i->>'name'), 300), round((i->>'price')::numeric, 2),
         case when coalesce(i->>'picture', '') ~ '^https?://' then left(i->>'picture', 2000) else '' end, left(i->>'url', 2000), m.gimi_category,
         case when coalesce(i->>'stock', '') ~ '^[0-9]{1,9}$' then (i->>'stock')::integer end
  from jsonb_array_elements(p_items) i
  join gimi_v148_private.cat_map(p_feed) m on m.cat_id = i->>'category'
  where coalesce(i->>'id', '') <> '' and char_length(btrim(coalesce(i->>'name', ''))) between 2 and 300
    and coalesce(i->>'url', '') ~ '^https?://' and (i->>'price') ~ '^[0-9]+(\.[0-9]+)?$' and (i->>'price')::numeric between 0.01 and 999999999
    and upper(coalesce(i->>'currency', 'RUB')) in ('RUB', 'RUR')
    and coalesce(i->>'available', 'true') <> 'false' and coalesce(i->>'stock', '1') !~ '^0+$';
  get diagnostics v_mapped = row_count;
  update gimi_v148_private.items t set name = s.name, price = s.price, picture = s.picture, url = s.url, gimi_category = s.gimi_category, stock = s.stock, run_id = p_run, updated_at = now()
  from shops_src_v151 s where t.feed_id = p_feed and t.offer_key = s.offer_key;
  get diagnostics v_upd = row_count;
  select count(*) into v_total from gimi_v148_private.items;
  v_left := greatest(v_set.cap - v_total, 0);
  insert into gimi_v148_private.items(feed_id, offer_key, name, price, picture, url, gimi_category, stock, run_id)
  select p_feed, s.offer_key, s.name, s.price, s.picture, s.url, s.gimi_category, s.stock, p_run from shops_src_v151 s
  where not exists (select 1 from gimi_v148_private.items t where t.feed_id = p_feed and t.offer_key = s.offer_key)
  limit v_left;
  get diagnostics v_new = row_count;
  return jsonb_build_object('stored', v_new + v_upd, 'skipped', jsonb_array_length(p_items) - v_mapped,
    'capped', greatest((select count(*) from shops_src_v151) - v_upd - v_new, 0));
end $$;

create or replace function public.gimi_shops_finish_v148(p_feed uuid, p_run bigint, p_ok boolean, p_status text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_deleted integer := 0;
begin
  perform gimi_v148_private.service_only();
  if p_ok then
    -- Товары, которых нет в свежем фиде (нет в наличии, снят с продажи, категория больше не сопоставлена), удаляются.
    delete from gimi_v148_private.items where feed_id = p_feed and run_id <> p_run;
    get diagnostics v_deleted = row_count;
  end if;
  update gimi_v148_private.feeds set last_import_at = now(), last_ok_at = case when p_ok then now() else last_ok_at end,
    last_status = left(coalesce(p_status, ''), 500) || case when v_deleted > 0 then ', удалено устаревших ' || v_deleted else '' end, updated_at = now()
  where id = p_feed and run_id = p_run;
  return jsonb_build_object('ok', true, 'deleted', v_deleted);
end $$;

-- Подбор: ожидание — из настроек (по умолчанию 24 ч), бюджет — не дороже +10%, город — если фид ограничен городами.
create or replace function gimi_v148_private.match(p_limit integer default 300) returns integer language plpgsql security definer set search_path = '' as $$
declare v_set gimi_v148_private.settings; r record; v_cats text[]; v_words text; v_and tsquery; v_or tsquery; v_stop tsquery; v_n integer; v_done integer := 0;
begin
  select * into v_set from gimi_v148_private.settings;
  delete from gimi_v148_private.clicks where created_at < now() - interval '400 days';
  delete from gimi_v148_private.views where day < current_date - 400;
  if not v_set.enabled then return 0; end if;
  select to_tsquery('russian', string_agg(w, ' | ')) into v_stop
  from (select regexp_replace(lower(s), '[^а-яёa-z0-9]+', '', 'g') w from unnest(v_set.stop_words) s) x where char_length(w) >= 2;
  for r in
    select q.id, q.title, q.category, q.budget, q.city from public.requests q
    left join gimi_v148_private.state s on s.request_id = q.id
    where q.status = 'open' and not coalesce(q.is_hidden, false)
      and q.created_at <= now() - make_interval(hours => v_set.wait_hours) and q.created_at > now() - interval '60 days'
      and (q.expires_at is null or q.expires_at > now())
      and not exists (select 1 from public.offers o where o.request_id = q.id)
      and not coalesce(s.dismissed, false)
      and (s.matched_at is null or s.matched_at < now() - interval '1 day')
    order by s.matched_at nulls first, q.created_at desc
    limit p_limit
  loop
    v_done := v_done + 1;
    delete from gimi_v148_private.picks where request_id = r.id;
    v_words := gimi_v148_private.words(r.title);
    v_cats := array(select k.name from gimi_v148_private.cats k where k.name = r.category or k.parent = r.category
                    or k.name = (select p.parent from gimi_v148_private.cats p where p.name = r.category));
    if v_words <> '' and cardinality(v_cats) > 0 then
      v_and := to_tsquery('russian', v_words);
      v_or := to_tsquery('russian', replace(v_words, ' & ', ' | '));
      if numnode(v_or) > 0 then
        insert into gimi_v148_private.picks(request_id, item_id, rank)
        select r.id, x.id, row_number() over (order by x.ord) from (
          select i.id, row_number() over (order by (i.tsv @@ v_and) desc, ts_rank_cd(i.tsv, v_or) desc,
                 case when coalesce(r.budget, 0) > 0 then abs(i.price - r.budget) else 0 end, i.id) ord
          from gimi_v148_private.items i join gimi_v148_private.feeds f on f.id = i.feed_id
          where gimi_v148_private.labelled(f) and gimi_v148_private.fresh(f) and i.gimi_category = any (v_cats)
            and (coalesce(r.budget, 0) <= 0 or i.price <= r.budget * 1.10)
            and (cardinality(f.cities) = 0 or lower(btrim(coalesce(r.city, ''))) = any (select lower(btrim(c)) from unnest(f.cities) c))
            and coalesce(i.stock, 1) > 0
            and i.tsv @@ v_or and (v_stop is null or not i.tsv @@ v_stop)
          order by 2 limit 6) x;
        get diagnostics v_n = row_count;
        if v_n < v_set.min_cards then delete from gimi_v148_private.picks where request_id = r.id; end if;
      end if;
    end if;
    insert into gimi_v148_private.state(request_id, matched_at) values (r.id, now())
      on conflict (request_id) do update set matched_at = now();
  end loop;
  return v_done;
end $$;
revoke all on function gimi_v148_private.match(integer) from public, anon, authenticated;

create or replace function public.gimi_shops_for_v148(p_request uuid, p_view boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_req public.requests; v_set gimi_v148_private.settings; v_items jsonb; v_n integer;
begin
  if v_uid is null then return jsonb_build_object('show', false); end if;
  select * into v_req from public.requests where id = p_request;
  if v_req.id is null or v_req.buyer_id <> v_uid or v_req.status <> 'open' then return jsonb_build_object('show', false); end if;
  select * into v_set from gimi_v148_private.settings;
  if not v_set.enabled then return jsonb_build_object('show', false); end if;
  if exists (select 1 from gimi_v148_private.state where request_id = p_request and dismissed) then return jsonb_build_object('show', false, 'dismissed', true); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'price', i.price, 'currency', i.currency, 'picture', i.picture,
           'shop', f.shop, 'advertiser', f.advertiser, 'erid', f.erid, 'partner', f.program_id is not null) order by p.rank), '[]'::jsonb), count(*)
    into v_items, v_n
  from gimi_v148_private.picks p join gimi_v148_private.items i on i.id = p.item_id join gimi_v148_private.feeds f on f.id = i.feed_id
  where p.request_id = p_request and gimi_v148_private.labelled(f) and gimi_v148_private.fresh(f) and coalesce(i.stock, 1) > 0;
  if v_n < v_set.min_cards then return jsonb_build_object('show', false); end if;
  if p_view then
    insert into gimi_v148_private.views(day, feed_id, category, n)
    select current_date, i.feed_id, i.gimi_category, 1 from gimi_v148_private.picks p join gimi_v148_private.items i on i.id = p.item_id
    where p.request_id = p_request group by i.feed_id, i.gimi_category
    on conflict (day, feed_id, category) do update set n = gimi_v148_private.views.n + 1;
  end if;
  return jsonb_build_object('show', true, 'items', v_items, 'has_offers', exists (select 1 from public.offers o where o.request_id = p_request));
end $$;

-- Переход: адрес товара из фида, шаблон ссылки программы и номер перехода (subid) — случайный, без данных пользователя.
create or replace function public.gimi_shops_click_v148(p_item bigint, p_request uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_url text; v_param text; v_feed uuid; v_cat text; v_prog gimmi_v151_biz.programs; v_erid text; v_token uuid;
begin
  perform gimi_v148_private.service_only();
  select i.url, f.subid_param, f.id, i.gimi_category, f.erid into v_url, v_param, v_feed, v_cat, v_erid
  from gimi_v148_private.picks p join gimi_v148_private.items i on i.id = p.item_id join gimi_v148_private.feeds f on f.id = i.feed_id
  where p.item_id = p_item and p.request_id = p_request and gimi_v148_private.labelled(f) and i.url ~ '^https?://';
  if v_url is null then return jsonb_build_object('ok', false); end if;
  select pr.* into v_prog from gimi_v148_private.feeds f join gimmi_v151_biz.programs pr on pr.id = f.program_id where f.id = v_feed;
  insert into gimi_v148_private.clicks(item_id, request_id, feed_id, category, program_id) values (p_item, p_request, v_feed, v_cat, v_prog.id) returning token into v_token;
  return jsonb_build_object('ok', true, 'url', v_url, 'param', coalesce(v_prog.subid_param, v_param), 'subid', v_token,
    'template', coalesce(v_prog.link_template, ''), 'erid', case when coalesce(v_prog.erid_in_link, false) then v_erid else '' end);
end $$;

/* ---------- Постбэк конверсии (Edge Function gimmi-partners-v151, сервисный ключ) ----------
   Проверка секрета программы (sha256), идемпотентность: повтор того же постбэка ничего не меняет; статусы только вперёд
   (pending → approved/declined; approved → declined = возврат «returned»). */
create or replace function public.gimmi_partners_postback_v151(p_program uuid, p_key text, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_prog gimmi_v151_biz.programs; v_conv gimmi_v151_biz.conversions; v_status text := p_data->>'status'; v_click gimi_v148_private.clicks; v_digest text; v_new text;
begin
  perform gimmi_v151_biz.service_only();
  select * into v_prog from gimmi_v151_biz.programs where id = p_program;
  if v_prog.id is null or v_prog.postback_hash = '' or coalesce(p_key, '') = ''
     or encode(extensions.digest(p_key, 'sha256'), 'hex') <> v_prog.postback_hash then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_status not in ('pending', 'approved', 'declined', 'returned') or coalesce(p_data->>'external_id', '') !~ '^[A-Za-z0-9_.:-]{1,120}$' then
    return jsonb_build_object('ok', false, 'code', 'bad_request');
  end if;
  if coalesce(p_data->>'subid', '') ~ '^[0-9a-f-]{36}$' then
    select * into v_click from gimi_v148_private.clicks where token = (p_data->>'subid')::uuid;
  end if;
  v_digest := encode(extensions.digest(p_data::text, 'sha256'), 'hex');
  select * into v_conv from gimmi_v151_biz.conversions where program_id = p_program and external_id = p_data->>'external_id' for update;
  if v_conv.id is null then
    insert into gimmi_v151_biz.conversions(program_id, external_id, click_id, feed_id, status, order_sum, commission, currency)
    values (p_program, p_data->>'external_id', v_click.id, v_click.feed_id, v_status,
      nullif(p_data->>'order_sum', '')::numeric, nullif(p_data->>'commission', '')::numeric, left(coalesce(nullif(p_data->>'currency', ''), 'RUB'), 3))
    on conflict (program_id, external_id) do nothing returning * into v_conv;
    if v_conv.id is null then select * into v_conv from gimmi_v151_biz.conversions where program_id = p_program and external_id = p_data->>'external_id'; end if;
    insert into gimmi_v151_biz.conversion_events(conversion_id, digest, status) values (v_conv.id, v_digest, v_conv.status) on conflict do nothing;
    return jsonb_build_object('ok', true, 'id', v_conv.id, 'status', v_conv.status, 'created', true, 'click', v_click.id is not null);
  end if;
  insert into gimmi_v151_biz.conversion_events(conversion_id, digest, status) values (v_conv.id, v_digest, v_status) on conflict do nothing;
  if not found then return jsonb_build_object('ok', true, 'id', v_conv.id, 'status', v_conv.status, 'duplicate', true); end if;
  v_new := case
    when v_conv.status = v_status then v_conv.status
    when v_conv.status = 'pending' then v_status
    when v_conv.status = 'approved' and v_status in ('declined', 'returned') then 'returned'
    else v_conv.status end;  -- из «отклонено»/«возврат» обратно не возвращаемся
  update gimmi_v151_biz.conversions set status = v_new,
    order_sum = coalesce(nullif(p_data->>'order_sum', '')::numeric, order_sum), commission = coalesce(nullif(p_data->>'commission', '')::numeric, commission), updated_at = now()
  where id = v_conv.id;
  return jsonb_build_object('ok', true, 'id', v_conv.id, 'status', v_new, 'changed', v_new <> v_conv.status);
end $$;

/* ---------- Админка партнёров: программы, ожидание, фиды (формат/программа/города), статистика ---------- */
create or replace function public.gimmi_partners_admin_v151(p_action text, p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_owner boolean := public.hochu_is_owner_v11(); v_id uuid; v_secret text; v_days integer; v_net text; v_map jsonb := '{}'::jsonb; k text;
begin
  if (select auth.uid()) is null or not (public.hochu_is_admin() or v_owner) then raise exception 'Нет доступа' using errcode = '42501'; end if;
  if p_action not in ('overview', 'stats') and not v_owner then raise exception 'Настройки меняет владелец площадки' using errcode = '42501'; end if;
  if p_action = 'wait' then
    update gimi_v148_private.settings set wait_hours = least(greatest(coalesce((p_data->>'wait_hours')::integer, wait_hours), 1), 720),
      stale_days = least(greatest(coalesce((p_data->>'stale_days')::integer, stale_days), 1), 30), updated_at = now();
  elsif p_action = 'program_save' then
    v_id := nullif(p_data->>'id', '')::uuid; v_net := coalesce(p_data->>'network', 'direct');
    if not exists (select 1 from gimmi_v151_biz.networks where code = v_net) then raise exception 'Неизвестная сеть' using errcode = '22023'; end if;
    if coalesce(p_data->>'link_template', '') <> '' and (p_data->>'link_template' !~ '^https://[^\s]+$' or p_data->>'link_template' !~ '\{url\}|\{subid\}') then
      raise exception 'Шаблон ссылки: https://… и хотя бы {url} или {subid}' using errcode = '22023';
    end if;
    if v_id is null then
      insert into gimmi_v151_biz.programs(network, title, link_template, subid_param, erid_in_link, rate_note, enabled)
      values (v_net, left(btrim(p_data->>'title'), 120), coalesce(p_data->>'link_template', ''), coalesce(nullif(lower(btrim(p_data->>'subid_param')), ''), 'subid'),
        coalesce((p_data->>'erid_in_link')::boolean, false), left(coalesce(p_data->>'rate_note', ''), 200), coalesce((p_data->>'enabled')::boolean, false))
      returning id into v_id;
    else
      update gimmi_v151_biz.programs set network = v_net, title = left(btrim(p_data->>'title'), 120), link_template = coalesce(p_data->>'link_template', ''),
        subid_param = coalesce(nullif(lower(btrim(p_data->>'subid_param')), ''), 'subid'), erid_in_link = coalesce((p_data->>'erid_in_link')::boolean, false),
        rate_note = left(coalesce(p_data->>'rate_note', ''), 200), enabled = coalesce((p_data->>'enabled')::boolean, enabled), updated_at = now()
      where id = v_id;
      if not found then raise exception 'Программа не найдена' using errcode = 'P0002'; end if;
    end if;
    return jsonb_build_object('ok', true, 'id', v_id);
  elsif p_action = 'program_secret' then
    -- Новый секрет постбэка: показывается один раз, в базе — только sha256.
    v_secret := encode(extensions.gen_random_bytes(24), 'hex');
    update gimmi_v151_biz.programs set postback_hash = encode(extensions.digest(v_secret, 'sha256'), 'hex'), updated_at = now() where id = (p_data->>'id')::uuid;
    if not found then raise exception 'Программа не найдена' using errcode = 'P0002'; end if;
    return jsonb_build_object('ok', true, 'secret', v_secret);
  elsif p_action = 'program_delete' then
    delete from gimmi_v151_biz.programs where id = (p_data->>'id')::uuid;
    return jsonb_build_object('ok', found);
  elsif p_action = 'feed_extra' then
    if p_data ? 'csv_map' then
      foreach k in array array['id', 'name', 'price', 'url', 'picture', 'category', 'available', 'stock', 'currency'] loop
        if coalesce(p_data->'csv_map'->>k, '') <> '' then v_map := v_map || jsonb_build_object(k, left(p_data->'csv_map'->>k, 80)); end if;
      end loop;
      if coalesce(p_data->>'format', '') = 'csv' and not (v_map ? 'id' and v_map ? 'name' and v_map ? 'price' and v_map ? 'url') then
        raise exception 'Для CSV укажи колонки: номер, название, цена, ссылка' using errcode = '22023';
      end if;
    end if;
    update gimi_v148_private.feeds set
      program_id = case when p_data ? 'program_id' then nullif(p_data->>'program_id', '')::uuid else program_id end,
      format = case when p_data->>'format' in ('yml', 'csv') then p_data->>'format' else format end,
      csv_map = case when p_data ? 'csv_map' then v_map else csv_map end,
      cities = case when p_data ? 'cities' then coalesce((select array_agg(distinct btrim(c)) from jsonb_array_elements_text(p_data->'cities') c where char_length(btrim(c)) between 2 and 80), '{}') else cities end,
      updated_at = now()
    where id = (p_data->>'id')::uuid;
    return jsonb_build_object('ok', found);
  elsif p_action = 'stats' then
    v_days := case when (p_data->>'days') = '30' then 30 when (p_data->>'days') = '90' then 90 else 7 end;
    return jsonb_build_object('days', v_days,
      'programs', coalesce((select jsonb_agg(x order by x.clicks desc) from (
        select coalesce(pr.title, 'Без программы') title, pr.id,
          (select count(*) from gimi_v148_private.clicks c where c.program_id is not distinct from pr.id and c.created_at > now() - make_interval(days => v_days)) clicks,
          (select jsonb_object_agg(s.status, jsonb_build_object('n', s.n, 'sum', s.sm, 'commission', s.cm)) from (
             select cv.status, count(*) n, coalesce(sum(cv.order_sum), 0) sm, coalesce(sum(cv.commission), 0) cm from gimmi_v151_biz.conversions cv
             where cv.program_id = pr.id and cv.created_at > now() - make_interval(days => v_days) group by cv.status) s) conversions
        from (select id, title from gimmi_v151_biz.programs union all select null, null) pr) x
        where x.clicks > 0 or x.id is not null), '[]'::jsonb),
      'days_rows', coalesce((select jsonb_agg(x order by x.day desc, x.shop) from (
        select c.created_at::date as day, f.shop, count(*) clicks from gimi_v148_private.clicks c join gimi_v148_private.feeds f on f.id = c.feed_id
        where c.created_at > now() - make_interval(days => v_days) group by 1, 2) x), '[]'::jsonb),
      'totals', (select jsonb_build_object(
          'clicks', (select count(*) from gimi_v148_private.clicks where created_at > now() - make_interval(days => v_days)),
          'pending', coalesce(sum(commission) filter (where status = 'pending'), 0), 'approved', coalesce(sum(commission) filter (where status = 'approved'), 0),
          'declined', count(*) filter (where status = 'declined'), 'returned', count(*) filter (where status = 'returned'), 'n', count(*))
        from gimmi_v151_biz.conversions where created_at > now() - make_interval(days => v_days)));
  elsif p_action = 'providers_save' then
    update gimmi_v151_biz.providers set enabled = coalesce((p_data->'providers'->>provider)::boolean, enabled) where p_data->'providers' ? provider;
  elsif p_action <> 'overview' then raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  return jsonb_build_object('can_save', v_owner,
    'wait_hours', (select wait_hours from gimi_v148_private.settings), 'stale_days', (select stale_days from gimi_v148_private.settings),
    'enabled', (select enabled from gimi_v148_private.settings),
    'networks', (select jsonb_agg(to_jsonb(n) order by n.sort) from gimmi_v151_biz.networks n),
    'programs', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'network', p.network, 'title', p.title, 'link_template', p.link_template, 'subid_param', p.subid_param,
        'erid_in_link', p.erid_in_link, 'rate_note', p.rate_note, 'enabled', p.enabled, 'has_secret', p.postback_hash <> '',
        'feeds', (select count(*) from gimi_v148_private.feeds f where f.program_id = p.id)) order by p.created_at) from gimmi_v151_biz.programs p), '[]'::jsonb),
    'feeds', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'shop', f.shop, 'program_id', f.program_id, 'format', f.format, 'csv_map', f.csv_map, 'cities', to_jsonb(f.cities),
        'labelled', gimi_v148_private.labelled(f), 'fresh', coalesce(gimi_v148_private.fresh(f), false), 'last_ok_at', f.last_ok_at) order by f.created_at) from gimi_v148_private.feeds f), '[]'::jsonb),
    'providers', (select jsonb_agg(jsonb_build_object('provider', provider, 'title', title, 'enabled', enabled, 'connected', (select count(*) from gimmi_v151_biz.integrations i where i.provider = p.provider and i.status = 'ok')) order by sort) from gimmi_v151_biz.providers p));
end $$;

revoke all on function gimi_v148_private.match(integer) from public, anon, authenticated;
revoke all on function public.gimmi_partners_postback_v151(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.gimmi_partners_postback_v151(uuid, text, jsonb) to service_role;
revoke all on function public.gimmi_partners_admin_v151(text, jsonb) from public, anon;
grant execute on function public.gimmi_partners_admin_v151(text, jsonb) to authenticated;
revoke all on function public.gimi_shops_feeds_v148(), public.gimi_shops_upsert_v148(uuid, bigint, jsonb), public.gimi_shops_finish_v148(uuid, bigint, boolean, text), public.gimi_shops_click_v148(bigint, uuid) from public, anon, authenticated;
grant execute on function public.gimi_shops_feeds_v148(), public.gimi_shops_upsert_v148(uuid, bigint, jsonb), public.gimi_shops_finish_v148(uuid, bigint, boolean, text), public.gimi_shops_click_v148(bigint, uuid) to service_role;
revoke all on function public.gimi_shops_for_v148(uuid, boolean) from public, anon;
grant execute on function public.gimi_shops_for_v148(uuid, boolean) to authenticated;
revoke all on all functions in schema gimmi_v151_biz from public, anon, authenticated;

-- Фоновая задача — через диспетчер gimmi_ops_v151 (без новой задачи pg_cron). Пока диспетчера нет — не регистрируется.
do $$ begin
  if to_regclass('gimmi_ops_v151.tasks') is not null then
    insert into gimmi_ops_v151.tasks(name, fn, every, priority) values ('gimmi-biz-integrations-v151', 'gimmi_v151_biz.kick()', interval '10 minutes', 50)
    on conflict (name) do update set fn = excluded.fn, every = excluded.every;
  end if;
end $$;
