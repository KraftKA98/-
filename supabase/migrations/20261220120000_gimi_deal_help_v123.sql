-- Гими 123 — «Помощь по сделке»: обращение в поддержку, связанное со сделкой.
-- Используется существующая очередь поддержки (hochu_service_private.tickets / replies / ticket_events,
-- функция hochu_service_v30): тот же счётчик номеров «Гими-00000», те же статусы, ответы, уведомления
-- администрации и автору, те же ограничения частоты (до 5 обращений за сутки, 3 в минуту и 5 в час на вставку).
-- Новое обращение создаётся тем же серверным действием ticket_create — параллельной очереди нет.
-- Здесь добавляется только связь обращения со сделкой и тема:
--   • сервер сам проверяет участие (покупатель, продавец, назначенный сотрудник магазина v120 — пока назначение
--     действует) и сам берёт из базы номер, название и этап сделки; от клиента принимаются только идентификатор
--     сделки, тема, текст и версия сайта;
--   • у пользователя по одной сделке одновременно может быть только одно открытое обращение (уникальный индекс);
--     повтор запроса, двойное нажатие и одновременные запросы возвращают уже созданное обращение;
--   • переписка, документы, телефон и платёжные сведения к обращению не прикладываются.
-- Существующие таблицы очереди не меняются: связь лежит в отдельной закрытой таблице. На таблицу обращений
-- добавляется один триггер, который поддерживает отметку «обращение открыто» при смене статуса.
-- Зависимости (есть на рабочем проекте): hochu_service_private.api/tickets, public.deals, public.requests,
-- hochu_workspace_private.flow, public.hochu_is_admin, public.hochu_account_active_v10,
-- hochu_deletion_private.allowed, gimi_v120_private.assigned (если v120 откатят — сотрудники просто не получат доступ).
-- Откат: supabase/rollback/20261220120000_gimi_deal_help_v123_rollback.sql

create schema if not exists gimi_v123_private;
revoke all on schema gimi_v123_private from public, anon, authenticated;

-- ───────────────────────── Таблица связи ─────────────────────────

create table gimi_v123_private.deal_tickets (
  ticket_id uuid primary key references hochu_service_private.tickets(id) on delete cascade,
  owner_id uuid not null,
  deal_id uuid references public.deals(id) on delete set null,
  deal_ref text not null check (char_length(deal_ref) between 1 and 16),
  topic text not null check (topic in ('terms', 'delivery', 'mismatch', 'person', 'technical', 'other')),
  role text not null check (role in ('buyer', 'seller', 'employee')),
  shop_name text check (shop_name is null or char_length(shop_name) <= 80),
  title text not null check (char_length(title) <= 200),
  stage text not null check (char_length(stage) <= 40),
  site_version text not null default '' check (char_length(site_version) <= 80),
  is_open boolean not null default true,
  created_at timestamptz not null default clock_timestamp()
);
-- Одно открытое обращение пользователя по одной сделке.
create unique index deal_tickets_open_v123 on gimi_v123_private.deal_tickets (owner_id, deal_id) where is_open;
create index deal_tickets_deal_v123 on gimi_v123_private.deal_tickets (deal_id);

alter table gimi_v123_private.deal_tickets enable row level security;
revoke all on all tables in schema gimi_v123_private from public, anon, authenticated;

-- ───────────────────────── Вспомогательные функции ─────────────────────────

create or replace function gimi_v123_private.as_uuid(p_text text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  if p_text is null or p_text !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then return null; end if;
  return p_text::uuid;
end $$;

create or replace function gimi_v123_private.topic_title(p_topic text)
returns text language sql immutable set search_path = '' as $$
  select case p_topic
    when 'terms' then 'Проблема с условиями'
    when 'delivery' then 'Доставка или получение'
    when 'mismatch' then 'Товар или работа не соответствует договорённостям'
    when 'person' then 'Проблема с участником'
    when 'technical' then 'Техническая ошибка'
    when 'other' then 'Другое' end
$$;

-- Короткий номер сделки для людей: первые 8 знаков идентификатора.
create or replace function gimi_v123_private.deal_ref(p_deal uuid)
returns text language sql immutable set search_path = '' as $$
  select upper(left(replace(p_deal::text, '-', ''), 8))
$$;

create or replace function gimi_v123_private.ticket_label(p_number bigint)
returns text language sql immutable set search_path = '' as $$
  select 'Гими-' || lpad(p_number::text, 5, '0')
$$;

-- Что пользователь вправе знать о сделке: участник (покупатель, продавец) или назначенный сотрудник магазина,
-- пока назначение действует. Для остальных — null. Цена, условия, контакты и переписка сюда не входят.
create or replace function gimi_v123_private.deal_view(p_deal uuid, p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d record;
  v_role text;
  v_shop text;
  v_assignment bigint;
  v_shop_id uuid;
begin
  if p_deal is null or p_uid is null then return null; end if;
  select x.id, x.buyer_id, x.seller_id, x.status, r.title,
         coalesce(f.stage, case when x.status in ('completed', 'cancelled') then x.status else 'selected' end) as stage
    into d
    from public.deals x join public.requests r on r.id = x.request_id
    left join hochu_workspace_private.flow f on f.deal_id = x.id
   where x.id = p_deal;
  if not found then return null; end if;
  if p_uid = d.buyer_id then v_role := 'buyer';
  elsif p_uid = d.seller_id then v_role := 'seller';
  elsif to_regprocedure('gimi_v120_private.assigned(uuid,uuid)') is not null then
    execute 'select (a).id, (a).shop_id from (select gimi_v120_private.assigned($1, $2) as a) q' into v_assignment, v_shop_id using p_deal, p_uid;
    if v_assignment is not null then
      v_role := 'employee';
      select s.name into v_shop from hochu_growth_private.shops s where s.id = v_shop_id;
    end if;
  end if;
  if v_role is null then return null; end if;
  return jsonb_build_object('id', d.id, 'ref', gimi_v123_private.deal_ref(d.id), 'title', left(d.title, 200),
    'stage', d.stage, 'status', d.status, 'role', v_role, 'shop_name', v_shop);
end $$;

-- Краткие сведения об обращении для автора.
create or replace function gimi_v123_private.ticket_brief(p_ticket uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'number', t.number, 'status', t.status, 'topic', x.topic,
           'topic_title', gimi_v123_private.topic_title(x.topic), 'created_at', t.created_at, 'updated_at', t.updated_at)
    from gimi_v123_private.deal_tickets x join hochu_service_private.tickets t on t.id = x.ticket_id
   where x.ticket_id = p_ticket
$$;

-- Смена статуса обращения: поддерживаем отметку «открыто». Открытыми считаются «Новое», «В работе», «Ждём ответа».
-- Повторно открыть старое обращение, пока по той же сделке открыто другое, нельзя — понятный отказ вместо дубля.
create or replace function gimi_v123_private.ticket_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_open boolean := new.status in ('new', 'in_progress', 'waiting');
  v_other bigint;
begin
  begin
    update gimi_v123_private.deal_tickets set is_open = v_open where ticket_id = new.id and is_open is distinct from v_open;
  exception when unique_violation then
    select t.number into v_other
      from gimi_v123_private.deal_tickets mine
      join gimi_v123_private.deal_tickets x on x.owner_id = mine.owner_id and x.deal_id = mine.deal_id and x.is_open and x.ticket_id <> mine.ticket_id
      join hochu_service_private.tickets t on t.id = x.ticket_id
     where mine.ticket_id = new.id limit 1;
    raise exception 'По этой сделке уже открыто обращение %. Продолжите в нём', coalesce(gimi_v123_private.ticket_label(v_other), 'поддержки')
      using errcode = 'P0001';
  end;
  return null;
end $$;

revoke all on all functions in schema gimi_v123_private from public, anon, authenticated;

drop trigger if exists zz_deal_help_status_v123 on hochu_service_private.tickets;
create trigger zz_deal_help_status_v123 after update of status on hochu_service_private.tickets
  for each row when (old.status is distinct from new.status) execute function gimi_v123_private.ticket_status();

-- ───────────────────────── Функция для сайта ─────────────────────────

create or replace function public.gimi_deal_help_v123(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_data jsonb := coalesce(p_data, '{}'::jsonb);
  v_staff boolean;
  v_deal uuid;
  v_id uuid;
  v_view jsonb;
  v_now jsonb;
  v_topic text;
  v_body text;
  v_version text;
  x gimi_v123_private.deal_tickets%rowtype;
  v_stage_now text;
  v_deal_status text;
  v_buyer_name text;
  v_seller_name text;
begin
  if v_uid is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if not hochu_deletion_private.allowed() then raise exception 'Аккаунт удаляется или удалён' using errcode = '42501'; end if;
  if jsonb_typeof(v_data) <> 'object' then raise exception 'Некорректные параметры' using errcode = '22023'; end if;
  if p_action is null or p_action not in ('state', 'create', 'ticket', 'labels') then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  v_staff := coalesce(public.hochu_is_admin() and public.hochu_account_active_v10(), false);

  -- ── Сделка глазами пользователя и его открытое обращение по ней ──
  if p_action = 'state' then
    v_deal := gimi_v123_private.as_uuid(v_data->>'deal_id');
    v_view := gimi_v123_private.deal_view(v_deal, v_uid);
    if v_view is null then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
    select * into x from gimi_v123_private.deal_tickets q where q.owner_id = v_uid and q.deal_id = v_deal and q.is_open;
    return jsonb_build_object(
      'deal', v_view,
      'open', case when x.ticket_id is not null then gimi_v123_private.ticket_brief(x.ticket_id) end,
      'topics', (select jsonb_agg(jsonb_build_array(t, gimi_v123_private.topic_title(t)) order by o)
                   from unnest(array['terms', 'delivery', 'mismatch', 'person', 'technical', 'other']) with ordinality as u(t, o)),
      'body_min', 10, 'body_max', 4000);

  -- ── Новое обращение по сделке ──
  elsif p_action = 'create' then
    v_deal := gimi_v123_private.as_uuid(v_data->>'deal_id');
    v_id := gimi_v123_private.as_uuid(v_data->>'id');
    if v_id is null then raise exception 'Не хватает метки обращения. Обновите страницу' using errcode = '22023'; end if;
    -- Та же блокировка, что у обычного создания обращения: запросы одного пользователя выполняются по очереди.
    perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':support', 0));
    v_view := gimi_v123_private.deal_view(v_deal, v_uid);
    if v_view is null then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
    -- Повтор того же запроса (двойное нажатие, потерянный ответ): возвращаем уже созданное обращение.
    select * into x from gimi_v123_private.deal_tickets q where q.ticket_id = v_id;
    if found then
      if x.owner_id <> v_uid or x.deal_id is distinct from v_deal then raise exception 'Обращение недоступно' using errcode = '42501'; end if;
      return jsonb_build_object('created', false, 'repeat', true, 'ticket', gimi_v123_private.ticket_brief(x.ticket_id));
    end if;
    -- По сделке уже есть открытое обращение этого пользователя: показываем его, новое не создаём.
    select * into x from gimi_v123_private.deal_tickets q where q.owner_id = v_uid and q.deal_id = v_deal and q.is_open;
    if found then
      return jsonb_build_object('created', false, 'existing', true, 'ticket', gimi_v123_private.ticket_brief(x.ticket_id));
    end if;
    v_topic := v_data->>'topic';
    if gimi_v123_private.topic_title(v_topic) is null then raise exception 'Выберите тему обращения' using errcode = '22023'; end if;
    v_body := btrim(coalesce(v_data->>'body', ''));
    if char_length(v_body) < 10 or char_length(v_body) > 4000 then
      raise exception 'Опишите, что произошло: от 10 до 4000 символов' using errcode = '22023';
    end if;
    v_version := left(btrim(regexp_replace(coalesce(v_data->>'site_version', ''), '[^0-9A-Za-zА-Яа-яЁё ._:()/-]', '', 'g')), 80);
    if exists (select 1 from hochu_service_private.tickets t where t.id = v_id) then
      raise exception 'Некорректная метка обращения. Обновите страницу' using errcode = '22023';
    end if;
    begin
      -- Обращение создаёт существующее действие очереди поддержки: номер, статус «Новое», первое сообщение,
      -- история статусов, уведомление администрации и ограничения частоты — как у обычного обращения.
      perform hochu_service_private.api('ticket_create', jsonb_build_object(
        'id', v_id, 'category', 'deal', 'body', v_body,
        'subject', 'Сделка ' || (v_view->>'ref') || ' · ' || gimi_v123_private.topic_title(v_topic)));
      insert into gimi_v123_private.deal_tickets (ticket_id, owner_id, deal_id, deal_ref, topic, role, shop_name, title, stage, site_version)
      values (v_id, v_uid, v_deal, v_view->>'ref', v_topic, v_view->>'role', v_view->>'shop_name', v_view->>'title', v_view->>'stage', v_version);
    exception when unique_violation then
      select * into x from gimi_v123_private.deal_tickets q where q.owner_id = v_uid and q.deal_id = v_deal and q.is_open;
      if not found then raise exception 'Не удалось создать обращение. Повторите попытку' using errcode = 'P0001'; end if;
      return jsonb_build_object('created', false, 'existing', true, 'ticket', gimi_v123_private.ticket_brief(x.ticket_id));
    end;
    return jsonb_build_object('created', true, 'ticket', gimi_v123_private.ticket_brief(v_id));

  -- ── Сведения о сделке в обращении: автору и поддержке ──
  elsif p_action = 'ticket' then
    v_id := gimi_v123_private.as_uuid(v_data->>'id');
    select * into x from gimi_v123_private.deal_tickets q where q.ticket_id = v_id;
    -- Не обращение по сделке, чужое или несуществующее — ответ одинаковый.
    if not found or (x.owner_id <> v_uid and not v_staff) then return jsonb_build_object('deal', null); end if;
    if x.deal_id is not null then
      if x.owner_id = v_uid then
        -- Автору текущий этап показывается, только пока у него есть доступ к сделке.
        v_now := gimi_v123_private.deal_view(x.deal_id, v_uid);
        v_stage_now := v_now->>'stage';
      end if;
      if v_staff and x.owner_id <> v_uid then
        select dl.status, coalesce(f.stage, case when dl.status in ('completed', 'cancelled') then dl.status else 'selected' end),
               coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = dl.buyer_id), 'Покупатель'),
               coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = dl.seller_id), 'Продавец')
          into v_deal_status, v_stage_now, v_buyer_name, v_seller_name
          from public.deals dl left join hochu_workspace_private.flow f on f.deal_id = dl.id where dl.id = x.deal_id;
      end if;
    end if;
    return jsonb_build_object('deal', jsonb_build_object(
        'id', x.deal_id, 'ref', x.deal_ref, 'title', x.title, 'topic', x.topic, 'topic_title', gimi_v123_private.topic_title(x.topic),
        'role', x.role, 'shop_name', x.shop_name, 'stage_then', x.stage, 'site_version', x.site_version, 'created_at', x.created_at,
        'stage_now', v_stage_now, 'accessible', v_now is not null, 'removed', x.deal_id is null)
      || case when v_staff and x.owner_id <> v_uid then jsonb_build_object(
           'staff', true,
           'author_name', coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = x.owner_id), 'Пользователь'),
           'buyer_name', v_buyer_name, 'seller_name', v_seller_name, 'deal_status', v_deal_status)
         else '{}'::jsonb end);

  -- ── Подписи к списку обращений: сделка, тема, автор ──
  else
    if jsonb_typeof(v_data->'ids') is distinct from 'array' or jsonb_array_length(v_data->'ids') > 60 then
      raise exception 'До 60 обращений за запрос' using errcode = '22023';
    end if;
    return jsonb_build_object('items', coalesce((
      select jsonb_agg(jsonb_build_object('ticket_id', q.ticket_id, 'ref', q.deal_ref, 'title', q.title, 'topic', q.topic,
               'topic_title', gimi_v123_private.topic_title(q.topic), 'role', q.role, 'shop_name', q.shop_name)
             || case when v_staff and q.owner_id <> v_uid then jsonb_build_object('author_name',
                  coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = q.owner_id), 'Пользователь'))
                else '{}'::jsonb end)
        from gimi_v123_private.deal_tickets q
       where q.ticket_id in (select gimi_v123_private.as_uuid(value) from jsonb_array_elements_text(v_data->'ids'))
         and (q.owner_id = v_uid or v_staff)), '[]'::jsonb));
  end if;
end $$;

revoke all on function public.gimi_deal_help_v123(text, jsonb) from public, anon;
grant execute on function public.gimi_deal_help_v123(text, jsonb) to authenticated;
