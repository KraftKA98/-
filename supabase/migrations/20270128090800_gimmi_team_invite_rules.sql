-- ГИММИ: аудит 116, п. 709 — приглашение в команду магазина и чёрный список.
-- Было: заблокированный владелец магазина мог звать тебя снова и снова, каждый повтор — новое уведомление.
-- Стало: 1) чёрный список любой стороны — общий отказ «Пригласить этого человека нельзя»; смену роли того, кто уже в команде,
-- это не запрещает; 2) такое же приглашение уже ждёт ответа — ответ already, уведомления нет; 3) пока приглашение не прочитано,
-- другая роль или повтор после отмены правят прежнее уведомление, а не добавляют новое.

set local lock_timeout = '2s';
CREATE OR REPLACE FUNCTION public.gimmi_team(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if p_action is null or p_action not in ('invite', 'accept', 'leave', 'link', 'links', 'link_revoke', 'link_view', 'link_accept') then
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
    -- П. 704: кого владелец убрал, того прежние ссылки не вернут; созданная после удаления — работает.
    if exists (select 1 from hochu_social_private.team x where x.shop_id = v_shop and x.user_id = v_me and x.status = 'removed' and coalesce(x.decided_at, x.created_at) >= l.created_at) then
      raise exception 'Ссылка больше не действует. Попроси владельца магазина прислать новую' using errcode = 'P0002';
    end if;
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

  -- П. 704: действующие ссылки владельца — список и отзыв (одной или всех). Сам код нигде не хранится, поэтому виден отпечаток.
  if p_action in ('links', 'link_revoke') then
    if s.owner_id <> v_me then raise exception 'Ссылками управляет владелец магазина' using errcode = '42501'; end if;
    if p_action = 'link_revoke' then
      delete from hochu_social_private.gimmi_team_links x where x.shop_id = v_shop
        and (coalesce((v_data->>'all')::boolean, false) or x.token_hash = v_data->>'id');
    end if;
    return coalesce((select jsonb_agg(jsonb_build_object('id', x.token_hash, 'role', x.role, 'created_at', x.created_at, 'expires_at', x.expires_at) order by x.created_at desc)
      from hochu_social_private.gimmi_team_links x where x.shop_id = v_shop and x.expires_at > now()), '[]'::jsonb);
  end if;

  if p_action = 'link' then
    delete from hochu_social_private.gimmi_team_links x where x.shop_id = v_shop and x.expires_at <= now();
    if (select count(*) from hochu_social_private.gimmi_team_links x where x.shop_id = v_shop) >= 20 then
      raise exception 'У магазина уже 20 действующих ссылок. Отзови лишние или подожди неделю' using errcode = 'P0001';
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
        insert into public.notifications (recipient_id, kind, ref, title, body)
        values (v_user, 'team', v_shop, 'Роль в команде изменена', 'Магазин «' || left(s.name, 80) || '»: теперь ты наблюдатель. Сделки и заявки снова ведёт владелец.');
      elsif t.asked_role = v_role then
        return jsonb_build_object('status', 'active', 'already', true); -- п. 709: предложение роли уже ждёт ответа
      else
        update hochu_social_private.team x set asked_role = v_role where x.shop_id = v_shop and x.user_id = v_user;
        perform gimmi_outbox.tell(v_user, 'invite', v_shop, 'Приглашение в команду', '«' || left(s.name, 80) || '» предлагает тебе новую роль в команде: менеджер. Прими приглашение или откажись — до ответа ты остаёшься наблюдателем.', p_once => interval '1 day');
      end if;
      return jsonb_build_object('status', 'active');
    end if;
    -- П. 709: чёрный список любой из сторон. Ответ общий: по нему не видно, кто кого заблокировал.
    if hochu_workspace_private.blocked(v_me, v_user) then raise exception 'Пригласить этого человека нельзя' using errcode = '42501'; end if;
    if t.status = 'pending' and t.role = v_role then return jsonb_build_object('status', 'pending', 'already', true); end if;
    if t.never then raise exception 'Этот человек попросил не приглашать его в магазин' using errcode = 'P0001'; end if;
    if t.status = 'declined' and coalesce(t.decided_at, '-infinity') > now() - interval '30 days' then
      raise exception 'Человек отказался или вышел из команды. Позвать снова можно с %', to_char(t.decided_at + interval '30 days', 'DD.MM.YYYY') using errcode = 'P0001';
    end if;
    if (select count(*) from hochu_social_private.team x where x.shop_id = v_shop and x.status in ('pending', 'active') and x.user_id <> v_user) >= 20 then
      raise exception 'До 20 сотрудников; себя приглашать не нужно' using errcode = 'P0001';
    end if;
    insert into hochu_social_private.team (shop_id, user_id, role) values (v_shop, v_user, v_role)
    on conflict (shop_id, user_id) do update set role = excluded.role, status = 'pending', asked_role = null, decided_at = null;
    -- Прошлое приглашение не прочитано (позвали с другой ролью, отменили и позвали снова) — правим его, второе не шлём.
    v_who := '«' || left(s.name, 80) || '» приглашает тебя в команду магазина: роль — ' || case v_role when 'manager' then 'менеджер' else 'наблюдатель' end || '. Прими приглашение или откажись.';
    update public.notifications n set body = v_who where n.recipient_id = v_user and n.kind = 'invite' and n.ref = v_shop and n.title = 'Приглашение в команду' and n.read_at is null;
    perform gimmi_outbox.tell(v_user, 'invite', v_shop, 'Приглашение в команду', v_who, p_once => interval '7 days');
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
    insert into public.notifications (recipient_id, kind, ref, title, body)
    values (s.owner_id, 'team', v_shop, 'Новый сотрудник в команде', gimi_v120_private.shown_name(v_shop, v_me) || ' теперь в команде магазина «' || left(s.name, 80) || '».');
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
    perform gimmi_outbox.tell(s.owner_id, 'team', v_shop, case when coalesce((v_data->>'accept')::boolean, false) then 'Приглашение в команду принято' else 'Приглашение в команду отклонено' end,
      '«' || left(gimi_v120_private.shown_name(v_shop, v_me), 80) || '» ' || case when coalesce((v_data->>'accept')::boolean, false) then 'теперь в команде' else 'не будет работать в команде' end || ' магазина «' || left(s.name, 80) || '».');
    return '{}'::jsonb;
  end if;

  -- leave
  if t.status is distinct from 'active' then raise exception 'Ты не в этой команде' using errcode = 'P0002'; end if;
  v_who := gimi_v120_private.shown_name(v_shop, v_me);
  update hochu_social_private.team x set status = 'declined', decided_at = now(), asked_role = null, never = coalesce((v_data->>'never')::boolean, false)
   where x.shop_id = v_shop and x.user_id = v_me;
  insert into public.notifications (recipient_id, kind, ref, title, body)
  values (s.owner_id, 'team', v_shop, 'Сотрудник вышел из команды', v_who || ' больше не в команде магазина «' || left(s.name, 80) || '». Назначенные сделки и заявки вернулись к тебе.');
  return '{}'::jsonb;
end $function$;
