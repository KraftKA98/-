-- Гими 120 — ответственный сотрудник магазина по сделке.
-- Владелец магазина (или менеджер, которому владелец дал право назначать) назначает на сделку действующего менеджера
-- команды и при необходимости задачи: переписка, подготовка, выдача заказа. Покупатель видит, кто ведёт его заказ.
-- Сотрудник работает только со своей сделкой и только в пределах задач:
--   переписка  — читает и пишет в диалоге этой сделки (настоящий автор сообщения сохраняется);
--   подготовка — отмечает «готов к передаче» (для услуг — «работа начата»);
--   выдача     — отмечает «передан» (для услуг — «работа выполнена»).
-- Согласование условий, цена, отмена, возвраты, подтверждение получения, отзывы, управление командой и другие сделки
-- сотруднику недоступны. Доступ проверяется на сервере при каждом обращении и прекращается сразу после снятия
-- назначения, удаления из команды, окончания доступа владельца к командным функциям или завершения сделки.
-- Существующие таблицы и политики доступа не меняются: данные лежат в закрытой схеме, доступ — через одну функцию.
-- Используется существующая команда магазина (приглашение принимает сам приглашённый) и существующее условие
-- доступа к командным функциям (Business-доступ владельца).
-- Откат: supabase/rollback/20261217120000_gimi_deal_team_v120_rollback.sql

create schema if not exists gimi_v120_private;
revoke all on schema gimi_v120_private from public, anon, authenticated;

-- ───────────────────────── Таблицы ─────────────────────────

-- Настройки участника команды в магазине: рабочее имя для покупателей и право назначать ответственных.
create table if not exists gimi_v120_private.member_settings (
  shop_id uuid not null references hochu_growth_private.shops(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  work_name text check (work_name is null or char_length(work_name) between 2 and 40),
  can_assign boolean not null default false,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (shop_id, user_id)
);

-- Назначения: по сделке одновременно действует не больше одного.
create table if not exists gimi_v120_private.assignments (
  id bigint generated always as identity primary key,
  deal_id uuid not null references public.deals(id) on delete cascade,
  shop_id uuid not null references hochu_growth_private.shops(id) on delete cascade,
  employee_id uuid not null references auth.users(id) on delete cascade,
  tasks text[] not null default '{}'::text[],
  assigned_by uuid,
  assigned_at timestamptz not null default clock_timestamp(),
  prepared_at timestamptz,
  handed_at timestamptz,
  ended_at timestamptz,
  ended_by uuid,
  end_reason text,
  constraint assignments_tasks_v120 check (tasks <@ array['chat', 'prepare', 'handout']::text[]),
  constraint assignments_end_v120 check ((ended_at is null) = (end_reason is null)
    and (end_reason is null or end_reason in ('replaced', 'removed', 'left_team')))
);
create unique index if not exists assignments_active_v120 on gimi_v120_private.assignments (deal_id) where ended_at is null;
create index if not exists assignments_employee_v120 on gimi_v120_private.assignments (employee_id) where ended_at is null;

-- История назначений: кто, кого, когда. Имена сохраняются на момент события.
create table if not exists gimi_v120_private.history (
  id bigint generated always as identity primary key,
  deal_id uuid not null references public.deals(id) on delete cascade,
  kind text not null check (kind in ('assigned', 'replaced', 'tasks', 'removed', 'returned', 'prepared', 'handed')),
  employee_id uuid,
  employee_name text not null default '',
  previous_name text,
  tasks text[] not null default '{}'::text[],
  actor_id uuid,
  actor_role text not null check (actor_role in ('owner', 'manager', 'employee', 'system')),
  actor_name text not null default '',
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists history_deal_v120 on gimi_v120_private.history (deal_id, id);

-- Повторная отправка того же сообщения сотрудником не создаёт второе сообщение.
create table if not exists gimi_v120_private.sent (
  client_id uuid primary key,
  employee_id uuid not null references auth.users(id) on delete cascade,
  message_id uuid not null,
  created_at timestamptz not null default now()
);

alter table gimi_v120_private.member_settings enable row level security;
alter table gimi_v120_private.assignments enable row level security;
alter table gimi_v120_private.history enable row level security;
alter table gimi_v120_private.sent enable row level security;
revoke all on all tables in schema gimi_v120_private from public, anon, authenticated;

-- ───────────────────────── Вспомогательные функции ─────────────────────────

create or replace function gimi_v120_private.as_uuid(p_text text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  if p_text is null or p_text !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then return null; end if;
  return p_text::uuid;
end $$;

-- Имя сотрудника для показа: рабочее имя в магазине, иначе имя профиля.
create or replace function gimi_v120_private.shown_name(p_shop uuid, p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select nullif(btrim(m.work_name), '') from gimi_v120_private.member_settings m where m.shop_id = p_shop and m.user_id = p_user),
    (select nullif(btrim(p.display_name), '') from public.profiles p where p.id = p_user),
    'Сотрудник магазина')
$$;

-- Действующий менеджер команды: приглашение принято им самим, магазин активен,
-- у владельца действует доступ к командным функциям, аккаунт сотрудника не ограничен.
create or replace function gimi_v120_private.member_ok(p_shop uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from hochu_social_private.team t join hochu_growth_private.shops s on s.id = t.shop_id
     where t.shop_id = p_shop and t.user_id = p_user and t.status = 'active' and t.role = 'manager'
       and s.active and hochu_social_private.plan(s.owner_id) >= 2
       and not exists (select 1 from public.hochu_suspensions x where x.user_id = p_user))
$$;

-- Магазины, к которым относится сделка: привязанный через каталог магазина, иначе все активные магазины продавца.
create or replace function gimi_v120_private.deal_shops(p_deal uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  with d as (select id, offer_id, seller_id from public.deals where id = p_deal),
  bound as (
    select distinct cq.shop_id from hochu_growth_private.catalog_quotes cq
      join d on cq.offer_id = d.offer_id
      join hochu_growth_private.shops s on s.id = cq.shop_id and s.owner_id = d.seller_id and s.active)
  select shop_id from bound
  union all
  select s.id from hochu_growth_private.shops s join d on s.owner_id = d.seller_id
   where s.active and not exists (select 1 from bound)
$$;

-- Кто управляет назначениями по сделке: владелец магазина с действующим доступом или менеджер с правом назначать.
create or replace function gimi_v120_private.manage_role(p_deal uuid, p_uid uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_seller uuid;
begin
  if p_uid is null then return null; end if;
  select seller_id into v_seller from public.deals where id = p_deal;
  if not found then return null; end if;
  if v_seller = p_uid then
    if hochu_social_private.plan(p_uid) >= 2 and exists (select 1 from gimi_v120_private.deal_shops(p_deal)) then return 'owner'; end if;
    return null;
  end if;
  if exists (select 1 from gimi_v120_private.deal_shops(p_deal) s(shop_id)
              join gimi_v120_private.member_settings m on m.shop_id = s.shop_id and m.user_id = p_uid and m.can_assign
             where gimi_v120_private.member_ok(s.shop_id, p_uid)) then
    return 'manager';
  end if;
  return null;
end $$;

-- Действующее назначение сотрудника по сделке. Все условия доступа проверяются при каждом обращении.
create or replace function gimi_v120_private.assigned(p_deal uuid, p_uid uuid)
returns gimi_v120_private.assignments language sql stable security definer set search_path = '' as $$
  select a.* from gimi_v120_private.assignments a
    join public.deals d on d.id = a.deal_id
    join hochu_growth_private.shops s on s.id = a.shop_id
   where a.deal_id = p_deal and a.employee_id = p_uid and a.ended_at is null
     and d.status = 'selected' and s.owner_id = d.seller_id
     and p_uid not in (d.buyer_id, d.seller_id)
     and gimi_v120_private.member_ok(a.shop_id, p_uid)
$$;

create or replace function gimi_v120_private.tasks_text(p_tasks text[])
returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(array_to_string(array(
    select case t when 'chat' then 'переписка' when 'prepare' then 'подготовка' when 'handout' then 'выдача заказа' end
      from unnest(array['chat', 'prepare', 'handout']) t where t = any(p_tasks)), ', '), ''), 'без отдельных задач')
$$;

-- Уведомление на сайте. Сбой уведомления не отменяет основное действие.
-- p_fold: пока прежнее уведомление с тем же заголовком по этой сделке не прочитано, оно обновляется, а не множится.
create or replace function gimi_v120_private.note(p_recipient uuid, p_deal uuid, p_title text, p_body text, p_fold boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d record;
  v_prev uuid;
begin
  if p_recipient is null then return; end if;
  begin
    select offer_id, request_id into d from public.deals where id = p_deal;
    if not found then return; end if;
    if p_fold then
      select n.id into v_prev from public.notifications n
       where n.recipient_id = p_recipient and n.offer_id = d.offer_id and n.title = p_title and n.read_at is null
       order by n.created_at desc limit 1;
      if v_prev is not null then
        update public.notifications set body = left(p_body, 500), created_at = now() where id = v_prev;
        return;
      end if;
    end if;
    insert into public.notifications (recipient_id, title, body, offer_id, request_id)
    values (p_recipient, left(p_title, 120), left(p_body, 500), d.offer_id, d.request_id);
  exception when others then
    raise warning 'gimi v120: уведомление пропущено: %', sqlerrm;
  end;
end $$;

-- Что видит участник о назначении по сделке.
create or replace function gimi_v120_private.state(p_deal uuid, p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d record;
  a gimi_v120_private.assignments%rowtype;
  v_manage text;
  v_role text;
  v_valid boolean := false;
  v_full boolean;
  v_assignment jsonb;
begin
  select id, buyer_id, seller_id, status, offer_id, request_id into d from public.deals where id = p_deal;
  if not found or p_uid is null then return null; end if;
  v_manage := gimi_v120_private.manage_role(p_deal, p_uid);
  select * into a from gimi_v120_private.assignments where deal_id = p_deal and ended_at is null;
  if a.id is not null then
    v_valid := d.status = 'selected' and gimi_v120_private.member_ok(a.shop_id, a.employee_id)
      and exists (select 1 from hochu_growth_private.shops s where s.id = a.shop_id and s.owner_id = d.seller_id);
  end if;
  v_role := case when p_uid = d.buyer_id then 'buyer' when p_uid = d.seller_id then 'owner'
                 when v_manage = 'manager' then 'manager'
                 when a.id is not null and a.employee_id = p_uid and v_valid then 'employee' end;
  if v_role is null then return null; end if;
  v_full := v_role in ('owner', 'manager');
  -- Покупателю и самому сотруднику показывается только действующее назначение.
  if a.id is not null and (v_valid or v_full) then
    v_assignment := jsonb_build_object(
      'id', a.id, 'name', gimi_v120_private.shown_name(a.shop_id, a.employee_id),
      'shop_name', (select s.name from hochu_growth_private.shops s where s.id = a.shop_id),
      'role_title', 'менеджер магазина', 'tasks', to_jsonb(a.tasks), 'assigned_at', a.assigned_at,
      'prepared_at', a.prepared_at, 'handed_at', a.handed_at, 'active', v_valid)
      || case when v_full or v_role = 'employee' then jsonb_build_object('employee_id', a.employee_id, 'shop_id', a.shop_id) else '{}'::jsonb end;
  end if;
  return jsonb_build_object(
    'deal_id', p_deal, 'offer_id', d.offer_id, 'role', v_role, 'status', d.status,
    'can_manage', v_manage is not null and d.status = 'selected',
    'team_available', v_manage is not null,
    'assignment', v_assignment,
    'history', coalesce((select jsonb_agg(
        jsonb_build_object('kind', h.kind, 'name', h.employee_name, 'previous_name', h.previous_name, 'tasks', to_jsonb(h.tasks),
          'at', h.created_at, 'actor_role', h.actor_role)
        || case when v_full then jsonb_build_object('actor_name', h.actor_name) else '{}'::jsonb end order by h.id)
      from (select * from gimi_v120_private.history x where x.deal_id = p_deal order by x.id desc limit 40) h), '[]'::jsonb),
    'candidates', case when v_manage is not null and d.status = 'selected' then coalesce((
        select jsonb_agg(jsonb_build_object('shop_id', s.id, 'shop_name', s.name, 'user_id', t.user_id,
                 'name', gimi_v120_private.shown_name(s.id, t.user_id)) order by s.name, t.created_at)
          from gimi_v120_private.deal_shops(p_deal) ds(shop_id)
          join hochu_growth_private.shops s on s.id = ds.shop_id
          join hochu_social_private.team t on t.shop_id = s.id
         where gimi_v120_private.member_ok(s.id, t.user_id) and t.user_id not in (d.buyer_id, d.seller_id)), '[]'::jsonb) end);
end $$;

-- Карточка сделки для назначенного сотрудника: только то, что нужно для его задач. Контактов покупателя нет.
create or replace function gimi_v120_private.employee_view(p_deal uuid, p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  a gimi_v120_private.assignments%rowtype;
  d record;
  f record;
  v_service boolean;
  v_steps text[] := '{}'::text[];
  v_avail jsonb;
begin
  a := gimi_v120_private.assigned(p_deal, p_uid);
  if a.id is null then return null; end if;
  select x.id, x.offer_id, x.request_id, x.buyer_id, x.quantity, x.offer_price, x.offer_description, x.selected_at, r.title, r.category
    into d from public.deals x join public.requests r on r.id = x.request_id where x.id = p_deal;
  select stage, revision into f from hochu_workspace_private.flow where deal_id = p_deal;
  select coalesce(m.service, false) into v_service from public.requests r
    left join hochu_workspace_private.category_map m on m.category = r.category where r.id = d.request_id;
  v_service := coalesce(v_service, false);
  if 'prepare' = any(a.tasks) then
    if not v_service and f.stage = 'agreed' then v_steps := array_append(v_steps, 'ready'::text); end if;
    if v_service and f.stage = 'agreed' then v_steps := array_append(v_steps, 'started'::text); end if;
  end if;
  if 'handout' = any(a.tasks) then
    if not v_service and f.stage in ('agreed', 'ready') then v_steps := array_append(v_steps, 'shipped'::text); end if;
    if v_service and f.stage = 'started' then v_steps := array_append(v_steps, 'work_done'::text); end if;
  end if;
  if to_regclass('gimi_v119_private.deal_terms') is not null then
    begin
      execute 'select jsonb_build_object(''status'', t.status, ''expected_from'', t.expected_from, ''expected_to'', t.expected_to) from gimi_v119_private.deal_terms t where t.deal_id = $1'
        into v_avail using p_deal;
    exception when others then v_avail := null;
    end;
  end if;
  return jsonb_build_object(
    'deal_id', p_deal, 'offer_id', d.offer_id, 'request_id', d.request_id, 'title', d.title, 'category', d.category,
    'quantity', d.quantity, 'price', d.offer_price, 'terms', d.offer_description, 'selected_at', d.selected_at,
    'stage', f.stage, 'revision', f.revision, 'service', v_service,
    'buyer_name', coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = d.buyer_id), 'Покупатель'),
    'shop_name', (select s.name from hochu_growth_private.shops s where s.id = a.shop_id),
    'tasks', to_jsonb(a.tasks), 'assigned_at', a.assigned_at, 'prepared_at', a.prepared_at, 'handed_at', a.handed_at,
    'steps', to_jsonb(v_steps), 'availability', v_avail);
end $$;

revoke all on all functions in schema gimi_v120_private from public, anon, authenticated;

-- ───────────────────────── Функция для сайта ─────────────────────────

create or replace function public.gimi_deal_team_v120(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_data jsonb := coalesce(p_data, '{}'::jsonb);
  v_deal uuid;
  v_shop uuid;
  v_user uuid;
  d record;
  a gimi_v120_private.assignments%rowtype;
  f hochu_workspace_private.flow%rowtype;
  v_manage text;
  v_tasks text[];
  v_state jsonb;
  v_shops uuid[];
  v_name text;
  v_old_name text;
  v_actor_name text;
  v_expected bigint;
  v_stale boolean := false;
  v_body text;
  v_client uuid;
  v_message uuid;
  v_at timestamptz;
  v_step text;
  v_need text;
  v_next text;
  v_service boolean;
  v_owner uuid;
  v_work text;
begin
  if v_uid is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if jsonb_typeof(v_data) <> 'object' then raise exception 'Некорректные параметры' using errcode = '22023'; end if;
  if p_action not in ('get', 'board', 'my', 'view', 'chat_list', 'authors', 'assign', 'unassign', 'member', 'chat_send', 'step') then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  if p_action in ('assign', 'unassign', 'member', 'chat_send', 'step') and not public.hochu_account_active_v10() then
    raise exception 'Аккаунт недоступен для этого действия' using errcode = '42501';
  end if;
  v_deal := gimi_v120_private.as_uuid(v_data->>'deal_id');

  -- ── Чтение ──
  if p_action = 'get' then
    v_state := gimi_v120_private.state(v_deal, v_uid);
    if v_state is null then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
    return v_state;

  elsif p_action = 'my' then
    return jsonb_build_object(
      'items', coalesce((select jsonb_agg(x.item order by x.assigned_at desc) from (
          select q.assigned_at, jsonb_build_object('deal_id', q.deal_id, 'title', r.title, 'stage', fl.stage, 'tasks', to_jsonb(q.tasks),
                   'assigned_at', q.assigned_at, 'quantity', dl.quantity, 'offer_id', dl.offer_id, 'request_id', dl.request_id,
                   'shop_name', s.name, 'prepared_at', q.prepared_at, 'handed_at', q.handed_at) as item
            from gimi_v120_private.assignments q
            join public.deals dl on dl.id = q.deal_id and dl.status = 'selected'
            join public.requests r on r.id = dl.request_id
            join hochu_growth_private.shops s on s.id = q.shop_id and s.owner_id = dl.seller_id
            left join hochu_workspace_private.flow fl on fl.deal_id = q.deal_id
           where q.employee_id = v_uid and q.ended_at is null and v_uid not in (dl.buyer_id, dl.seller_id)
             and gimi_v120_private.member_ok(q.shop_id, v_uid)
           order by q.assigned_at desc limit 100) x), '[]'::jsonb),
      'can_board', exists (select 1 from hochu_growth_private.shops s where s.active and (
          (s.owner_id = v_uid and hochu_social_private.plan(v_uid) >= 2)
          or (gimi_v120_private.member_ok(s.id, v_uid) and exists (select 1 from gimi_v120_private.member_settings m
                where m.shop_id = s.id and m.user_id = v_uid and m.can_assign)))));

  elsif p_action = 'board' then
    select coalesce(array_agg(s.id), '{}'::uuid[]) into v_shops from hochu_growth_private.shops s
     where s.active and (v_data->>'shop_id' is null or s.id = gimi_v120_private.as_uuid(v_data->>'shop_id'))
       and ((s.owner_id = v_uid and hochu_social_private.plan(v_uid) >= 2)
         or (gimi_v120_private.member_ok(s.id, v_uid) and exists (select 1 from gimi_v120_private.member_settings m
               where m.shop_id = s.id and m.user_id = v_uid and m.can_assign)));
    if cardinality(v_shops) = 0 then raise exception 'Нет доступа к назначениям этого магазина' using errcode = '42501'; end if;
    return jsonb_build_object(
      'shops', (select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'owner', s.owner_id = v_uid) order by s.name)
                  from hochu_growth_private.shops s where s.id = any(v_shops)),
      'team', coalesce((select jsonb_agg(jsonb_build_object('shop_id', t.shop_id, 'user_id', t.user_id,
                  'name', gimi_v120_private.shown_name(t.shop_id, t.user_id),
                  'profile_name', coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = t.user_id), 'Пользователь'),
                  'work_name', m.work_name, 'role', t.role, 'status', t.status, 'can_assign', coalesce(m.can_assign, false),
                  'assignable', gimi_v120_private.member_ok(t.shop_id, t.user_id)) order by t.created_at)
                from hochu_social_private.team t
                join hochu_growth_private.shops s on s.id = t.shop_id
                left join gimi_v120_private.member_settings m on m.shop_id = t.shop_id and m.user_id = t.user_id
               where t.shop_id = any(v_shops) and (s.owner_id = v_uid or t.status = 'active')), '[]'::jsonb),
      'deals', coalesce((select jsonb_agg(x.item order by x.selected_at desc) from (
          select dl.selected_at, jsonb_build_object('deal_id', dl.id, 'title', r.title, 'stage', fl.stage, 'selected_at', dl.selected_at,
                   'quantity', dl.quantity,
                   'assignment', (select jsonb_build_object('id', q.id, 'employee_id', q.employee_id,
                                    'name', gimi_v120_private.shown_name(q.shop_id, q.employee_id), 'tasks', to_jsonb(q.tasks),
                                    'assigned_at', q.assigned_at, 'active', gimi_v120_private.member_ok(q.shop_id, q.employee_id))
                                    from gimi_v120_private.assignments q where q.deal_id = dl.id and q.ended_at is null)) as item
            from public.deals dl
            join public.requests r on r.id = dl.request_id
            left join hochu_workspace_private.flow fl on fl.deal_id = dl.id
           where dl.status = 'selected'
             and dl.seller_id in (select s.owner_id from hochu_growth_private.shops s where s.id = any(v_shops))
             and exists (select 1 from gimi_v120_private.deal_shops(dl.id) ds(shop_id) where ds.shop_id = any(v_shops))
           order by dl.selected_at desc limit 100) x), '[]'::jsonb));

  elsif p_action = 'view' then
    v_state := gimi_v120_private.employee_view(v_deal, v_uid);
    if v_state is null then raise exception 'Назначение снято или сделка недоступна' using errcode = '42501'; end if;
    return v_state;

  elsif p_action = 'chat_list' then
    a := gimi_v120_private.assigned(v_deal, v_uid);
    if a.id is null then raise exception 'Назначение снято или сделка недоступна' using errcode = '42501'; end if;
    if not ('chat' = any(a.tasks)) then raise exception 'Переписка по этой сделке вам не назначена' using errcode = '42501'; end if;
    select x.offer_id, x.buyer_id, x.seller_id into d from public.deals x where x.id = v_deal;
    return jsonb_build_object('deal_id', v_deal, 'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'body', m.body, 'at', m.created_at,
               'side', case when m.sender_id = d.buyer_id then 'buyer' else 'store' end,
               'mine', m.sender_id = v_uid,
               'author', case when m.sender_id = d.buyer_id then null
                              when m.sender_id = d.seller_id then 'Владелец магазина'
                              else gimi_v120_private.shown_name(a.shop_id, m.sender_id) end,
               'voice', exists (select 1 from hochu_trade_private.voices v where v.message_id = m.id)) order by m.created_at, m.id)
        from (select * from public.messages z where z.offer_id = d.offer_id order by z.created_at desc, z.id desc limit 80) m), '[]'::jsonb));

  elsif p_action = 'authors' then
    -- Кто из сотрудников писал в диалоге от имени магазина: для подписи сообщений у покупателя, владельца и самого сотрудника.
    v_user := gimi_v120_private.as_uuid(v_data->>'offer_id');
    select o.id, o.seller_id, r.buyer_id, dl.id as deal_id into d
      from public.offers o join public.requests r on r.id = o.request_id left join public.deals dl on dl.offer_id = o.id
     where o.id = v_user;
    if not found or (v_uid not in (d.seller_id, d.buyer_id)
       and (d.deal_id is null or (gimi_v120_private.assigned(d.deal_id, v_uid)).id is null)) then
      raise exception 'Диалог недоступен' using errcode = '42501';
    end if;
    return jsonb_build_object('offer_id', d.id, 'authors', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', s.sender_id, 'name', gimi_v120_private.shown_name(
               (select q.shop_id from gimi_v120_private.assignments q where q.deal_id = d.deal_id and q.employee_id = s.sender_id order by q.id desc limit 1),
               s.sender_id)))
        from (select distinct m.sender_id from public.messages m
               where m.offer_id = d.id and m.sender_id not in (d.seller_id, d.buyer_id)) s), '[]'::jsonb));
  end if;

  -- ── Изменения ──
  if p_action = 'member' then
    v_shop := gimi_v120_private.as_uuid(v_data->>'shop_id');
    v_user := coalesce(gimi_v120_private.as_uuid(v_data->>'user_id'), v_uid);
    select s.owner_id into v_owner from hochu_growth_private.shops s where s.id = v_shop and s.active;
    if not found or not exists (select 1 from hochu_social_private.team t
          where t.shop_id = v_shop and t.user_id = v_user and t.status in ('pending', 'active'))
       or (v_owner <> v_uid and v_user <> v_uid)
       or (v_owner <> v_uid and not gimi_v120_private.member_ok(v_shop, v_uid)) then
      raise exception 'Участник команды не найден' using errcode = 'P0002';
    end if;
    if hochu_social_private.plan(v_owner) < 2 then raise exception 'Нужен Business-доступ владельца магазина' using errcode = '42501'; end if;
    if v_data ? 'can_assign' and v_owner <> v_uid then
      raise exception 'Право назначать ответственных выдаёт только владелец магазина' using errcode = '42501';
    end if;
    perform gimi_launch_private.consume(v_uid, 'team_member_v120', 3600, 60);
    if v_data ? 'work_name' then
      v_work := nullif(btrim(regexp_replace(coalesce(v_data->>'work_name', ''), '\s+', ' ', 'g')), '');
      if v_work is not null and (char_length(v_work) < 2 or char_length(v_work) > 40 or v_work ~ '[<>]' or v_work ~* '(https?:|www\.|@|\d{6,})') then
        raise exception 'Рабочее имя — от 2 до 40 символов, без ссылок, почты и телефонов' using errcode = '22023';
      end if;
    end if;
    insert into gimi_v120_private.member_settings as m (shop_id, user_id, work_name, can_assign, updated_by)
    values (v_shop, v_user, v_work, coalesce((v_data->>'can_assign')::boolean, false), v_uid)
    on conflict (shop_id, user_id) do update set
      work_name = case when v_data ? 'work_name' then excluded.work_name else m.work_name end,
      can_assign = case when v_data ? 'can_assign' then excluded.can_assign else m.can_assign end,
      updated_by = v_uid, updated_at = now();
    return (select jsonb_build_object('shop_id', m.shop_id, 'user_id', m.user_id, 'work_name', m.work_name, 'can_assign', m.can_assign,
                     'name', gimi_v120_private.shown_name(m.shop_id, m.user_id))
              from gimi_v120_private.member_settings m where m.shop_id = v_shop and m.user_id = v_user);
  end if;

  -- Дальше — действия по конкретной сделке. Одновременные действия по одной сделке выполняются по очереди.
  if v_deal is null then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gimi_v120_deal:' || v_deal::text, 0));
  select x.id, x.buyer_id, x.seller_id, x.status, x.offer_id, x.request_id, r.title, r.is_hidden into d
    from public.deals x join public.requests r on r.id = x.request_id where x.id = v_deal;
  if not found then raise exception 'Сделка недоступна' using errcode = '42501'; end if;

  if p_action in ('assign', 'unassign') then
    v_manage := gimi_v120_private.manage_role(v_deal, v_uid);
    if v_manage is null then
      raise exception 'Назначать ответственного может владелец магазина с командой или менеджер с этим правом' using errcode = '42501';
    end if;
    if d.status <> 'selected' then raise exception 'Сделка уже завершена: назначение не меняется' using errcode = 'P0001'; end if;
    perform gimi_launch_private.consume(v_uid, 'team_assign_v120', 3600, 120);
    select * into a from gimi_v120_private.assignments where deal_id = v_deal and ended_at is null for update;
    -- Клиент сообщает, какое назначение он видел. Расхождение проверяется ниже — после проверки на повтор уже
    -- выполненного запроса: повтор после потери ответа не должен выглядеть как чужое изменение.
    if v_data ? 'expected' then
      v_expected := coalesce(nullif(v_data->>'expected', '')::bigint, 0);
      v_stale := v_expected is distinct from coalesce(a.id, 0);
    end if;
    v_actor_name := case when v_manage = 'owner' then 'Владелец магазина'
                         else (select gimi_v120_private.shown_name(m.shop_id, v_uid) from gimi_v120_private.member_settings m
                                where m.user_id = v_uid and m.can_assign and m.shop_id in (select gimi_v120_private.deal_shops(v_deal)) limit 1) end;

    if p_action = 'unassign' then
      if a.id is null then return gimi_v120_private.state(v_deal, v_uid) || jsonb_build_object('changed', false); end if;
      if v_stale then
        raise exception 'Назначение уже изменено. Обновите сделку и проверьте, кто её ведёт' using errcode = '40001';
      end if;
      v_old_name := gimi_v120_private.shown_name(a.shop_id, a.employee_id);
      update gimi_v120_private.assignments set ended_at = clock_timestamp(), ended_by = v_uid, end_reason = 'removed' where id = a.id;
      insert into gimi_v120_private.history (deal_id, kind, employee_id, employee_name, tasks, actor_id, actor_role, actor_name)
      values (v_deal, 'removed', a.employee_id, v_old_name, a.tasks, v_uid, v_manage, coalesce(v_actor_name, ''));
      perform gimi_v120_private.note(a.employee_id, v_deal, 'Назначение по сделке снято',
        'Сделка «' || left(d.title, 80) || '» больше не закреплена за вами. Доступ к ней закрыт.');
      if v_manage = 'manager' then
        perform gimi_v120_private.note(d.seller_id, v_deal, 'Ответственный по сделке снят',
          coalesce(v_actor_name, 'Менеджер') || ' снял ответственного по сделке «' || left(d.title, 80) || '». Сделку ведёте вы.');
      end if;
      return gimi_v120_private.state(v_deal, v_uid) || jsonb_build_object('changed', true);
    end if;

    -- assign
    v_user := gimi_v120_private.as_uuid(v_data->>'employee_id');
    if jsonb_typeof(v_data->'tasks') is distinct from 'array' and v_data ? 'tasks' then
      raise exception 'Проверьте задачи' using errcode = '22023';
    end if;
    select coalesce(array_agg(t order by array_position(array['chat', 'prepare', 'handout'], t)), '{}'::text[]) into v_tasks
      from (select distinct value as t from jsonb_array_elements_text(coalesce(v_data->'tasks', '[]'::jsonb))) q;
    if not (v_tasks <@ array['chat', 'prepare', 'handout']::text[]) then raise exception 'Проверьте задачи' using errcode = '22023'; end if;
    select ds.shop_id into v_shop from gimi_v120_private.deal_shops(v_deal) ds(shop_id)
     where gimi_v120_private.member_ok(ds.shop_id, v_user)
       and (v_data->>'shop_id' is null or ds.shop_id = gimi_v120_private.as_uuid(v_data->>'shop_id'))
     order by (ds.shop_id = a.shop_id) desc nulls last limit 1;
    if v_user is null or v_shop is null or v_user in (d.buyer_id, d.seller_id) then
      raise exception 'Выберите действующего менеджера этого магазина: приглашение в команду должно быть принято' using errcode = 'P0001';
    end if;
    if hochu_workspace_private.blocked(v_user, d.buyer_id) then
      raise exception 'Назначение невозможно: между этим сотрудником и покупателем действует ограничение общения' using errcode = 'P0001';
    end if;
    v_name := gimi_v120_private.shown_name(v_shop, v_user);

    if a.id is not null and a.employee_id = v_user and a.shop_id = v_shop and a.tasks = v_tasks then
      return gimi_v120_private.state(v_deal, v_uid) || jsonb_build_object('changed', false);
    end if;
    if v_stale then
      raise exception 'Назначение уже изменено. Обновите сделку и проверьте, кто её ведёт' using errcode = '40001';
    end if;
    if a.id is not null and a.employee_id = v_user and a.shop_id = v_shop then
      update gimi_v120_private.assignments set tasks = v_tasks where id = a.id;
      insert into gimi_v120_private.history (deal_id, kind, employee_id, employee_name, tasks, actor_id, actor_role, actor_name)
      values (v_deal, 'tasks', v_user, v_name, v_tasks, v_uid, v_manage, coalesce(v_actor_name, ''));
      perform gimi_v120_private.note(v_user, v_deal, 'Назначение по сделке изменено',
        'Сделка «' || left(d.title, 80) || '». Ваши задачи: ' || gimi_v120_private.tasks_text(v_tasks) || '.', true);
    else
      if a.id is not null then
        v_old_name := gimi_v120_private.shown_name(a.shop_id, a.employee_id);
        update gimi_v120_private.assignments set ended_at = clock_timestamp(), ended_by = v_uid, end_reason = 'replaced' where id = a.id;
        perform gimi_v120_private.note(a.employee_id, v_deal, 'Назначение по сделке снято',
          'Сделка «' || left(d.title, 80) || '» передана другому сотруднику. Доступ к ней закрыт.');
      end if;
      insert into gimi_v120_private.assignments (deal_id, shop_id, employee_id, tasks, assigned_by)
      values (v_deal, v_shop, v_user, v_tasks, v_uid);
      insert into gimi_v120_private.history (deal_id, kind, employee_id, employee_name, previous_name, tasks, actor_id, actor_role, actor_name)
      values (v_deal, case when a.id is null then 'assigned' else 'replaced' end, v_user, v_name, v_old_name, v_tasks, v_uid, v_manage, coalesce(v_actor_name, ''));
      perform gimi_v120_private.note(v_user, v_deal, 'Вам назначена сделка',
        'Сделка «' || left(d.title, 80) || '». Ваши задачи: ' || gimi_v120_private.tasks_text(v_tasks) || '.');
    end if;
    if v_manage = 'manager' then
      perform gimi_v120_private.note(d.seller_id, v_deal, 'Назначен ответственный по сделке',
        coalesce(v_actor_name, 'Менеджер') || ' назначил ответственным: ' || v_name || ' (' || gimi_v120_private.tasks_text(v_tasks) || '). Сделка «' || left(d.title, 80) || '».', true);
    end if;
    return gimi_v120_private.state(v_deal, v_uid) || jsonb_build_object('changed', true);
  end if;

  -- ── Действия назначенного сотрудника ──
  a := gimi_v120_private.assigned(v_deal, v_uid);
  if a.id is null then raise exception 'Назначение снято или сделка недоступна' using errcode = '42501'; end if;

  if p_action = 'chat_send' then
    if not ('chat' = any(a.tasks)) then raise exception 'Переписка по этой сделке вам не назначена' using errcode = '42501'; end if;
    v_client := gimi_v120_private.as_uuid(v_data->>'client_id');
    if v_client is null then raise exception 'Не хватает метки сообщения. Обновите страницу' using errcode = '22023'; end if;
    select s.message_id into v_message from gimi_v120_private.sent s where s.client_id = v_client and s.employee_id = v_uid;
    if v_message is not null then return jsonb_build_object('message_id', v_message, 'duplicate', true); end if;
    v_body := btrim(coalesce(v_data->>'body', ''));
    if char_length(v_body) < 1 or char_length(v_body) > 2000 then
      raise exception 'Сообщение — от 1 до 2000 символов' using errcode = '22023';
    end if;
    if d.is_hidden or not hochu_calls_private.allowed_pair(d.seller_id, d.buyer_id) or hochu_workspace_private.blocked(v_uid, d.buyer_id) then
      raise exception 'Переписка с этим покупателем сейчас ограничена' using errcode = '42501';
    end if;
    if not public.hochu_can_post_v10('message') then
      raise exception 'Слишком много сообщений за час. Продолжите позже' using errcode = 'P0001';
    end if;
    -- Автор сообщения — сам сотрудник; покупатель видит его как сообщение магазина.
    insert into public.messages (offer_id, sender_id, body) values (d.offer_id, v_uid, v_body) returning id, created_at into v_message, v_at;
    insert into gimi_v120_private.sent (client_id, employee_id, message_id) values (v_client, v_uid, v_message);
    begin
      insert into public.notifications (recipient_id, offer_id, title, body)
      values (d.buyer_id, d.offer_id, 'Новое сообщение', 'Покупатель получил сообщение от продавца');
    exception when others then raise warning 'gimi v120: уведомление покупателю пропущено: %', sqlerrm;
    end;
    return jsonb_build_object('message_id', v_message, 'at', v_at, 'duplicate', false);

  elsif p_action = 'step' then
    v_step := v_data->>'step';
    v_need := case v_step when 'ready' then 'prepare' when 'started' then 'prepare' when 'shipped' then 'handout' when 'work_done' then 'handout' end;
    if v_need is null then raise exception 'Это действие сотруднику недоступно' using errcode = '42501'; end if;
    if not (v_need = any(a.tasks)) then raise exception 'Эта задача вам не назначена' using errcode = '42501'; end if;
    perform 1 from public.deals x where x.id = v_deal for update;
    select * into f from hochu_workspace_private.flow where deal_id = v_deal for update;
    if not found then raise exception 'Этапы сделки недоступны' using errcode = 'P0001'; end if;
    if f.revision is distinct from nullif(v_data->>'revision', '')::bigint then
      raise exception 'Этап изменился. Обновите сделку' using errcode = '40001';
    end if;
    select coalesce(m.service, false) into v_service from public.requests r
      left join hochu_workspace_private.category_map m on m.category = r.category where r.id = d.request_id;
    v_service := coalesce(v_service, false);
    -- Те же переходы, что доступны продавцу; согласование условий, отмена и действия покупателя сюда не входят.
    v_next := case
      when v_step = 'ready' and not v_service and f.stage = 'agreed' then 'ready'
      when v_step = 'shipped' and not v_service and f.stage in ('agreed', 'ready') then 'shipped'
      when v_step = 'started' and v_service and f.stage = 'agreed' then 'started'
      when v_step = 'work_done' and v_service and f.stage = 'started' then 'work_done' end;
    if v_next is null then raise exception 'Этот переход недоступен на текущем этапе сделки' using errcode = '42501'; end if;
    perform gimi_launch_private.consume(v_uid, 'team_step_v120', 3600, 60);
    update hochu_workspace_private.flow set stage = v_next, revision = revision + 1, updated_at = clock_timestamp() where deal_id = v_deal;
    insert into hochu_workspace_private.events (deal_id, actor_id, stage, note) values (v_deal, v_uid, v_next, '');
    update gimi_v120_private.assignments
       set prepared_at = case when v_need = 'prepare' then clock_timestamp() else prepared_at end,
           handed_at = case when v_need = 'handout' then clock_timestamp() else handed_at end
     where id = a.id;
    v_name := gimi_v120_private.shown_name(a.shop_id, v_uid);
    insert into gimi_v120_private.history (deal_id, kind, employee_id, employee_name, tasks, actor_id, actor_role, actor_name)
    values (v_deal, case when v_need = 'prepare' then 'prepared' else 'handed' end, v_uid, v_name, a.tasks, v_uid, 'employee', v_name);
    begin
      insert into public.notifications (recipient_id, offer_id, request_id, title, body)
      values (d.buyer_id, d.offer_id, d.request_id, 'Обновлён этап сделки', 'Откройте сделку, чтобы посмотреть новый этап.');
    exception when others then raise warning 'gimi v120: уведомление покупателю пропущено: %', sqlerrm;
    end;
    perform gimi_v120_private.note(d.seller_id, v_deal, 'Сотрудник обновил этап сделки',
      v_name || ': ' || case v_next when 'ready' then 'заказ готов к передаче' when 'shipped' then 'заказ передан или отправлен'
                                    when 'started' then 'работа начата' else 'работа выполнена' end || '. Сделка «' || left(d.title, 80) || '».');
    return gimi_v120_private.employee_view(v_deal, v_uid);
  end if;

  raise exception 'Неизвестное действие' using errcode = '22023';
end $$;

revoke all on function public.gimi_deal_team_v120(text, jsonb) from public, anon;
grant execute on function public.gimi_deal_team_v120(text, jsonb) to authenticated;

-- ───────────────────────── Сообщение покупателя — ответственному за переписку ─────────────────────────

create or replace function gimi_v120_private.chat_notice()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  d record;
  a gimi_v120_private.assignments%rowtype;
begin
  begin
    select x.id, x.buyer_id, r.title into d from public.deals x join public.requests r on r.id = x.request_id
     where x.offer_id = new.offer_id and x.status = 'selected';
    if not found or new.sender_id <> d.buyer_id then return new; end if;
    select * into a from gimi_v120_private.assignments q where q.deal_id = d.id and q.ended_at is null and 'chat' = any(q.tasks);
    if a.id is null or (gimi_v120_private.assigned(d.id, a.employee_id)).id is null then return new; end if;
    perform gimi_v120_private.note(a.employee_id, d.id, 'Новое сообщение по сделке',
      'Покупатель написал в диалоге сделки «' || left(d.title, 80) || '».', true);
  exception when others then
    raise warning 'gimi v120: уведомление сотруднику пропущено: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function gimi_v120_private.chat_notice() from public, anon, authenticated;
drop trigger if exists zz_team_chat_notice_v120 on public.messages;
create trigger zz_team_chat_notice_v120 after insert on public.messages
  for each row execute function gimi_v120_private.chat_notice();

-- ───────────────────────── Сотрудник вышел из команды: сделки возвращаются владельцу ─────────────────────────

create or replace function gimi_v120_private.team_left()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  q record;
  v_owner uuid;
  v_count integer := 0;
  v_name text;
begin
  begin
    if tg_op = 'UPDATE' then
      if new.status = 'active' and new.role = 'manager' then return null; end if;
    end if;
    if old.status <> 'active' then return null; end if;
    select s.owner_id into v_owner from hochu_growth_private.shops s where s.id = old.shop_id;
    v_name := gimi_v120_private.shown_name(old.shop_id, old.user_id);
    for q in select a.* from gimi_v120_private.assignments a
              where a.shop_id = old.shop_id and a.employee_id = old.user_id and a.ended_at is null for update loop
      update gimi_v120_private.assignments set ended_at = clock_timestamp(), ended_by = auth.uid(), end_reason = 'left_team' where id = q.id;
      insert into gimi_v120_private.history (deal_id, kind, employee_id, employee_name, tasks, actor_id, actor_role, actor_name)
      values (q.deal_id, 'returned', old.user_id, v_name, q.tasks, auth.uid(), 'system', '');
      v_count := v_count + 1;
      if exists (select 1 from public.deals x where x.id = q.deal_id and x.status = 'selected') then
        perform gimi_v120_private.note(v_owner, q.deal_id, 'Сделка вернулась к вам',
          v_name || ' больше не в команде. Сделку ведёте вы — при необходимости назначьте нового ответственного.');
      end if;
    end loop;
    update gimi_v120_private.member_settings set can_assign = false, updated_at = now()
     where shop_id = old.shop_id and user_id = old.user_id and can_assign;
  exception when others then
    raise warning 'gimi v120: возврат сделок владельцу пропущен: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function gimi_v120_private.team_left() from public, anon, authenticated;
drop trigger if exists zz_team_left_v120 on hochu_social_private.team;
create trigger zz_team_left_v120 after update or delete on hochu_social_private.team
  for each row execute function gimi_v120_private.team_left();
