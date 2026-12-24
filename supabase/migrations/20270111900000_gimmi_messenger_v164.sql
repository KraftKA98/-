-- ГИММИ 164.3.90 (аудит, п. 290): уведомления в Telegram — второй канал рядом с уведомлениями на устройство.
-- В мессенджер уходит только вид события («Новое предложение по твоему желанию») и ссылка на сайт: ни имён, ни цен, ни текста сообщений.
-- Привязка — одноразовым кодом из настроек уведомлений; отключить можно на сайте, командой /stop или заблокировав бота.
-- Каналы VK и MAX предусмотрены в таблице, отправка пока только в Telegram.
-- Тихие часы и «не чаще раза в час» — общие с уведомлениями на устройство (gimmi_push.route).
-- Откат: supabase/rollback/20270111900000_gimmi_messenger_v164_rollback.sql
insert into gimmi_v156_private.flags (key, enabled, needs_edition, description) values
  ('messenger_notify', false, true, 'п. 290: уведомления в Telegram. Уходит номер чата и вид события, без имён, цен и текста; нужен ключ бота в секретах функции gimmi-telegram')
on conflict (key) do nothing;

create schema gimmi_messenger;
revoke all on schema gimmi_messenger from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_messenger', 'notify', 'cascade', 'Уведомления в мессенджере: привязка, очередь')
on conflict (schema_name) do nothing;

-- token — пропуск базы к функции gimmi-telegram; hook_secret Telegram присылает в заголовке каждого сообщения боту.
create table gimmi_messenger.settings (
  id boolean primary key default true check (id),
  token text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  hook_secret text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  bot text not null default '' check (bot ~ '^[A-Za-z0-9_]{0,40}$')
);
insert into gimmi_messenger.settings default values;
create table gimmi_messenger.links (
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null check (channel in ('telegram', 'vk', 'max')),
  address text not null,
  linked_at timestamptz not null default now(),
  primary key (user_id, channel),
  unique (channel, address)
);
create table gimmi_messenger.codes (
  code_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null check (channel in ('telegram', 'vk', 'max')),
  created_at timestamptz not null default now()
);
create index codes_user_idx on gimmi_messenger.codes (user_id);
create table gimmi_messenger.queue (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null,
  body text not null,
  created_at timestamptz not null default now(),
  taken_at timestamptz,
  tries smallint not null default 0
);
create index queue_user_idx on gimmi_messenger.queue (user_id);
alter table gimmi_messenger.settings enable row level security;
alter table gimmi_messenger.links enable row level security;
alter table gimmi_messenger.codes enable row level security;
alter table gimmi_messenger.queue enable row level security;
revoke all on all tables in schema gimmi_messenger from public, anon, authenticated;

-- Вид события по заголовку уведомления. Сам заголовок и текст за пределы базы не выходят.
create function gimmi_messenger.kind(p_title text)
returns text language sql immutable set search_path = '' as $function$
  select case
    when p_title ilike 'Входящий звонок%' then null -- звонок к моменту чтения уже закончится
    when p_title ilike 'Новое предложение%' then 'Новое предложение по твоему желанию'
    when p_title ilike '%сообщени%' then 'Новое сообщение'
    when p_title ilike 'Подходящая заявка%' then 'Появилось желание по твоей подписке'
    when p_title ilike '%сделк%' or p_title ilike '%выбра%' then 'Новости по сделке'
    when p_title ilike '%встреч%' then 'Новости по встрече'
    when p_title ~ '^ГИММИ: новых уведомлений — \d+$' then regexp_replace(p_title, '^ГИММИ: новых', 'Новых')
    else 'Новое уведомление' end;
$function$;

create function gimmi_messenger.ping(p_action text)
returns void language sql security definer set search_path = '' as $function$
  select net.http_post(url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimmi-telegram',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-gimmi-token', s.token),
    body := jsonb_build_object('action', p_action), timeout_milliseconds := 20000) from gimmi_messenger.settings s;
$function$;

-- Положить уведомление в очередь и разбудить функцию. Такое же, ещё не отправленное, второй раз не кладём.
create function gimmi_messenger.send(p_user uuid, p_title text)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_body text := gimmi_messenger.kind(p_title); v_n integer;
begin
  if v_body is null or not gimmi_v156_private.flag('messenger_notify') then return; end if;
  insert into gimmi_messenger.queue (user_id, channel, body)
  select l.user_id, l.channel, v_body from gimmi_messenger.links l
   where l.user_id = p_user and l.channel = 'telegram'
     and not exists (select 1 from gimmi_messenger.queue q where q.user_id = l.user_id and q.channel = l.channel and q.body = v_body);
  get diagnostics v_n = row_count;
  if v_n > 0 then perform gimmi_messenger.ping('send'); end if;
end $function$;

-- Раз в 5 минут: дослать задержавшееся, выбросить устаревшее, один раз узнать имя бота и подписаться на его сообщения.
create function gimmi_messenger.sweep()
returns void language plpgsql security definer set search_path = '' as $function$
begin
  delete from gimmi_messenger.codes where created_at < now() - interval '15 minutes';
  delete from gimmi_messenger.queue where created_at < now() - interval '3 hours' or tries >= 5;
  if not gimmi_v156_private.flag('messenger_notify') then return; end if;
  if exists (select 1 from gimmi_messenger.settings where bot = '') then perform gimmi_messenger.ping('setup'); end if;
  if exists (select 1 from gimmi_messenger.queue where taken_at is null or taken_at < now() - interval '2 minutes') then perform gimmi_messenger.ping('send'); end if;
end $function$;
insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, guard, description)
values ('gimmi-messenger-notify', 'gimmi_messenger.sweep()', interval '5 minutes', 45, true, '2026-01-01 00:04:00+00',
        'exists (select 1 from gimmi_v156_private.flags where key = ''messenger_notify'' and enabled) or exists (select 1 from gimmi_messenger.queue) or exists (select 1 from gimmi_messenger.codes)',
        'п. 290: дослать уведомления в Telegram, убрать просроченные коды')
on conflict (name) do nothing;

-- Пользователь: состояние, код привязки, отключение.
create function public.gimmi_messenger(p_action text default 'state', p_channel text default 'telegram')
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_uid uuid := auth.uid(); v_code text; v_bot text := (select bot from gimmi_messenger.settings);
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if p_action = 'unlink' then
    delete from gimmi_messenger.links where user_id = v_uid and channel = p_channel;
    delete from gimmi_messenger.queue where user_id = v_uid and channel = p_channel;
  elsif p_action = 'code' then
    if not gimmi_v156_private.flag('messenger_notify') or v_bot = '' or p_channel <> 'telegram' then
      raise exception 'Уведомления в Telegram пока не подключены' using errcode = 'P0001';
    end if;
    if (select count(*) from gimmi_messenger.codes where user_id = v_uid and created_at > now() - interval '15 minutes') >= 5 then
      raise exception 'Слишком много попыток. Подожди 15 минут' using errcode = 'P0001';
    end if;
    v_code := encode(extensions.gen_random_bytes(16), 'hex');
    insert into gimmi_messenger.codes (code_hash, user_id, channel) values (encode(extensions.digest(v_code, 'sha256'), 'hex'), v_uid, p_channel);
    return jsonb_build_object('url', 'https://t.me/' || v_bot || '?start=' || v_code, 'minutes', 15);
  elsif p_action <> 'state' then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  return jsonb_build_object('on', gimmi_v156_private.flag('messenger_notify') and v_bot <> '',
    'links', coalesce((select jsonb_agg(jsonb_build_object('channel', l.channel, 'at', l.linked_at)) from gimmi_messenger.links l where l.user_id = v_uid), '[]'::jsonb));
end $function$;

-- Серверная функция gimmi-telegram. token — пропуск базы, hook — секрет Telegram; каждое действие принимает только свой.
create function public.gimmi_messenger_hook(p_secret text, p_action text, p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare s gimmi_messenger.settings; v_user uuid; v_chat text := p_data ->> 'chat'; v_items jsonb;
begin
  select * into s from gimmi_messenger.settings;
  if p_secret is distinct from (case when p_action in ('take', 'done', 'setup', 'bot') then s.token else s.hook_secret end) then
    return jsonb_build_object('ok', false, 'reason', 'secret');
  end if;
  if p_action = 'setup' then
    return jsonb_build_object('ok', gimmi_v156_private.flag('messenger_notify'), 'hook_secret', s.hook_secret);
  elsif p_action = 'bot' then
    update gimmi_messenger.settings set bot = p_data ->> 'bot';
  elsif p_action = 'take' then
    if not gimmi_v156_private.flag('messenger_notify') then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
    with t as (
      update gimmi_messenger.queue q set taken_at = now(), tries = q.tries + 1
       where q.id in (select x.id from gimmi_messenger.queue x where (x.taken_at is null or x.taken_at < now() - interval '2 minutes') and x.tries < 5
                       order by x.id limit 25 for update skip locked)
      returning q.id, q.user_id, q.channel, q.body)
    select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'chat', l.address, 'text', t.body) order by t.id), '[]'::jsonb) into v_items
      from t join gimmi_messenger.links l on l.user_id = t.user_id and l.channel = t.channel;
    return jsonb_build_object('ok', true, 'items', v_items);
  elsif p_action = 'done' then
    delete from gimmi_messenger.queue where id in (select value::bigint from jsonb_array_elements_text(coalesce(p_data -> 'sent', '[]'::jsonb)));
    -- Бота заблокировали: привязка снимается, очередь — вместе с ней.
    for v_user in delete from gimmi_messenger.links where channel = 'telegram'
      and address in (select value from jsonb_array_elements_text(coalesce(p_data -> 'gone', '[]'::jsonb))) returning user_id loop
      delete from gimmi_messenger.queue where user_id = v_user and channel = 'telegram';
    end loop;
  elsif p_action = 'link' then
    if v_chat is null or v_chat !~ '^\d{1,20}$' or not gimmi_v156_private.flag('messenger_notify') then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
    delete from gimmi_messenger.codes where code_hash = encode(extensions.digest(coalesce(p_data ->> 'code', ''), 'sha256'), 'hex') and channel = 'telegram'
      and created_at > now() - interval '15 minutes' returning user_id into v_user;
    if v_user is null then return jsonb_build_object('ok', false, 'reason', 'code'); end if;
    -- Один чат — один аккаунт: новая привязка снимает прежнюю.
    delete from gimmi_messenger.links where channel = 'telegram' and address = v_chat;
    insert into gimmi_messenger.links (user_id, channel, address) values (v_user, 'telegram', v_chat)
    on conflict (user_id, channel) do update set address = excluded.address, linked_at = now();
  elsif p_action = 'stop' then
    delete from gimmi_messenger.links where channel = 'telegram' and address = v_chat returning user_id into v_user;
    delete from gimmi_messenger.queue where user_id = v_user and channel = 'telegram';
    return jsonb_build_object('ok', true, 'was', v_user is not null);
  else
    return jsonb_build_object('ok', false, 'reason', 'action');
  end if;
  return jsonb_build_object('ok', true);
end $function$;

-- Доставка: устройство и мессенджер. Раньше без подписки устройства уведомление дальше не шло.
create function gimmi_push.deliver(p_user uuid, p_title text, p_body text, p_tag text)
returns void language plpgsql security definer set search_path = '' as $function$
begin
  perform gimi_private.push_dispatch_v67(p_user, p_title, p_body, p_tag);
  perform gimmi_messenger.send(p_user, p_title);
end $function$;
do $patch$
declare v text; f regprocedure; n integer;
begin
  v := pg_get_functiondef('gimmi_push.route(uuid,text,text,text,boolean,boolean)'::regprocedure);
  if position('where s.user_id = p_user) then return; end if;' in v) = 0 then raise exception 'Не найдено место правки: gimmi_push.route'; end if;
  execute replace(v, 'where s.user_id = p_user) then return; end if;',
    'where s.user_id = p_user)
    and not exists (select 1 from gimmi_messenger.links l where l.user_id = p_user) then return; end if;');
  foreach f in array array['gimmi_push.route(uuid,text,text,text,boolean,boolean)'::regprocedure, 'gimmi_push.flush()'::regprocedure] loop
    v := pg_get_functiondef(f);
    n := (length(v) - length(replace(v, 'gimi_private.push_dispatch_v67(', ''))) / length('gimi_private.push_dispatch_v67(');
    if n <> (case when f = 'gimmi_push.flush()'::regprocedure then 2 else 1 end) then raise exception 'Ожидались другие вызовы доставки: %', f; end if;
    execute replace(v, 'gimi_private.push_dispatch_v67(', 'gimmi_push.deliver(');
  end loop;
end $patch$;

revoke all on all functions in schema gimmi_messenger from public, anon, authenticated;
revoke all on function gimmi_push.deliver(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.gimmi_messenger(text, text) from public, anon;
revoke all on function public.gimmi_messenger_hook(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.gimmi_messenger(text, text) to authenticated;
grant execute on function public.gimmi_messenger_hook(text, text, jsonb) to service_role;
comment on function public.gimmi_messenger(text, text) is 'Уведомления в мессенджере: состояние, код привязки, отключение';
