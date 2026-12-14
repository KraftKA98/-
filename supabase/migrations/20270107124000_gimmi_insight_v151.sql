-- ГИММИ 151 (CL-024): аналитика активности желания для его автора и причины «почему не предлагаю» от продавцов.
-- Переиспользуется то, что уже учитывается:
--   * hochu_guidance_private.seller_views — открытия желания продавцами (hochu_outcomes_v33 'seen');
--   * hochu_social_private.favorites — сохранённые желания;
--   * hochu_questions_private.questions — вопросы к желанию; public.offers — предложения;
--   * gimi_v143_private.wish_views — обезличенный счётчик всех открытий, включая гостей (показывается отдельно, не как «продавцы»).
-- Новое: события «показ карточки», «открытие» (для всех вошедших, не только продавцов с предложениями) и «интерес»
-- (нажал «Предложить» / сохранил) — по одному на пару (желание, пользователь, вид) — и причины отказа (одна на пару).
-- Автор видит только агрегаты; кто отказался — не видит никогда; при числе причин меньше 2 — без разбивки.
create schema if not exists gimmi_v151_insight;
revoke all on schema gimmi_v151_insight from public, anon, authenticated;

create table if not exists gimmi_v151_insight.events (
  request_id uuid not null references public.requests(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('impression', 'open', 'interest')),
  created_at timestamptz not null default now(),
  primary key (request_id, kind, user_id)
);
create index if not exists events_user_v151 on gimmi_v151_insight.events (user_id, created_at);

create table if not exists gimmi_v151_insight.declines (
  request_id uuid not null references public.requests(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('budget', 'absent', 'info', 'location', 'terms', 'other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (request_id, seller_id)
);
create index if not exists declines_seller_v151 on gimmi_v151_insight.declines (seller_id, updated_at);

alter table gimmi_v151_insight.events enable row level security;
alter table gimmi_v151_insight.declines enable row level security;
drop policy if exists deny_clients on gimmi_v151_insight.events;
create policy deny_clients on gimmi_v151_insight.events as permissive for all to anon, authenticated using (false) with check (false);
drop policy if exists deny_clients on gimmi_v151_insight.declines;
create policy deny_clients on gimmi_v151_insight.declines as permissive for all to anon, authenticated using (false) with check (false);

-- Желание доступно для учёта действий пользователя a: открыто, не скрыто, не истекло, a — не автор, пара не заблокирована.
create or replace function gimmi_v151_insight.trackable(p_request uuid, a uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.requests r
  where r.id = p_request and r.status = 'open' and not r.is_hidden and r.buyer_id <> a
    and (r.expires_at is null or r.expires_at > now())
    and hochu_calls_private.allowed_pair(a, r.buyer_id)) $$;

-- Учёт одного события. Возвращает true, если событие засчитано впервые.
create or replace function gimmi_v151_insight.track(p_request uuid, p_kind text, a uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  if not gimmi_v151_insight.trackable(p_request, a) then return false; end if;
  if exists (select 1 from gimmi_v151_insight.events where request_id = p_request and kind = p_kind and user_id = a) then return false; end if;
  -- Лимит частоты: не больше 600 новых событий за час на пользователя (защита от перебора желаний скриптом).
  select count(*) into n from gimmi_v151_insight.events where user_id = a and created_at > now() - interval '1 hour';
  if n >= 600 then return false; end if;
  insert into gimmi_v151_insight.events (request_id, user_id, kind) values (p_request, a, p_kind) on conflict do nothing;
  return found;
end $$;

create or replace function public.gimmi_wish_track_v151(p_request uuid, p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare a uuid := auth.uid();
begin
  if p_kind is null or p_kind not in ('impression', 'open', 'interest') then raise exception 'Неизвестное событие' using errcode = '22023'; end if;
  -- Гости не учитываются (их обезличенные открытия считает gimi_wish_view_v143).
  if a is null or not public.hochu_account_active_v10() then return jsonb_build_object('counted', false); end if;
  return jsonb_build_object('counted', gimmi_v151_insight.track(p_request, p_kind, a));
end $$;

-- Пакетный учёт показов карточек в ленте (до 50 за вызов).
create or replace function public.gimmi_wish_track_many_v151(p_ids uuid[], p_kind text default 'impression')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare a uuid := auth.uid(); v uuid; n integer := 0;
begin
  if p_kind is null or p_kind not in ('impression', 'open', 'interest') then raise exception 'Неизвестное событие' using errcode = '22023'; end if;
  if a is null or not public.hochu_account_active_v10() then return jsonb_build_object('counted', 0); end if;
  for v in select distinct x from unnest((coalesce(p_ids, '{}'::uuid[]))[1:50]) x where x is not null loop
    if gimmi_v151_insight.track(v, p_kind, a) then n := n + 1; end if;
  end loop;
  return jsonb_build_object('counted', n);
end $$;

-- Причина отсутствия отклика. p_reason: null — только узнать свою текущую причину; 'none' — убрать; иначе — поставить/заменить.
create or replace function public.gimmi_wish_decline_v151(p_request uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare a uuid := auth.uid(); n integer; cur text;
begin
  if a is null or not public.hochu_account_active_v10() then raise exception 'Войди в доступный аккаунт' using errcode = '42501'; end if;
  if p_reason is not null and p_reason not in ('budget', 'absent', 'info', 'location', 'terms', 'other', 'none') then
    raise exception 'Неизвестная причина' using errcode = '22023';
  end if;
  if p_reason is null then
    select reason into cur from gimmi_v151_insight.declines where request_id = p_request and seller_id = a;
    return jsonb_build_object('reason', cur, 'available', gimmi_v151_insight.trackable(p_request, a)
      and not exists (select 1 from public.offers o where o.request_id = p_request and o.seller_id = a));
  end if;
  if not gimmi_v151_insight.trackable(p_request, a) then raise exception 'Желание недоступно' using errcode = '42501'; end if;
  if exists (select 1 from public.offers o where o.request_id = p_request and o.seller_id = a) then
    raise exception 'Ты уже отправил предложение на это желание' using errcode = '42501';
  end if;
  if p_reason = 'none' then
    delete from gimmi_v151_insight.declines where request_id = p_request and seller_id = a;
    return jsonb_build_object('reason', null, 'available', true);
  end if;
  select count(*) into n from gimmi_v151_insight.declines where seller_id = a and updated_at > now() - interval '1 hour';
  if n >= 60 and not exists (select 1 from gimmi_v151_insight.declines where request_id = p_request and seller_id = a) then
    raise exception 'Слишком много отметок за час. Попробуй позже.' using errcode = '54000';
  end if;
  insert into gimmi_v151_insight.declines (request_id, seller_id, reason) values (p_request, a, p_reason)
  on conflict (request_id, seller_id) do update set reason = excluded.reason, updated_at = now()
    where gimmi_v151_insight.declines.reason is distinct from excluded.reason;
  -- Отметка о причине — тоже знак, что продавец открыл желание.
  perform gimmi_v151_insight.track(p_request, 'open', a);
  return jsonb_build_object('reason', p_reason, 'available', true);
end $$;

-- Воронка и рекомендации для автора желания (и модератора). Только агрегаты.
create or replace function public.gimmi_wish_insight_v151(p_request uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid(); r public.requests;
  v_seen integer; v_opened integer; v_interested integer; v_asked integer; v_offered integer;
  v_total integer; v_by jsonb; v_guests integer; v_age numeric; v_recs jsonb := '[]'::jsonb;
  b integer; i integer; ab integer; l integer; t integer;
begin
  if a is null or not public.hochu_account_active_v10() then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  select * into r from public.requests where id = p_request;
  if not found or (r.buyer_id <> a and not public.hochu_is_admin()) then raise exception 'Статистика доступна только автору желания' using errcode = '42501'; end if;

  with offered as (select distinct o.seller_id u from public.offers o where o.request_id = r.id),
  asked as (select distinct q.author_id u from hochu_questions_private.questions q where q.request_id = r.id and not q.is_hidden),
  interested as (
    select e.user_id u from gimmi_v151_insight.events e where e.request_id = r.id and e.kind = 'interest'
    union select f.user_id from hochu_social_private.favorites f where f.request_id = r.id
    union select u from asked union select u from offered),
  opened as (
    select e.user_id u from gimmi_v151_insight.events e where e.request_id = r.id and e.kind = 'open'
    union select sv.viewer_id from hochu_guidance_private.seller_views sv where sv.request_id = r.id
    union select u from interested),
  seen as (select e.user_id u from gimmi_v151_insight.events e where e.request_id = r.id and e.kind = 'impression' union select u from opened),
  ok as (select s.u from seen s where s.u <> r.buyer_id and hochu_calls_private.allowed_pair(r.buyer_id, s.u))
  select (select count(*) from ok),
         (select count(*) from opened x join ok using (u)),
         (select count(*) from interested x join ok using (u)),
         (select count(*) from asked x join ok using (u)),
         (select count(*) from offered x join ok using (u))
    into v_seen, v_opened, v_interested, v_asked, v_offered;

  -- Причины: только продавцы без предложения на это желание, пара не заблокирована.
  select count(*),
         count(*) filter (where d.reason = 'budget'), count(*) filter (where d.reason = 'info'),
         count(*) filter (where d.reason = 'absent'), count(*) filter (where d.reason = 'location'),
         count(*) filter (where d.reason = 'terms')
    into v_total, b, i, ab, l, t
  from gimmi_v151_insight.declines d
  where d.request_id = r.id and d.seller_id <> r.buyer_id
    and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id = d.seller_id)
    and hochu_calls_private.allowed_pair(r.buyer_id, d.seller_id);
  if v_total >= 2 then
    v_by := jsonb_build_object('budget', b, 'absent', ab, 'info', i, 'location', l, 'terms', t, 'other', v_total - b - ab - i - l - t);
  end if;

  select count(*) into v_guests from gimi_v143_private.wish_views w where w.request_id = r.id;
  v_age := extract(epoch from now() - r.created_at) / 3600;

  /* Рекомендации — только при наличии данных. */
  if v_total >= 2 and b >= 2 then
    v_recs := v_recs || jsonb_build_object('key', 'budget', 'title', 'Пересмотри бюджет',
      'text', 'Продавцов, считающих бюджет ниже рыночного: ' || b || '. Подними бюджет или напиши в описании, что цена обсуждается.');
  end if;
  if v_total >= 2 and i >= 1 then
    v_recs := v_recs || jsonb_build_object('key', 'details', 'title', 'Добавь подробностей',
      'text', case when cardinality(r.image_paths) = 0 then 'Продавцам не хватает информации: добавь фото-пример и характеристики (модель, размер, состояние).'
                   else 'Продавцам не хватает информации: уточни характеристики — модель, размер, состояние, комплектацию.' end);
  end if;
  if v_total >= 2 and ab >= 2 then
    v_recs := v_recs || jsonb_build_object('key', 'absent', 'title', 'Разреши аналоги',
      'text', 'Несколько продавцов сообщили, что такого товара нет. Укажи допустимые альтернативы — другую модель, цвет или б/у.');
  end if;
  if v_total >= 2 and l >= 2 then
    v_recs := v_recs || jsonb_build_object('key', 'location', 'title', 'Расширь географию',
      'text', 'Продавцам не подходит местоположение. Укажи, что готов к доставке или забрать в соседнем районе.');
  end if;
  if v_total >= 2 and t >= 2 then
    v_recs := v_recs || jsonb_build_object('key', 'terms', 'title', 'Проверь условия покупки',
      'text', 'Продавцам не подходят условия. Посмотри сроки, способ оплаты и получения — можно ли их смягчить.');
  end if;
  if v_opened >= 5 and v_offered = 0 and v_age >= 24 then
    v_recs := v_recs || jsonb_build_object('key', 'clarify', 'title', 'Уточни желание',
      'text', 'Желание открыли ' || v_opened || ' продавцов, но предложений пока нет. Уточни описание, бюджет или сроки.');
  end if;
  if v_seen < 5 and v_age >= 48 and r.status = 'open' and not r.is_hidden then
    v_recs := v_recs || jsonb_build_object('key', 'reach', 'title', 'Мало показов',
      'text', 'За ' || floor(v_age / 24)::integer || ' дн. желание увидели меньше 5 продавцов. Проверь категорию, укажи соседние города или поделись ссылкой.');
  end if;

  return jsonb_build_object('request_id', r.id,
    'stages', jsonb_build_object('seen', v_seen, 'opened', v_opened, 'interested', v_interested, 'asked', v_asked, 'offered', v_offered),
    'declines', jsonb_build_object('total', v_total, 'by', v_by),
    'visitors', v_guests, 'recommendations', v_recs, 'computed_at', now());
end $$;

revoke all on function gimmi_v151_insight.trackable(uuid, uuid) from public, anon, authenticated;
revoke all on function gimmi_v151_insight.track(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.gimmi_wish_track_v151(uuid, text) from public, anon;
revoke all on function public.gimmi_wish_track_many_v151(uuid[], text) from public, anon;
revoke all on function public.gimmi_wish_decline_v151(uuid, text) from public, anon;
revoke all on function public.gimmi_wish_insight_v151(uuid) from public, anon;
grant execute on function public.gimmi_wish_track_v151(uuid, text) to authenticated;
grant execute on function public.gimmi_wish_track_many_v151(uuid[], text) to authenticated;
grant execute on function public.gimmi_wish_decline_v151(uuid, text) to authenticated;
grant execute on function public.gimmi_wish_insight_v151(uuid) to authenticated;
