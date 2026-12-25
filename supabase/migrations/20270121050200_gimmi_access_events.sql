-- ГИММИ (новый аудит, пп. 574, 575, 593): события безопасности аккаунта.
-- 575. Сменили пароль или почту, включили или сняли вход с кодом, добавили способ входа — хозяин аккаунта получает
--      уведомление в колокольчик и на устройство. «Тихие часы» на такие уведомления не действуют, отключить их нельзя.
--      Таблицы входа (auth.*) ведёт Supabase Auth, поэтому событие ловит триггер — он только ставит задание в очередь
--      диспетчера (вид outbox:account, как gimmi_outbox.capture), само уведомление пишет обработчик задания.
--      Сбой триггера не мешает смене пароля: ошибка уходит предупреждением в журнал базы.
-- 574. Проверка текущего пароля для форм «Сменить пароль» и «Сменить почту» (gimmi_password_check): не больше пяти
--      неверных попыток за 15 минут.
-- 593. Снятие входа с кодом через поддержку — только с задержкой 72 часа и уведомлением «Попросили снять защиту»
--      с кнопкой отмены (gimmi_mfa_reset). Срабатывает заданием диспетчера access:mfa_reset.
-- Совместимо с выложенным сайтом: новые функции он не вызывает, уведомления показывает как обычные.
-- Откат: supabase/rollback/20270121050200_gimmi_access_events_rollback.sql

-- ===== 574: проверка текущего пароля =====
create table gimmi_access.password_checks (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
create index password_checks_user_idx on gimmi_access.password_checks (user_id, at);
alter table gimmi_access.password_checks enable row level security;

create function public.gimmi_password_check(p_password text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare v uuid := auth.uid(); v_hash text; v_ok boolean;
begin
  if v is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  perform gimi_v144_private.require_aal2();
  delete from gimmi_access.password_checks c where c.user_id = v and c.at < now() - interval '1 day';
  if (select count(*) from gimmi_access.password_checks c where c.user_id = v and c.at > now() - interval '15 minutes') >= 5 then
    raise exception 'Слишком много попыток. Подожди 15 минут и попробуй снова.' using errcode = 'P0001';
  end if;
  select u.encrypted_password into v_hash from auth.users u where u.id = v;
  if p_password is null or char_length(p_password) > 128 or coalesce(v_hash, '') = '' then
    v_ok := false;
  elsif v_hash !~ '^\$2[aby]\$' then
    -- Пароль хранится не так, как его хранит служба входа (bcrypt): сравнить нечем. Это не «неверный пароль» —
    -- попытку не считаем и говорим, что делать.
    raise exception 'Не удалось проверить пароль. Выйди и нажми «Не помню пароль».' using errcode = 'P0001';
  else
    begin
      v_ok := v_hash = extensions.crypt(p_password, v_hash);
    exception when others then
      raise exception 'Не удалось проверить пароль. Выйди и нажми «Не помню пароль».' using errcode = 'P0001';
    end;
  end if;
  if not coalesce(v_ok, false) then insert into gimmi_access.password_checks (user_id) values (v); end if;
  return coalesce(v_ok, false);
end $function$;
revoke all on function public.gimmi_password_check(text) from public, anon;
grant execute on function public.gimmi_password_check(text) to authenticated;

-- ===== 575: события → очередь → уведомление =====
create function gimmi_access.mask(p_email text)
returns text
language sql
immutable
set search_path = ''
as $function$
  select case when p_email is null or pg_catalog.strpos(p_email, '@') < 2 then '***'
    else pg_catalog.left(p_email, 1) || '***' || pg_catalog.substr(p_email, pg_catalog.strpos(p_email, '@')) end
$function$;

create function gimmi_access.enqueue(p_user uuid, p_event text, p_ctx jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $function$
  select gimmi_ops_v151.enqueue('outbox:account',
    jsonb_build_object('user', p_user, 'event', p_event, 'at', pg_catalog.clock_timestamp(), 'ctx', coalesce(p_ctx, '{}'::jsonb)),
    pg_catalog.now(), 'account:' || p_user || ':' || p_event)
$function$;

-- Единственное действие триггера на таблицах входа — запись задания. Обычный вход (last_sign_in_at) и правка профиля
-- (raw_user_meta_data) триггер не запускают: он объявлен только на столбцы пароля и почты.
create function gimmi_access.capture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare v_rest boolean;
begin
  begin
    if tg_table_name = 'users' then
      if new.encrypted_password is distinct from old.encrypted_password and coalesce(old.encrypted_password, '') <> '' then
        perform gimmi_access.enqueue(new.id, 'password');
      end if;
      if new.email is distinct from old.email and coalesce(old.email, '') <> '' then
        perform gimmi_access.enqueue(new.id, 'email', jsonb_build_object('old', old.email));
      elsif coalesce(new.email_change, '') <> '' and new.email_change is distinct from old.email_change then
        perform gimmi_access.enqueue(new.id, 'email_asked', jsonb_build_object('next', new.email_change));
      end if;
    elsif tg_table_name = 'mfa_factors' then
      if tg_op = 'DELETE' then
        if old.status::text = 'verified' then
          v_rest := exists (select 1 from auth.mfa_factors f where f.user_id = old.user_id and f.id <> old.id and f.status = 'verified');
          perform gimmi_access.enqueue(old.user_id, case when v_rest then 'mfa_remove' else 'mfa_off' end);
        end if;
      elsif new.status::text = 'verified' and (tg_op = 'INSERT' or old.status::text is distinct from 'verified') then
        v_rest := exists (select 1 from auth.mfa_factors f where f.user_id = new.user_id and f.id <> new.id and f.status = 'verified');
        perform gimmi_access.enqueue(new.user_id, case when v_rest then 'mfa_add' else 'mfa_on' end);
      end if;
    elsif tg_table_name = 'identities' then
      -- Первый способ входа создаётся при регистрации; уведомляем только о добавленном к уже существующему.
      if new.provider not in ('email', 'phone')
         and exists (select 1 from auth.identities i where i.user_id = new.user_id and i.id <> new.id) then
        perform gimmi_access.enqueue(new.user_id, 'identity', jsonb_build_object('provider', new.provider));
      end if;
    end if;
  exception when others then
    raise warning 'gimmi_access.capture: %', sqlerrm;
  end;
  return null;
end $function$;

create function gimmi_access.notify(p jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := (p ->> 'user')::uuid; v_event text := p ->> 'event'; v_ctx jsonb := coalesce(p -> 'ctx', '{}'::jsonb);
  v_at timestamptz := coalesce((p ->> 'at')::timestamptz, now());
  v_tz text; v_when text; v_title text; v_body text; v_id uuid; v_mail text;
  c_help constant text := ' Это не ты? Нажми «Вернуть доступ»: закроем входы на других устройствах и поможем сменить пароль.';
begin
  select u.email into v_mail from auth.users u where u.id = v_user;
  if not found then return 'аккаунта уже нет'; end if;
  v_tz := coalesce((select s.tz from gimmi_push.prefs s where s.user_id = v_user), 'Europe/Moscow');
  v_when := pg_catalog.to_char(v_at at time zone v_tz, 'DD.MM в HH24:MI') || case when v_tz = 'Europe/Moscow' then ' (мск)' else '' end;
  case v_event
    when 'password' then v_title := 'Безопасность: пароль изменён';
      v_body := 'Пароль изменён ' || v_when || '.' || c_help;
    when 'email' then v_title := 'Безопасность: почта изменена';
      v_body := 'Почта для входа изменена ' || v_when || ': была ' || gimmi_access.mask(v_ctx ->> 'old') || ', стала ' || gimmi_access.mask(v_mail) || '.' || c_help;
    when 'email_asked' then v_title := 'Безопасность: запрошена смена почты';
      v_body := 'Почту для входа попросили сменить на ' || gimmi_access.mask(v_ctx ->> 'next') || ' ' || v_when || '. Она изменится после подтверждения по письму.' || c_help;
    when 'mfa_on' then v_title := 'Безопасность: включён вход с кодом';
      v_body := 'Вход с кодом из приложения включён ' || v_when || '.' || c_help;
    when 'mfa_off' then v_title := 'Безопасность: вход с кодом отключён';
      v_body := 'Вход с кодом из приложения отключён ' || v_when || ': теперь для входа достаточно пароля.' || c_help;
    when 'mfa_add' then v_title := 'Безопасность: добавлено устройство для кодов';
      v_body := 'К аккаунту добавлено ещё одно приложение с кодами входа ' || v_when || '.' || c_help;
    when 'mfa_remove' then v_title := 'Безопасность: удалено устройство для кодов';
      v_body := 'Одно из приложений с кодами входа удалено ' || v_when || '.' || c_help;
    when 'identity' then v_title := 'Безопасность: добавлен способ входа';
      v_body := 'К аккаунту добавлен вход через ' || pg_catalog.left(coalesce(v_ctx ->> 'provider', 'другой сервис'), 40) || ' ' || v_when || '.' || c_help;
    when 'reset_asked' then v_title := 'Безопасность: попросили снять вход с кодом';
      v_body := 'Попросили снять защиту: поддержка отключит вход с кодом '
        || pg_catalog.to_char((v_ctx ->> 'due')::timestamptz at time zone v_tz, 'DD.MM в HH24:MI')
        || case when v_tz = 'Europe/Moscow' then ' (мск)' else '' end || '. Это не ты? Нажми «Отменить».';
    else raise exception 'Неизвестное событие безопасности: %', v_event;
  end case;
  insert into public.notifications (recipient_id, title, body) values (v_user, v_title, v_body) returning id into v_id;
  -- «Тихие часы» и «не чаще раза в час» на эти уведомления не действуют: отложенное общим правилом отправляем сразу.
  delete from gimmi_push.held h where h.user_id = v_user and h.tag = v_id::text;
  if found then perform gimmi_push.deliver(v_user, v_title, v_body, v_id::text); end if;
  return v_event;
end $function$;

revoke all on function gimmi_access.mask(text), gimmi_access.enqueue(uuid, text, jsonb), gimmi_access.capture(), gimmi_access.notify(jsonb)
  from public, anon, authenticated;

insert into gimmi_ops_v151.handlers (kind, fn, timeout, priority, max_attempts) values
  ('outbox:account', 'gimmi_access.notify(jsonb)', interval '30 seconds', 10, 5)
on conflict (kind) do nothing;

create trigger gimmi_access_users after update of encrypted_password, email, email_change on auth.users
  for each row execute function gimmi_access.capture();
-- Таблицы второго кода и способов входа: если у роли, применяющей миграцию, нет права ставить на них триггер, миграция
-- не падает — пишет предупреждение. Проверка: select gimmi_access.selfcheck() -> event_triggers должно быть 3.
do $do$
begin
  create trigger gimmi_access_factors after insert or delete or update of status on auth.mfa_factors
    for each row execute function gimmi_access.capture();
exception when insufficient_privilege then
  raise warning 'gimmi_access: нет права на триггер auth.mfa_factors — уведомлений о входе с кодом не будет (%)', sqlerrm;
end $do$;
do $do$
begin
  create trigger gimmi_access_identities after insert on auth.identities
    for each row execute function gimmi_access.capture();
exception when insufficient_privilege then
  raise warning 'gimmi_access: нет права на триггер auth.identities — уведомлений о новом способе входа не будет (%)', sqlerrm;
end $do$;

-- ===== 593: снятие входа с кодом через поддержку — через 72 часа =====
create table gimmi_access.mfa_resets (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  asked_by uuid references auth.users(id) on delete set null,
  note text not null default '' check (char_length(note) <= 300),
  asked_at timestamptz not null default now(),
  due_at timestamptz not null,
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users(id) on delete set null,
  done_at timestamptz
);
create unique index mfa_resets_open_idx on gimmi_access.mfa_resets (user_id) where done_at is null and cancelled_at is null;
create index mfa_resets_user_idx on gimmi_access.mfa_resets (user_id);
create index mfa_resets_asked_by_idx on gimmi_access.mfa_resets (asked_by);
create index mfa_resets_cancelled_by_idx on gimmi_access.mfa_resets (cancelled_by);
alter table gimmi_access.mfa_resets enable row level security;
revoke all on all tables in schema gimmi_access from public, anon, authenticated;

-- Задание диспетчера: срок наступил и просьбу не отменили — приложения с кодами удаляются (уведомление «вход с кодом
-- отключён» ставит триггер на auth.mfa_factors).
create function gimmi_access.mfa_reset_run(p jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare r gimmi_access.mfa_resets;
begin
  select * into r from gimmi_access.mfa_resets where id = (p ->> 'id')::bigint for update;
  if not found then return 'просьбы уже нет'; end if;
  if r.cancelled_at is not null then return 'отменена'; end if;
  if r.done_at is not null then return 'уже выполнена'; end if;
  if r.due_at > now() then
    perform gimmi_ops_v151.enqueue('access:mfa_reset', jsonb_build_object('id', r.id), r.due_at, 'mfa_reset:' || r.id);
    return 'срок не наступил';
  end if;
  delete from auth.mfa_factors f where f.user_id = r.user_id;
  update gimmi_access.mfa_resets set done_at = now() where id = r.id;
  return 'защита снята';
end $function$;
revoke all on function gimmi_access.mfa_reset_run(jsonb) from public, anon, authenticated;
insert into gimmi_ops_v151.handlers (kind, fn, timeout, priority, max_attempts) values
  ('access:mfa_reset', 'gimmi_access.mfa_reset_run(jsonb)', interval '30 seconds', 20, 5)
on conflict (kind) do nothing;

-- p_action: state — своя просьба; cancel — отменить (сам человек или поддержка, p_data.user);
--           request — владелец площадки просит снять защиту у p_data.user (через 72 часа); list — открытые просьбы
--           (модератор и владелец); state с p_data.user — просьба и недавние события аккаунта (модератор и владелец).
create function public.gimmi_mfa_reset(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid(); v_user uuid; r gimmi_access.mfa_resets; v_staff boolean := false; v_level text;
  c_user constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  -- У кого защита включена, тот управляет просьбой только после входа с кодом: одного пароля мало.
  perform gimi_v144_private.require_aal2();
  if p_action in ('request', 'list') or (p_data ? 'user') then
    v_level := gimmi_v156_private.admin_level(); -- отказ, если не модератор и не владелец
    -- Снять чужую защиту просит только владелец площадки (как «Ограничить» и «Назначить модератором» в панели);
    -- модератор видит просьбы и может отменить.
    if p_action = 'request' and v_level <> 'owner' then
      raise exception 'Снять вход с кодом может только владелец площадки' using errcode = '42501';
    end if;
    v_staff := true;
  end if;
  if p_data ? 'user' then
    if coalesce(p_data ->> 'user', '') !~ c_user then raise exception 'Некорректный пользователь' using errcode = '22023'; end if;
    v_user := (p_data ->> 'user')::uuid;
  else
    v_user := v_uid;
  end if;

  if p_action = 'list' then
    return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'user', x.user_id, 'name', pr.display_name,
        'asked_at', x.asked_at, 'due_at', x.due_at, 'note', x.note) order by x.due_at)
      from gimmi_access.mfa_resets x left join public.profiles pr on pr.id = x.user_id
      where x.done_at is null and x.cancelled_at is null), '[]'::jsonb);
  end if;

  select * into r from gimmi_access.mfa_resets x where x.user_id = v_user and x.done_at is null and x.cancelled_at is null;
  if p_action = 'state' then
    return jsonb_build_object('pending', r.id is not null, 'asked_at', r.asked_at, 'due_at', r.due_at,
      'enabled', gimi_v144_private.mfa_enabled(v_user))
      -- Поддержке — что недавно меняли в аккаунте (памятка docs/support-mfa-reset.md): свежая смена пароля или почты
      -- перед просьбой снять защиту похожа на захват аккаунта. Только названия событий и даты.
      || case when v_staff then jsonb_build_object('recent', coalesce((
           select jsonb_agg(jsonb_build_object('title', pg_catalog.replace(e.title, 'Безопасность: ', ''), 'at', e.created_at) order by e.created_at desc)
           from (select n.title, n.created_at from public.notifications n
                 where n.recipient_id = v_user and n.title like 'Безопасность: %' and n.created_at > now() - interval '30 days'
                 order by n.created_at desc limit 8) e), '[]'::jsonb))
         else '{}'::jsonb end;
  elsif p_action = 'cancel' then
    if r.id is null then return jsonb_build_object('ok', true, 'changed', false); end if;
    update gimmi_access.mfa_resets set cancelled_at = now(), cancelled_by = v_uid where id = r.id;
    return jsonb_build_object('ok', true, 'changed', true);
  elsif p_action = 'request' then
    if v_user = v_uid then raise exception 'Свою защиту отключи в настройках: «Безопасность»' using errcode = '22023'; end if;
    if not gimi_v144_private.mfa_enabled(v_user) then raise exception 'У этого аккаунта вход с кодом не включён' using errcode = '22023'; end if;
    if r.id is not null then return jsonb_build_object('ok', true, 'changed', false, 'due_at', r.due_at); end if;
    insert into gimmi_access.mfa_resets (user_id, asked_by, note, due_at)
    values (v_user, v_uid, left(btrim(coalesce(p_data ->> 'note', '')), 300), now() + interval '72 hours')
    returning * into r;
    perform gimmi_ops_v151.enqueue('access:mfa_reset', jsonb_build_object('id', r.id), r.due_at, 'mfa_reset:' || r.id);
    perform gimmi_access.enqueue(v_user, 'reset_asked', jsonb_build_object('due', r.due_at));
    return jsonb_build_object('ok', true, 'changed', true, 'due_at', r.due_at);
  end if;
  raise exception 'Неизвестное действие' using errcode = '22023';
end $function$;
revoke all on function public.gimmi_mfa_reset(text, jsonb) from public, anon;
grant execute on function public.gimmi_mfa_reset(text, jsonb) to authenticated;
