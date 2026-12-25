-- Новый аудит, пп. 592 и 506: команда магазина — только по согласию обеих сторон.
-- Было: сотрудник не мог выйти («Удаляет только владелец»), после отказа его звали сколько угодно раз,
-- смена роли молча выключала человека до нового согласия, а позвать можно было только по «ссылке на профиль или ID».
-- Стало (public.gimmi_team):
--   leave       — сотрудник выходит сам: его сделки возвращаются владельцу, владельцу и покупателю — уведомление;
--   accept      — согласие, отказ и «Не приглашать меня» (never); после отказа или выхода снова позвать можно через 30 дней;
--   invite      — понижение роли действует сразу, повышение ждёт согласия, прежняя роль до него сохраняется;
--   link, link_view, link_accept — приглашение готовой ссылкой: одноразовая, 7 дней, хранится только её отпечаток.
-- Владелец из своей команды выйти не может: магазин не остаётся без хозяина.
-- Прежние действия hochu_social_v27 (team_invite, team_accept, team_invitations, team_get) работают по тем же правилам:
-- уже открытый сайт пользуется ими.
-- Откат: supabase/rollback/20270123040300_gimmi_team_rollback.sql

alter table hochu_social_private.team
  add column if not exists asked_role text check (asked_role in ('manager', 'viewer')),
  add column if not exists decided_at timestamptz,
  add column if not exists never boolean not null default false;
comment on column hochu_social_private.team.asked_role is 'Предложенная роль действующему сотруднику: ждёт согласия, прежняя роль сохраняется';
comment on column hochu_social_private.team.decided_at is 'Когда человек отказался или вышел: 30 дней его нельзя звать снова';
comment on column hochu_social_private.team.never is '«Не приглашать меня» в этот магазин';

-- Ссылка-приглашение. Столбцов с id людей нет: кто принял — видно по строке команды.
create table hochu_social_private.gimmi_team_links (
  token_hash text primary key,
  shop_id uuid not null references hochu_growth_private.shops(id) on delete cascade,
  role text not null check (role in ('manager', 'viewer')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);
create index gimmi_team_links_shop on hochu_social_private.gimmi_team_links (shop_id);
alter table hochu_social_private.gimmi_team_links enable row level security;
revoke all on hochu_social_private.gimmi_team_links from public, anon, authenticated;

create function public.gimmi_team(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_me uuid := auth.uid();
  v_data jsonb := coalesce(p_data, '{}'::jsonb);
  v_shop uuid;
  v_user uuid;
  v_role text := v_data->>'role';
  v_name text;
  v_who text;
  v_token text;
  v_hash text;
  s hochu_growth_private.shops%rowtype;
  t hochu_social_private.team%rowtype;
  l hochu_social_private.gimmi_team_links%rowtype;
begin
  if v_me is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('invite', 'accept', 'leave', 'link', 'link_view', 'link_accept') then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  if p_action not in ('link_view', 'leave') and not public.hochu_account_active_v10() then
    raise exception 'Аккаунт ограничен' using errcode = '42501';
  end if;
  v_shop := nullif(v_data->>'shop_id', '')::uuid;

  if p_action in ('link_view', 'link_accept') then
    v_hash := encode(sha256(convert_to(coalesce(v_data->>'token', ''), 'UTF8')), 'hex');
    select * into l from hochu_social_private.gimmi_team_links x where x.token_hash = v_hash and x.expires_at > now() for update;
    select * into s from hochu_growth_private.shops x where x.id = l.shop_id and x.active;
    if s.id is null or hochu_social_private.plan(s.owner_id) < 2 then
      raise exception 'Ссылка больше не действует. Попроси владельца магазина прислать новую' using errcode = 'P0002';
    end if;
    v_shop := s.id;
    v_role := l.role;
  else
    select * into s from hochu_growth_private.shops x where x.id = v_shop;
    if s.id is null then raise exception 'Магазин недоступен' using errcode = '42501'; end if;
  end if;
  -- Все изменения состава одного магазина — по очереди: предел в 20 человек не обходится двумя запросами сразу.
  if p_action <> 'link_view' then perform pg_advisory_xact_lock(hashtextextended('gimmi_team:' || v_shop::text, 0)); end if;

  if p_action in ('invite', 'link') then
    if s.owner_id <> v_me or not s.active then raise exception 'Приглашает только владелец' using errcode = '42501'; end if;
    if hochu_social_private.plan(s.owner_id) < 2 then raise exception 'Нужен Business-доступ владельца магазина' using errcode = '42501'; end if;
    if v_role is null or v_role not in ('manager', 'viewer') then raise exception 'Выбери роль: менеджер или наблюдатель' using errcode = '22023'; end if;
    perform gimi_launch_private.consume(v_me, 'gimmi_team_invite', 3600, 60);
  end if;

  if p_action = 'link' then
    delete from hochu_social_private.gimmi_team_links x where x.shop_id = v_shop and x.expires_at <= now();
    if (select count(*) from hochu_social_private.gimmi_team_links x where x.shop_id = v_shop) >= 20 then
      raise exception 'У магазина уже 20 действующих ссылок. Используй их или подожди неделю' using errcode = 'P0001';
    end if;
    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    insert into hochu_social_private.gimmi_team_links (token_hash, shop_id, role)
    values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_shop, v_role) returning * into l;
    return jsonb_build_object('token', v_token, 'role', v_role, 'expires_at', l.expires_at);

  elsif p_action = 'invite' then
    v_user := nullif(v_data->>'user_id', '')::uuid;
    if v_user = v_me then raise exception 'До 20 сотрудников; себя приглашать не нужно' using errcode = 'P0001'; end if;
    if not exists (select 1 from public.profiles p where p.id = v_user) then raise exception 'Человек не найден. Проверь ссылку на профиль' using errcode = 'P0002'; end if;
    select * into t from hochu_social_private.team x where x.shop_id = v_shop and x.user_id = v_user for update;
    if t.status = 'active' then
      if t.role = v_role then
        update hochu_social_private.team x set asked_role = null where x.shop_id = v_shop and x.user_id = v_user;
      elsif v_role = 'viewer' then
        -- Понижение действует сразу: сделки менеджера возвращает триггер zz_team_left_v120.
        update hochu_social_private.team x set role = 'viewer', asked_role = null where x.shop_id = v_shop and x.user_id = v_user;
        insert into public.notifications (recipient_id, title, body)
        values (v_user, 'Роль в команде изменена', 'Магазин «' || left(s.name, 80) || '»: теперь ты наблюдатель. Сделки и заявки снова ведёт владелец.');
      else
        update hochu_social_private.team x set asked_role = v_role where x.shop_id = v_shop and x.user_id = v_user;
      end if;
      return jsonb_build_object('status', 'active');
    end if;
    if t.never then raise exception 'Этот человек попросил не приглашать его в магазин' using errcode = 'P0001'; end if;
    if t.status = 'declined' and coalesce(t.decided_at, '-infinity') > now() - interval '30 days' then
      raise exception 'Человек отказался или вышел из команды. Позвать снова можно с %', to_char(t.decided_at + interval '30 days', 'DD.MM.YYYY') using errcode = 'P0001';
    end if;
    if (select count(*) from hochu_social_private.team x where x.shop_id = v_shop and x.status in ('pending', 'active') and x.user_id <> v_user) >= 20 then
      raise exception 'До 20 сотрудников; себя приглашать не нужно' using errcode = 'P0001';
    end if;
    insert into hochu_social_private.team (shop_id, user_id, role) values (v_shop, v_user, v_role)
    on conflict (shop_id, user_id) do update set role = excluded.role, status = 'pending', asked_role = null, decided_at = null;
    return jsonb_build_object('status', 'pending');

  elsif p_action = 'link_view' then
    return jsonb_build_object('shop_id', s.id, 'name', s.name, 'role', v_role, 'own', s.owner_id = v_me,
      'member', exists (select 1 from hochu_social_private.team x where x.shop_id = s.id and x.user_id = v_me and x.status = 'active'));

  elsif p_action = 'link_accept' then
    if s.owner_id = v_me then raise exception 'Это твой магазин: отправь ссылку сотруднику' using errcode = 'P0001'; end if;
    select * into t from hochu_social_private.team x where x.shop_id = v_shop and x.user_id = v_me for update;
    if t.status = 'active' and t.role = v_role then raise exception 'Ты уже в этой команде' using errcode = 'P0001'; end if;
    if (select count(*) from hochu_social_private.team x where x.shop_id = v_shop and x.status in ('pending', 'active') and x.user_id <> v_me) >= 20 then
      raise exception 'В команде уже 20 человек' using errcode = 'P0001';
    end if;
    insert into hochu_social_private.team (shop_id, user_id, role, status) values (v_shop, v_me, v_role, 'active')
    on conflict (shop_id, user_id) do update set role = excluded.role, status = 'active', asked_role = null, decided_at = null, never = false;
    delete from hochu_social_private.gimmi_team_links x where x.token_hash = v_hash;
    insert into public.notifications (recipient_id, title, body)
    values (s.owner_id, 'Новый сотрудник в команде', gimi_v120_private.shown_name(v_shop, v_me) || ' теперь в команде магазина «' || left(s.name, 80) || '».');
    return jsonb_build_object('shop_id', v_shop);
  end if;

  -- accept и leave: человек решает за себя
  if s.owner_id = v_me then
    raise exception 'Владелец не может выйти из своей команды: магазин останется без хозяина' using errcode = 'P0001';
  end if;
  select * into t from hochu_social_private.team x where x.shop_id = v_shop and x.user_id = v_me for update;

  if p_action = 'accept' then
    if t.status = 'active' and t.asked_role is not null then
      update hochu_social_private.team x set asked_role = null,
          role = case when coalesce((v_data->>'accept')::boolean, false) then t.asked_role else x.role end
       where x.shop_id = v_shop and x.user_id = v_me;
      return '{}'::jsonb;
    end if;
    if t.status is distinct from 'pending' then raise exception 'Приглашение больше не действует' using errcode = 'P0002'; end if;
    if coalesce((v_data->>'accept')::boolean, false) then
      update hochu_social_private.team x set status = 'active', decided_at = null, never = false where x.shop_id = v_shop and x.user_id = v_me;
    else
      update hochu_social_private.team x set status = 'declined', decided_at = now(), never = coalesce((v_data->>'never')::boolean, false)
       where x.shop_id = v_shop and x.user_id = v_me;
    end if;
    return '{}'::jsonb;
  end if;

  -- leave
  if t.status is distinct from 'active' then raise exception 'Ты не в этой команде' using errcode = 'P0002'; end if;
  v_who := gimi_v120_private.shown_name(v_shop, v_me);
  update hochu_social_private.team x set status = 'declined', decided_at = now(), asked_role = null, never = coalesce((v_data->>'never')::boolean, false)
   where x.shop_id = v_shop and x.user_id = v_me;
  insert into public.notifications (recipient_id, title, body)
  values (s.owner_id, 'Сотрудник вышел из команды', v_who || ' больше не в команде магазина «' || left(s.name, 80) || '». Назначенные сделки и заявки вернулись к тебе.');
  return '{}'::jsonb;
end $function$;
revoke all on function public.gimmi_team(text, jsonb) from public, anon;
grant execute on function public.gimmi_team(text, jsonb) to authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %: %', p_fn, v_n, left(p_from, 60); end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Прежние действия — по новым правилам.
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$select t.shop_id,t.role,t.status,s.name from hochu_social_private.team t join hochu_growth_private.shops s on s.id=t.shop_id where t.user_id=v_actor and t.status='pending'$$,
  $$select t.shop_id,coalesce(t.asked_role,t.role) as role,t.status,s.name from hochu_social_private.team t join hochu_growth_private.shops s on s.id=t.shop_id where t.user_id=v_actor and (t.status='pending' or (t.status='active' and t.asked_role is not null))$$);
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$update hochu_social_private.team set status=case when coalesce((p_data->>'accept')::boolean,false) then 'active' else 'declined' end where shop_id=(p_data->>'shop_id')::uuid and user_id=v_actor and status='pending';return '{}'::jsonb;$$,
  $$return public.gimmi_team('accept',p_data);$$);
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$v_user:=(p_data->>'user_id')::uuid;if v_user=v_actor or (select count(*) from hochu_social_private.team where shop_id=v_shop and status in ('pending','active'))>=20 then raise exception 'До 20 сотрудников; себя приглашать не нужно';end if;
   insert into hochu_social_private.team(shop_id,user_id,role) values(v_shop,v_user,p_data->>'role') on conflict(shop_id,user_id) do update set role=excluded.role,status='pending';return '{}'::jsonb;$$,
  $$return public.gimmi_team('invite',p_data);$$);
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$t.user_id,p.display_name as name,t.role,t.status,$$, $$t.user_id,p.display_name as name,t.role,t.status,t.asked_role,t.decided_at,$$);
-- Сотрудник видит действующих коллег; отказы, выходы и приглашения других людей видит только владелец.
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$join public.profiles p on p.id=t.user_id where t.shop_id=v_shop)x$$,
  $$join public.profiles p on p.id=t.user_id where t.shop_id=v_shop and (t.status='active' or hochu_social_private.shop_role(v_shop)=3) order by (t.status='active') desc,(t.status='pending') desc,t.created_at)x$$);

-- Уход из команды (сам, удалён или стал наблюдателем): заявки снимаются с человека, покупателю говорим, кто теперь ведёт сделку.
select pg_temp.patch('gimi_v120_private.team_left()',
  $$          v_name || ' больше не в команде. Сделку ведёшь ты — при необходимости назначь нового ответственного.');$$,
  $$          v_name || case when tg_op = 'UPDATE' and new.status = 'active' then ' теперь наблюдатель' else ' больше не в команде' end || '. Сделку ведёшь ты — при необходимости назначь нового ответственного.');
        perform gimi_v120_private.note((select x.buyer_id from public.deals x where x.id = q.deal_id), q.deal_id, 'Твою сделку ведёт владелец магазина',
          v_name || ' больше не отвечает за неё. Пиши в ту же переписку: она сохранилась, ответит владелец магазина.');$$);
select pg_temp.patch('gimi_v120_private.team_left()',
  $$    update gimi_v120_private.member_settings set can_assign = false$$,
  $$    update hochu_social_private.tasks x set assignee_id = null where x.shop_id = old.shop_id and x.assignee_id = old.user_id;
    update gimi_v120_private.member_settings set can_assign = false$$);

-- Кабинет (п. 504): предложенная действующему сотруднику роль — тоже приглашение.
select pg_temp.patch('public.gimmi_seller_desk()',
  $$'role', t.role) order by s.name)$$, $$'role', coalesce(t.asked_role, t.role), 'change', t.status = 'active') order by s.name)$$);
select pg_temp.patch('public.gimmi_seller_desk()',
  $$where t.user_id = v_me and t.status = 'pending')$$, $$where t.user_id = v_me and (t.status = 'pending' or (t.status = 'active' and t.asked_role is not null)))$$);
