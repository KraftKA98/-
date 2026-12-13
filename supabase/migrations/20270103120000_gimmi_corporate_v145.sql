-- Гимми 145: корпоративные желания. Это обычное желание (public.requests) с дополнительными сведениями;
-- модерация, проверка фото, срок жизни, чат, сделка и отзывы работают как раньше.
-- Откат: supabase/rollback/20270103120000_gimmi_corporate_v145.sql

create schema if not exists gimi_v145_private;
revoke all on schema gimi_v145_private from public;
grant usage on schema gimi_v145_private to authenticated;

create table gimi_v145_private.settings (
  key text primary key, value jsonb not null, updated_at timestamptz not null default now());
insert into gimi_v145_private.settings(key, value) values
  ('banner_until', '"2026-12-31"'), ('inn_lookup', 'false'), ('min_sum', '{"enabled":false,"amount":300000}')
on conflict do nothing;

create table gimi_v145_private.companies (
  user_id uuid primary key references auth.users(id) on delete cascade,
  inn text not null default '', name text not null default '', contact_name text not null default '', contact_role text not null default '',
  updated_at timestamptz not null default now());

create table gimi_v145_private.seller_b2b (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  vat text not null default 'both' check (vat in ('with', 'without', 'both')),
  updated_at timestamptz not null default now());

create table gimi_v145_private.corp_requests (
  request_id uuid primary key references public.requests(id) on delete cascade,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  quantity integer not null check (quantity between 2 and 1000000),
  budget_mode text not null check (budget_mode in ('unit', 'total')),
  need_by date not null,
  need_invoice boolean not null default false,
  vat text not null default 'any' check (vat in ('with', 'without', 'any')),
  need_upd boolean not null default false,
  need_logo boolean not null default false,
  need_pack boolean not null default false,
  company_name text not null check (char_length(company_name) between 2 and 200),
  hide_company boolean not null default false,
  inn text not null,
  contact_name text not null check (char_length(contact_name) between 2 and 120),
  contact_role text not null default '' check (char_length(contact_role) <= 120),
  files jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
create index corp_requests_buyer_v145 on gimi_v145_private.corp_requests(buyer_id);

create table gimi_v145_private.corp_offers (
  offer_id uuid primary key references public.offers(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  vat text not null check (vat in ('with', 'without')),
  make_days integer check (make_days between 0 and 365),
  delivery_days integer check (delivery_days between 0 and 365),
  sample boolean not null default false,
  logo boolean not null default false,
  logo_price numeric check (logo_price is null or (logo_price >= 0 and logo_price <= 1000000000)),
  pack boolean not null default false,
  comment text not null default '' check (char_length(comment) <= 1000),
  file jsonb,
  updated_at timestamptz not null default now());
create index corp_offers_seller_v145 on gimi_v145_private.corp_offers(seller_id);

create table gimi_v145_private.lookup_hits (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default current_date, hits integer not null default 1,
  primary key (user_id, day));

alter table gimi_v145_private.settings enable row level security;
alter table gimi_v145_private.companies enable row level security;
alter table gimi_v145_private.seller_b2b enable row level security;
alter table gimi_v145_private.corp_requests enable row level security;
alter table gimi_v145_private.corp_offers enable row level security;
alter table gimi_v145_private.lookup_hits enable row level security;
-- Таблицы читаются и меняются только через функции ниже. Политики — на случай прямого доступа: каждый видит только своё.
create policy settings_owner_v145 on gimi_v145_private.settings for select to authenticated using ((select public.hochu_is_owner_v11()));
create policy companies_own_v145 on gimi_v145_private.companies for select to authenticated using (user_id = (select auth.uid()));
create policy seller_b2b_own_v145 on gimi_v145_private.seller_b2b for select to authenticated using (user_id = (select auth.uid()));
create policy corp_requests_own_v145 on gimi_v145_private.corp_requests for select to authenticated using (buyer_id = (select auth.uid()));
create policy corp_offers_own_v145 on gimi_v145_private.corp_offers for select to authenticated using (seller_id = (select auth.uid()));
create policy lookup_hits_own_v145 on gimi_v145_private.lookup_hits for select to authenticated using (user_id = (select auth.uid()));

-- ── Настройки ─────────────────────────────────────────────────────────────
create or replace function public.gimi_corp_settings_v145()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'banner_until', (select value from gimi_v145_private.settings where key = 'banner_until'),
    'inn_lookup', coalesce((select value from gimi_v145_private.settings where key = 'inn_lookup'), 'false'::jsonb),
    'min_sum', coalesce((select value from gimi_v145_private.settings where key = 'min_sum'), '{"enabled":false}'::jsonb));
$$;
revoke all on function public.gimi_corp_settings_v145() from public;
grant execute on function public.gimi_corp_settings_v145() to anon, authenticated;

create or replace function public.gimi_corp_settings_set_v145(p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_until text := p_data ->> 'banner_until'; v_amount numeric := (p_data -> 'min_sum' ->> 'amount')::numeric;
begin
  if not public.hochu_is_owner_v11() then raise exception 'Доступ только владельцу' using errcode = '42501'; end if;
  if p_data ? 'banner_until' then
    if v_until !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Дата — в виде ГГГГ-ММ-ДД' using errcode = '22023'; end if;
    perform v_until::date;
    update gimi_v145_private.settings set value = to_jsonb(v_until), updated_at = now() where key = 'banner_until';
  end if;
  if p_data ? 'inn_lookup' then
    update gimi_v145_private.settings set value = to_jsonb(coalesce((p_data ->> 'inn_lookup')::boolean, false)), updated_at = now() where key = 'inn_lookup';
  end if;
  if p_data ? 'min_sum' then
    if v_amount is null or v_amount < 1 or v_amount > 1000000000 then raise exception 'Сумма — от 1 до 1 000 000 000 ₽' using errcode = '22023'; end if;
    update gimi_v145_private.settings set value = jsonb_build_object('enabled', coalesce((p_data -> 'min_sum' ->> 'enabled')::boolean, false), 'amount', v_amount), updated_at = now() where key = 'min_sum';
  end if;
  return public.gimi_corp_settings_v145();
end $$;
revoke all on function public.gimi_corp_settings_set_v145(jsonb) from public, anon;
grant execute on function public.gimi_corp_settings_set_v145(jsonb) to authenticated;

-- ── Профиль: компания покупателя и отметка продавца «Работаю с юрлицами» ──
create or replace function public.gimi_corp_profile_v145(p_action text default 'get', p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a uuid := auth.uid(); v_vat text := coalesce(p_data ->> 'vat', 'both');
begin
  if a is null or not public.hochu_account_active_v10() then raise exception 'Войдите в доступный аккаунт' using errcode = '42501'; end if;
  if p_action = 'seller_save' then
    if v_vat not in ('with', 'without', 'both') then raise exception 'Выберите вариант НДС' using errcode = '22023'; end if;
    insert into gimi_v145_private.seller_b2b(user_id, enabled, vat) values (a, coalesce((p_data ->> 'enabled')::boolean, false), v_vat)
    on conflict (user_id) do update set enabled = excluded.enabled, vat = excluded.vat, updated_at = now();
  elsif p_action <> 'get' then raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'company', (select jsonb_build_object('inn', c.inn, 'name', c.name, 'contact_name', c.contact_name, 'contact_role', c.contact_role) from gimi_v145_private.companies c where c.user_id = a),
    'seller', coalesce((select jsonb_build_object('enabled', s.enabled, 'vat', s.vat) from gimi_v145_private.seller_b2b s where s.user_id = a), '{"enabled":false,"vat":"both"}'::jsonb));
end $$;
revoke all on function public.gimi_corp_profile_v145(text, jsonb) from public, anon;
grant execute on function public.gimi_corp_profile_v145(text, jsonb) to authenticated;

-- ── Сохранение корпоративных сведений желания (только автор, только открытое желание) ──
create or replace function public.gimi_corp_save_v145(p_request uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a uuid := auth.uid(); r public.requests%rowtype; v_new boolean;
  v_qty integer := (p_data ->> 'quantity')::integer;
  v_mode text := coalesce(p_data ->> 'budget_mode', 'total');
  v_by date := (p_data ->> 'need_by')::date;
  v_vat text := coalesce(p_data ->> 'vat', 'any');
  v_name text := btrim(coalesce(p_data ->> 'company_name', ''));
  v_inn text := btrim(coalesce(p_data ->> 'inn', ''));
  v_contact text := btrim(coalesce(p_data ->> 'contact_name', ''));
  v_role text := btrim(coalesce(p_data ->> 'contact_role', ''));
  v_files jsonb := coalesce(p_data -> 'files', '[]'::jsonb);
  f jsonb; v_clean jsonb := '[]'::jsonb;
begin
  if a is null or not public.hochu_account_active_v10() then raise exception 'Войдите в доступный аккаунт' using errcode = '42501'; end if;
  select * into r from public.requests where id = p_request;
  if not found or r.buyer_id <> a then raise exception 'Желание не найдено' using errcode = '42501'; end if;
  if r.status <> 'open' then raise exception 'Желание уже закрыто' using errcode = 'P0001'; end if;
  if v_qty is null or v_qty < 2 or v_qty > 1000000 then raise exception 'Количество для компании — целое число от 2' using errcode = '22023'; end if;
  if r.quantity > 1 and r.quantity <> v_qty then raise exception 'Количество не совпадает с указанным в желании' using errcode = '22023'; end if;
  if v_mode not in ('unit', 'total') or v_vat not in ('with', 'without', 'any') then raise exception 'Проверьте бюджет и НДС' using errcode = '22023'; end if;
  v_new := not exists(select 1 from gimi_v145_private.corp_requests c where c.request_id = p_request);
  if v_by is null or (v_new and v_by <= (now() at time zone 'Asia/Yekaterinburg')::date) then raise exception 'Дата «к какому числу нужно» — не раньше завтрашнего дня' using errcode = '22023'; end if;
  if char_length(v_name) not between 2 and 200 then raise exception 'Укажите название компании' using errcode = '22023'; end if;
  if not public.hochu_inn_valid_v182(v_inn) then raise exception 'Проверьте ИНН: 10 цифр для организации или 12 для ИП' using errcode = '22023'; end if;
  if char_length(v_contact) not between 2 and 120 or char_length(v_role) > 120 then raise exception 'Укажите контактное лицо' using errcode = '22023'; end if;
  if jsonb_typeof(v_files) <> 'array' or jsonb_array_length(v_files) > 5 then raise exception 'Можно приложить не больше 5 файлов' using errcode = '22023'; end if;
  for f in select * from jsonb_array_elements(v_files) loop
    if coalesce(f ->> 'path', '') !~ ('^' || a::text || '/' || p_request::text || '/[0-9a-f-]{36}\.(pdf|png|jpg|svg)$') then raise exception 'Файл приложен неверно' using errcode = '22023'; end if;
    v_clean := v_clean || jsonb_build_object('path', f ->> 'path', 'name', left(regexp_replace(coalesce(f ->> 'name', 'файл'), '[[:cntrl:]<>"]', '', 'g'), 120));
  end loop;
  insert into gimi_v145_private.corp_requests as c (request_id, buyer_id, quantity, budget_mode, need_by, need_invoice, vat, need_upd, need_logo, need_pack, company_name, hide_company, inn, contact_name, contact_role, files)
  values (p_request, a, v_qty, v_mode, v_by, coalesce((p_data ->> 'need_invoice')::boolean, false), v_vat, coalesce((p_data ->> 'need_upd')::boolean, false),
    coalesce((p_data ->> 'need_logo')::boolean, false), coalesce((p_data ->> 'need_pack')::boolean, false), v_name, coalesce((p_data ->> 'hide_company')::boolean, false), v_inn, v_contact, v_role, v_clean)
  on conflict (request_id) do update set quantity = excluded.quantity, budget_mode = excluded.budget_mode, need_by = excluded.need_by, need_invoice = excluded.need_invoice,
    vat = excluded.vat, need_upd = excluded.need_upd, need_logo = excluded.need_logo, need_pack = excluded.need_pack, company_name = excluded.company_name,
    hide_company = excluded.hide_company, inn = excluded.inn, contact_name = excluded.contact_name, contact_role = excluded.contact_role, files = excluded.files, updated_at = now();
  insert into gimi_v145_private.companies(user_id, inn, name, contact_name, contact_role) values (a, v_inn, v_name, v_contact, v_role)
  on conflict (user_id) do update set inn = excluded.inn, name = excluded.name, contact_name = excluded.contact_name, contact_role = excluded.contact_role, updated_at = now();
  -- Первое сохранение: отдельное уведомление продавцам, которые работают с юрлицами и подписаны на эту категорию и город.
  if v_new and not r.is_hidden then
    insert into public.notifications(recipient_id, request_id, title, body)
    select distinct s.seller_id, r.id, '🏢 Корпоративный заказ', 'Компания ищет: «' || left(r.title, 70) || '», ' || v_qty || ' шт., ' || left(r.city, 60) || '. Нужно к ' || to_char(v_by, 'DD.MM')
    from public.seller_subscriptions s join gimi_v145_private.seller_b2b b on b.user_id = s.seller_id and b.enabled
    where s.enabled and s.category = r.category and s.seller_id <> a
      and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))
      and (v_vat = 'any' or b.vat = 'both' or b.vat = v_vat)
    order by s.seller_id limit 250;
  end if;
  return jsonb_build_object('saved', true, 'new', v_new);
end $$;
revoke all on function public.gimi_corp_save_v145(uuid, jsonb) from public, anon;
grant execute on function public.gimi_corp_save_v145(uuid, jsonb) to authenticated;

-- ── Что видно о корпоративных желаниях. ИНН, контакт и вложения — только автору и откликнувшимся продавцам. ──
create or replace function public.gimi_corp_list_v145(p_ids uuid[] default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j), '[]'::jsonb) from (
    select jsonb_build_object('id', c.request_id, 'quantity', c.quantity, 'budget_mode', c.budget_mode, 'need_by', c.need_by,
        'need_invoice', c.need_invoice, 'vat', c.vat, 'need_upd', c.need_upd, 'need_logo', c.need_logo, 'need_pack', c.need_pack,
        'company', case when p.full_access or not c.hide_company then c.company_name end, 'company_hidden', c.hide_company and not p.full_access)
      || case when p.full_access then jsonb_build_object('inn', c.inn, 'contact_name', c.contact_name, 'contact_role', c.contact_role, 'files', c.files, 'full', true, 'mine', c.buyer_id = (select auth.uid())) else '{}'::jsonb end j
    from gimi_v145_private.corp_requests c
    join public.requests r on r.id = c.request_id
    cross join lateral (select (select auth.uid()) is not null and (c.buyer_id = (select auth.uid())
        or exists(select 1 from public.offers o where o.request_id = c.request_id and o.seller_id = (select auth.uid()))) as full_access) p
    where (not r.is_hidden or r.buyer_id = (select auth.uid()))
      and case when p_ids is null then r.status = 'open' and (r.expires_at is null or r.expires_at > now()) else c.request_id = any (p_ids[1:300]) end
    order by r.created_at desc limit 2000) x;
$$;
revoke all on function public.gimi_corp_list_v145(uuid[]) from public;
grant execute on function public.gimi_corp_list_v145(uuid[]) to anon, authenticated;

-- ── Расширенные условия отклика на корпоративное желание ──
create or replace function public.gimi_corp_offer_save_v145(p_offer uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a uuid := auth.uid(); o public.offers%rowtype; v_vat text := p_data ->> 'vat'; v_file jsonb := p_data -> 'file'; v_logo boolean := coalesce((p_data ->> 'logo')::boolean, false);
begin
  if a is null or not public.hochu_account_active_v10() then raise exception 'Войдите в доступный аккаунт' using errcode = '42501'; end if;
  select * into o from public.offers where id = p_offer;
  if not found or o.seller_id <> a then raise exception 'Предложение не найдено' using errcode = '42501'; end if;
  if not exists(select 1 from gimi_v145_private.corp_requests c where c.request_id = o.request_id) then raise exception 'Это не корпоративный заказ' using errcode = '22023'; end if;
  if v_vat is null or v_vat not in ('with', 'without') then raise exception 'Укажите, с НДС или без' using errcode = '22023'; end if;
  if v_file is not null and jsonb_typeof(v_file) <> 'null' then
    if coalesce(v_file ->> 'path', '') !~ ('^' || a::text || '/' || o.request_id::text || '/[0-9a-f-]{36}\.pdf$') then raise exception 'Коммерческое предложение — файл PDF' using errcode = '22023'; end if;
    v_file := jsonb_build_object('path', v_file ->> 'path', 'name', left(regexp_replace(coalesce(v_file ->> 'name', 'КП.pdf'), '[[:cntrl:]<>"]', '', 'g'), 120));
  else v_file := null;
  end if;
  insert into gimi_v145_private.corp_offers as c (offer_id, seller_id, vat, make_days, delivery_days, sample, logo, logo_price, pack, comment, file)
  values (p_offer, a, v_vat, (p_data ->> 'make_days')::integer, (p_data ->> 'delivery_days')::integer, coalesce((p_data ->> 'sample')::boolean, false),
    v_logo, case when v_logo then (p_data ->> 'logo_price')::numeric end, coalesce((p_data ->> 'pack')::boolean, false), left(btrim(coalesce(p_data ->> 'comment', '')), 1000), v_file)
  on conflict (offer_id) do update set vat = excluded.vat, make_days = excluded.make_days, delivery_days = excluded.delivery_days, sample = excluded.sample,
    logo = excluded.logo, logo_price = excluded.logo_price, pack = excluded.pack, comment = excluded.comment, file = coalesce(excluded.file, c.file), updated_at = now();
  return jsonb_build_object('saved', true);
end $$;
revoke all on function public.gimi_corp_offer_save_v145(uuid, jsonb) from public, anon;
grant execute on function public.gimi_corp_offer_save_v145(uuid, jsonb) to authenticated;

-- Автор желания видит условия всех откликов, продавец — только своего.
create or replace function public.gimi_corp_offers_v145(p_request uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('offer_id', c.offer_id, 'vat', c.vat, 'make_days', c.make_days, 'delivery_days', c.delivery_days,
      'sample', c.sample, 'logo', c.logo, 'logo_price', c.logo_price, 'pack', c.pack, 'comment', c.comment, 'file', c.file)), '[]'::jsonb)
  from gimi_v145_private.corp_offers c join public.offers o on o.id = c.offer_id join public.requests r on r.id = o.request_id
  where o.request_id = p_request and (select auth.uid()) is not null and (r.buyer_id = (select auth.uid()) or o.seller_id = (select auth.uid()));
$$;
revoke all on function public.gimi_corp_offers_v145(uuid) from public, anon;
grant execute on function public.gimi_corp_offers_v145(uuid) to authenticated;

-- ── Вкладка продавца «Корпоративные заказы»: открытые заказы и мои отклики на них ──
create or replace function public.gimi_corp_feed_v145()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j), '[]'::jsonb) from (
    select jsonb_build_object('id', r.id, 'title', r.title, 'category', r.category, 'city', r.city, 'budget', r.budget, 'created_at', r.created_at,
      'status', r.status, 'quantity', c.quantity, 'need_by', c.need_by, 'vat', c.vat, 'need_logo', c.need_logo, 'need_pack', c.need_pack,
      'match', exists(select 1 from public.seller_subscriptions s where s.seller_id = (select auth.uid()) and s.enabled and s.category = r.category
                      and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))),
      'offer', (select jsonb_build_object('id', o.id, 'price', o.price, 'chosen', exists(select 1 from public.deals d where d.offer_id = o.id),
                  'lost', exists(select 1 from public.deals d where d.request_id = r.id and d.offer_id <> o.id))
                from public.offers o where o.request_id = r.id and o.seller_id = (select auth.uid()) limit 1)) j
    from gimi_v145_private.corp_requests c join public.requests r on r.id = c.request_id
    where (select auth.uid()) is not null and not r.is_hidden and r.buyer_id <> (select auth.uid())
      and ((r.status = 'open' and (r.expires_at is null or r.expires_at > now()))
           or exists(select 1 from public.offers o where o.request_id = r.id and o.seller_id = (select auth.uid())))
    order by r.created_at desc limit 200) x;
$$;
revoke all on function public.gimi_corp_feed_v145() from public, anon;
grant execute on function public.gimi_corp_feed_v145() to authenticated;

-- ── Ограничение по сумме (по умолчанию выключено): на крупные корпоративные заказы откликаются
--    только проверенные продавцы и продавцы с действующим тарифом. ──
create or replace function gimi_v145_private.offer_min_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_budget numeric;
begin
  select value into v from gimi_v145_private.settings where key = 'min_sum';
  if not coalesce((v ->> 'enabled')::boolean, false) then return new; end if;
  select r.budget into v_budget from public.requests r join gimi_v145_private.corp_requests c on c.request_id = r.id where r.id = new.request_id;
  if v_budget is null or v_budget < coalesce((v ->> 'amount')::numeric, 0) then return new; end if;
  if exists(select 1 from public.hochu_business_verifications_v181 b where b.seller_id = new.seller_id and b.status = 'verified')
     or exists(select 1 from public.hochu_pro_entitlements_v19 e where e.seller_id = new.seller_id and e.valid_until > now())
     or exists(select 1 from hochu_social_private.licenses l where l.user_id = new.seller_id and l.valid_until > now()) then return new; end if;
  raise exception 'На крупные корпоративные заказы откликаются проверенные продавцы и продавцы с тарифом. Пройдите проверку компании в профиле или подключите тариф.'
    using errcode = '42501', hint = 'corp_min_sum';
end $$;
revoke all on function gimi_v145_private.offer_min_guard() from public, anon, authenticated;
create trigger c_corp_min_v145 before insert on public.offers for each row execute function gimi_v145_private.offer_min_guard();

-- ── Автозаполнение по ИНН: счётчик обращений (не больше 40 в сутки на пользователя). Вызывает серверная функция под токеном пользователя. ──
create or replace function public.gimi_corp_lookup_hit_v145()
returns boolean language plpgsql security definer set search_path = '' as $$
declare a uuid := auth.uid(); v_hits integer;
begin
  if a is null or not public.hochu_account_active_v10() then raise exception 'Войдите в доступный аккаунт' using errcode = '42501'; end if;
  if not coalesce((select (value)::boolean from gimi_v145_private.settings where key = 'inn_lookup'), false) then return false; end if;
  insert into gimi_v145_private.lookup_hits as h (user_id) values (a)
  on conflict (user_id, day) do update set hits = h.hits + 1 returning hits into v_hits;
  delete from gimi_v145_private.lookup_hits where user_id = a and day < current_date - 7;
  return v_hits <= 40;
end $$;
revoke all on function public.gimi_corp_lookup_hit_v145() from public, anon;
grant execute on function public.gimi_corp_lookup_hit_v145() to authenticated;

-- ── Вложения: техзадание и логотип покупателя, коммерческое предложение продавца ──
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('gimi-corp-files-v145', 'gimi-corp-files-v145', false, 10485760, array['application/pdf', 'image/png', 'image/jpeg', 'image/svg+xml'])
on conflict (id) do nothing;

-- Путь файла: <владелец>/<желание>/<имя>. Читают: владелец; откликнувшийся продавец — файлы автора желания; автор желания — файлы откликнувшихся продавцов.
create or replace function gimi_v145_private.file_access(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$' and (
    split_part(p_name, '/', 1) = (select auth.uid())::text
    or exists(select 1 from public.requests r where r.id::text = split_part(p_name, '/', 2) and (
         (r.buyer_id::text = split_part(p_name, '/', 1) and exists(select 1 from public.offers o where o.request_id = r.id and o.seller_id = (select auth.uid())))
      or (r.buyer_id = (select auth.uid()) and exists(select 1 from public.offers o where o.request_id = r.id and o.seller_id::text = split_part(p_name, '/', 1))))));
$$;
revoke all on function gimi_v145_private.file_access(text) from public, anon;
grant execute on function gimi_v145_private.file_access(text) to authenticated;

create policy gimi_corp_files_insert_v145 on storage.objects for insert to authenticated
  with check (bucket_id = 'gimi-corp-files-v145' and split_part(name, '/', 1) = (select auth.uid())::text and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|svg)$');
create policy gimi_corp_files_read_v145 on storage.objects for select to authenticated
  using (bucket_id = 'gimi-corp-files-v145' and gimi_v145_private.file_access(name));
create policy gimi_corp_files_delete_v145 on storage.objects for delete to authenticated
  using (bucket_id = 'gimi-corp-files-v145' and split_part(name, '/', 1) = (select auth.uid())::text);
