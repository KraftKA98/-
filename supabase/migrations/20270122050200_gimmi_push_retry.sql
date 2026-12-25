-- Новый аудит, п. 530: уведомление на устройство не теряется из-за короткого сбоя службы доставки, а «Проверить»
-- отвечает по факту.
--
-- Было: база один раз звала функцию gimi-push-v67 и ответ не читала. Служба браузера ответила «слишком часто» —
-- уведомление пропало без следа.
-- Стало: у каждой отправки есть запись gimmi_push.sends с ключом доставки. Функция присылает отчёт по каждому
-- устройству: доставлено, адрес устарел, повторить позже. Повтор делает задача диспетчера gimmi-push-retry
-- (раз в минуту, только когда есть что повторять): не больше трёх попыток и не дольше 30 минут (вызов — 40 секунд),
-- пауза — минута, затем пять минут, либо столько, сколько попросила служба (до 10 минут).
-- Дважды одно уведомление не уходит: повтор идёт только на устройства, которые не подтвердили доставку; одна метка
-- уведомления у человека — одна отправка (уникальный индекс); если функция отработала, но отчёт не дошёл, итог берётся
-- из её ответа базе, а когда не ясно, успела ли она отправить, — повтора нет.
-- Текст уведомления в записи стирается, как только отправка закончена; сами записи живут трое суток (счёт «за сутки»
-- в CONTROL → «Здоровье»).
--
-- Порядок выкладки любой. Прежняя функция (без отчётов) с этой базой работает как раньше: одна попытка, итог —
-- по числам из её ответа, повторов нет. Новая функция с прежней базой тоже работает как раньше.
-- Уже выложенный сайт: вызывает gimi_push_v67 с прежними параметрами; «Проверить» без адреса устройства шлёт на все
-- устройства, как раньше.
-- Откат: supabase/rollback/20270122050200_gimmi_push_retry_rollback.sql

create table gimmi_push.sends (
  id uuid primary key default gen_random_uuid(),   -- ключ доставки: уходит в функцию и возвращается в её отчёте
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '',
  body text not null default '',
  tag text,
  state text not null default 'wait' check (state in ('wait', 'sent', 'lost', 'gone')),
  tries smallint not null default 0,
  pending uuid[] not null default '{}',             -- подписки, которые ещё не подтвердили доставку
  delivered smallint not null default 0,            -- сколько устройств подтвердили
  request_id bigint,                                -- запрос pg_net последней попытки
  reported boolean not null default false,          -- отчёт о последней попытке получен
  why text,
  until timestamptz not null,                       -- после этого времени не повторяем
  next_at timestamptz not null default now(),
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
comment on table gimmi_push.sends is 'Отправки уведомлений на устройство: ключ доставки, попытки, итог (новый аудит, п. 530)';
create unique index sends_once_idx on gimmi_push.sends (user_id, tag) where tag is not null and tag <> 'test';
create index sends_wait_idx on gimmi_push.sends (next_at) where state = 'wait';
create index sends_user_idx on gimmi_push.sends (user_id);
create index sends_created_idx on gimmi_push.sends (created_at);
alter table gimmi_push.sends enable row level security;
revoke all on table gimmi_push.sends from public, anon, authenticated;

-- Закрыть отправку. Доставлено хоть на одно устройство — «отправлено», иначе переданный итог.
create function gimmi_push.close(p_send uuid, p_state text, p_why text)
returns void language sql security definer set search_path = '' as $function$
  update gimmi_push.sends
     set state = case when delivered > 0 then 'sent' else p_state end, why = left(p_why, 80), done_at = now(),
         title = '', body = '', pending = '{}'
   where id = p_send and state = 'wait';
$function$;

-- Попытка: запрос к функции с подписками, которые ещё не подтвердили доставку.
create function gimmi_push.post(p_send uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare
  s gimmi_push.sends; v_subs jsonb; v_secret text; v_priv text; v_pub text; v_req bigint;
begin
  select * into s from gimmi_push.sends where id = p_send and state = 'wait' for update;
  if not found then return; end if;
  select jsonb_agg(jsonb_build_object('id', x.id, 'endpoint', x.endpoint, 'p256dh', x.p256dh, 'auth', x.auth)) into v_subs
    from gimi_private.push_subscriptions_v67 x where x.id = any(s.pending) and x.user_id = s.user_id;
  if v_subs is null then perform gimmi_push.close(s.id, 'gone', 'подписок не осталось'); return; end if;
  v_secret := gimmi_v157_private.push_secret('hook_secret');
  v_priv := gimmi_v157_private.push_secret('vapid_private');
  v_pub := gimmi_v157_private.push_secret('vapid_public');
  if v_secret is null or v_priv is null or v_pub is null then perform gimmi_push.close(s.id, 'lost', 'нет ключей отправки'); return; end if;
  v_req := net.http_post(
    url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimi-push-v67',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('secret', v_secret, 'vapid', jsonb_build_object('public', v_pub, 'private', v_priv),
      'subs', v_subs, 'title', s.title, 'body', s.body, 'tag', s.tag, 'key', s.id, 'try', s.tries + 1),
    timeout_milliseconds := 25000);
  update gimmi_push.sends set tries = tries + 1, request_id = v_req, reported = false, posted_at = now(),
         next_at = now() + interval '90 seconds'
   where id = s.id;
end $function$;

-- Новая отправка. p_subs — только эти подписки («Проверить» на одном устройстве); null — все устройства человека.
-- Возвращает ключ доставки или null, если отправлять некому либо это уведомление уже отправлялось.
create function gimmi_push.send(p_user uuid, p_title text, p_body text, p_tag text, p_subs uuid[] default null)
returns uuid language plpgsql security definer set search_path = '' as $function$
declare v_ids uuid[]; v_id uuid;
begin
  select array_agg(s.id) into v_ids
    from (select id from gimi_private.push_subscriptions_v67
           where user_id = p_user and (p_subs is null or id = any(p_subs)) order by created_at desc limit 10) s;
  if v_ids is null then return null; end if;
  insert into gimmi_push.sends (user_id, title, body, tag, pending, until)
  values (p_user, left(coalesce(p_title, 'ГИММИ'), 120), left(coalesce(p_body, ''), 300), p_tag, v_ids,
          now() + case when p_title = 'Входящий звонок' then interval '40 seconds' else interval '30 minutes' end)
  on conflict (user_id, tag) where tag is not null and tag <> 'test' do nothing
  returning id into v_id;
  if v_id is null then return null; end if;
  perform gimmi_push.post(v_id);
  return v_id;
end $function$;

-- Прежняя точка входа (gimmi_push.deliver и «Проверить» у прежнего сайта) — теперь через запись отправки.
create or replace function gimi_private.push_dispatch_v67(p_user uuid, p_title text, p_body text, p_tag text)
returns void language plpgsql security definer set search_path = '' as $function$
begin
  perform gimmi_push.send(p_user, p_title, p_body, p_tag);
end $function$;

-- Отчёт функции о попытке: { key, try, ok: [id подписки…], gone: […], retry: […], after: секунд, why }.
-- Приходит через gimi_push_hook_v67, а если тот вызов не удался — читается из ответа функции (поле report).
create function gimmi_push.report(p_report jsonb)
returns void language plpgsql security definer set search_path = '' as $function$
declare
  s gimmi_push.sends; v_ok uuid[]; v_gone uuid[]; v_retry uuid[]; v_after integer := 0; v_pause interval; v_why text;
begin
  if coalesce(p_report->>'key', '') !~ '^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$' then return; end if;
  select * into s from gimmi_push.sends where id = (p_report->>'key')::uuid for update;
  -- Отчёт о прежней попытке или повторный отчёт ничего не меняет.
  if not found or s.state <> 'wait' or s.reported or coalesce(p_report->>'try', '') <> s.tries::text then return; end if;
  select coalesce(array_agg(p) filter (where p::text in (select jsonb_array_elements_text(case when jsonb_typeof(p_report->'ok') = 'array' then p_report->'ok' else '[]'::jsonb end))), '{}'),
         coalesce(array_agg(p) filter (where p::text in (select jsonb_array_elements_text(case when jsonb_typeof(p_report->'gone') = 'array' then p_report->'gone' else '[]'::jsonb end))), '{}'),
         coalesce(array_agg(p) filter (where p::text in (select jsonb_array_elements_text(case when jsonb_typeof(p_report->'retry') = 'array' then p_report->'retry' else '[]'::jsonb end))), '{}')
    into v_ok, v_gone, v_retry from unnest(s.pending) p;
  if cardinality(v_gone) > 0 then
    delete from gimi_private.push_subscriptions_v67 where id = any(v_gone) and user_id = s.user_id;
  end if;
  if coalesce(p_report->>'after', '') ~ '^\d{1,6}$' then v_after := least((p_report->>'after')::integer, 600); end if;
  v_pause := greatest(make_interval(secs => v_after), case when s.tries >= 2 then interval '5 minutes' else interval '1 minute' end);
  v_why := nullif(left(coalesce(p_report->>'why', ''), 60), '');
  update gimmi_push.sends
     set delivered = delivered + cardinality(v_ok), pending = v_retry, reported = true, why = v_why, next_at = now() + v_pause
   where id = s.id;
  if cardinality(v_retry) = 0 then
    perform gimmi_push.close(s.id,
      case when cardinality(v_gone) > 0 and cardinality(v_gone) = cardinality(s.pending) then 'gone' else 'lost' end,
      coalesce(v_why, case when cardinality(v_gone) > 0 then 'адрес устарел' end));
  elsif s.tries >= 3 or now() + v_pause > s.until then
    perform gimmi_push.close(s.id, 'lost', 'попытки закончились' || coalesce(': ' || v_why, ''));
  end if;
end $function$;

-- Задача диспетчера: повторить то, что служба доставки попросила повторить, и разобрать попытки без отчёта.
create function gimmi_push.retry()
returns integer language plpgsql security definer set search_path = '' as $function$
declare
  s gimmi_push.sends; j jsonb; v jsonb; v_why text; v_queued boolean; v_n integer := 0;
begin
  for s in select * from gimmi_push.sends where state = 'wait' and next_at <= now() order by next_at limit 200 for update skip locked loop
    v_why := null;
    if not s.reported then
      -- Отчёта о последней попытке нет: смотрим, что функция ответила на сам запрос.
      j := null;
      if s.request_id is not null and to_regclass('net._http_response') is not null then
        execute 'select to_jsonb(r) from net._http_response r where r.id = $1 limit 1' into j using s.request_id;
      end if;
      if j is not null and j->>'status_code' = '200' then
        -- Функция отработала. Новая повторяет отчёт в ответе; у прежней в ответе только числа, и повтор
        -- был бы вторым уведомлением тем, кому оно уже пришло.
        begin v := (j->>'content')::jsonb; exception when others then v := null; end;
        if jsonb_typeof(v) = 'object' and v->'report'->>'key' = s.id::text then
          perform gimmi_push.report(v->'report');
          if exists (select 1 from gimmi_push.sends x where x.id = s.id and x.reported) then continue; end if;
        end if;
        update gimmi_push.sends set delivered = case when coalesce(v->>'sent', '') ~ '^\d{1,3}$' then (v->>'sent')::smallint else 0 end where id = s.id;
        perform gimmi_push.close(s.id,
          case when coalesce(v->>'gone', '') ~ '^[1-9]\d{0,2}$' and coalesce(v->>'errors', '0') = '0' then 'gone' else 'lost' end, 'без отчёта');
        continue;
      elsif j is not null and j->>'status_code' is not null then
        v_why := 'функция: ' || (j->>'status_code');     -- отказ или сбой запуска: ничего не отправлено
      elsif j is not null and coalesce(j->>'timed_out', '') = 'true' then
        -- Функция не ответила за отведённое время и могла успеть отправить: повтор был бы вторым уведомлением.
        perform gimmi_push.close(s.id, 'lost', 'функция не ответила');
        continue;
      elsif j is not null then
        v_why := 'нет связи с функцией';                  -- запрос до функции не дошёл
      else
        -- Ответа ещё нет: ждём, пока запрос в очереди pg_net или отправлен недавно.
        v_queued := false;
        if s.request_id is not null and to_regclass('net.http_request_queue') is not null then
          execute 'select exists (select 1 from net.http_request_queue q where q.id = $1)' into v_queued using s.request_id;
        end if;
        if v_queued or s.posted_at > now() - interval '3 minutes' then
          if now() >= s.until then perform gimmi_push.close(s.id, 'lost', 'нет ответа');
          else update gimmi_push.sends set next_at = now() + interval '1 minute' where id = s.id; end if;
          continue;
        end if;
        v_why := 'запрос потерян';
      end if;
    end if;
    -- Сюда приходят: отчёт «повторить позже» и запрос, который до функции не дошёл.
    if s.tries >= 3 or now() >= s.until then
      perform gimmi_push.close(s.id, 'lost', 'попытки закончились' || coalesce(': ' || coalesce(v_why, s.why), ''));
    else
      perform gimmi_push.post(s.id);
      v_n := v_n + 1;
    end if;
  end loop;
  delete from gimmi_push.sends where created_at < now() - interval '3 days';
  return v_n;
end $function$;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, guard, description)
values ('gimmi-push-retry', 'gimmi_push.retry()', interval '1 minute', 30, true,
  'exists (select 1 from gimmi_push.sends where state = ''wait'' and next_at <= now()) or exists (select 1 from gimmi_push.sends where created_at < now() - interval ''3 days'')',
  'новый аудит, п. 530: повтор уведомления на устройство после временного сбоя службы доставки')
on conflict (name) do nothing;

-- Функция gimi-push-v67: проверка секрета, устаревшие адреса и (новое) отчёт о попытке.
-- Третий параметр со значением по умолчанию: прежняя функция зовёт с двумя — работает как раньше.
drop function public.gimi_push_hook_v67(text, text[]);
create function public.gimi_push_hook_v67(p_secret text, p_gone text[] default '{}'::text[], p_report jsonb default null)
returns boolean language plpgsql security definer set search_path = '' as $function$
declare v text;
begin
  v := gimmi_v157_private.push_secret('hook_secret');
  if v is null or p_secret is null or length(p_secret) > 512
     or pg_catalog.sha256(convert_to(p_secret, 'UTF8')) <> pg_catalog.sha256(convert_to(v, 'UTF8')) then
    return false;
  end if;
  if coalesce(array_length(p_gone, 1), 0) > 0 then
    delete from gimi_private.push_subscriptions_v67 where endpoint = any(p_gone[1:50]);
  end if;
  if p_report is not null then perform gimmi_push.report(p_report); end if;
  return true;
end $function$;
revoke all on function public.gimi_push_hook_v67(text, text[], jsonb) from public, anon, authenticated;
grant execute on function public.gimi_push_hook_v67(text, text[], jsonb) to service_role;

-- «Проверить»: с адресом устройства — только на него, и итог можно спросить действием result.
create or replace function public.gimi_push_v67(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_uid uuid := auth.uid();
  v_endpoint text := p_data->>'endpoint';
  v_last timestamptz;
  v_sub uuid;
  v_key uuid;
begin
  if v_uid is null then raise exception 'Login required' using errcode = '42501'; end if;
  if p_action = 'subscribe' then
    if v_endpoint is null or char_length(v_endpoint) not between 20 and 2000 or v_endpoint !~ '^https://\S+$'
       or coalesce(p_data->>'p256dh', '') = '' or coalesce(p_data->>'auth', '') = '' then
      raise exception 'Invalid subscription' using errcode = '22023';
    end if;
    -- ГИММИ 158 (AUDIT-116): только адреса push-сервисов браузеров; чужую подписку перехватить нельзя.
    if substring(v_endpoint from '^https://([^/:?#]+)') !~ '^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com|android\.googleapis\.com)$' then
      raise exception 'Invalid subscription' using errcode = '22023';
    end if;
    -- Новый аудит, п. 522: те же ключи — тот же браузер, вошёл другой человек: запись переходит к нему (ниже, в upsert).
    if exists (select 1 from gimi_private.push_subscriptions_v67 s where s.endpoint = v_endpoint and s.user_id <> v_uid
               and (s.p256dh is distinct from p_data->>'p256dh' or s.auth is distinct from p_data->>'auth')) then
      raise exception 'Подписка этого устройства принадлежит другому аккаунту. Выйди из него на этом устройстве и включи уведомления снова' using errcode = '42501';
    end if;
    delete from gimi_private.push_subscriptions_v67 where id in (
      select id from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint <> v_endpoint
      order by created_at desc offset 9);
    insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth, user_agent)
    values (v_uid, v_endpoint, p_data->>'p256dh', p_data->>'auth', left(coalesce(p_data->>'user_agent', ''), 300))
    on conflict (endpoint) do update set
      created_at = case when gimi_private.push_subscriptions_v67.user_id = excluded.user_id then gimi_private.push_subscriptions_v67.created_at else now() end,
      last_test_at = case when gimi_private.push_subscriptions_v67.user_id = excluded.user_id then gimi_private.push_subscriptions_v67.last_test_at end,
      user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
    return jsonb_build_object('subscribed', true);
  elsif p_action = 'unsubscribe' then
    delete from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint = v_endpoint;
    return jsonb_build_object('subscribed', false);
  elsif p_action = 'status' then
    return jsonb_build_object(
      'devices', (select count(*) from gimi_private.push_subscriptions_v67 where user_id = v_uid),
      'this_device', exists(select 1 from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint = v_endpoint));
  elsif p_action = 'test' then
    select max(last_test_at) into v_last from gimi_private.push_subscriptions_v67 where user_id = v_uid;
    if v_last is not null and v_last > now() - interval '20 seconds' then
      raise exception 'Too many test notifications' using errcode = '54000';
    end if;
    if v_endpoint is not null then
      -- Новый аудит, п. 530: сайт передаёт адрес этого устройства. Сервер его не знает — так и отвечаем.
      select id into v_sub from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint = v_endpoint;
      if v_sub is null then return jsonb_build_object('sent', false, 'state', 'gone'); end if;
      update gimi_private.push_subscriptions_v67 set last_test_at = now() where id = v_sub;
      v_key := gimmi_push.send(v_uid, 'ГИММИ', 'Уведомления работают. Так придёт новое предложение продавца.', 'test', array[v_sub]);
    else
      update gimi_private.push_subscriptions_v67 set last_test_at = now() where user_id = v_uid;
      if not found then raise exception 'No devices' using errcode = 'P0002'; end if;
      v_key := gimmi_push.send(v_uid, 'ГИММИ', 'Уведомления работают. Так придёт новое предложение продавца.', 'test');
    end if;
    return jsonb_build_object('sent', true, 'key', v_key);
  elsif p_action = 'result' then
    -- Чем закончилась отправка: wait — ответа службы ещё нет, sent, lost, gone — адрес устарел; none — такой отправки нет.
    if coalesce(p_data->>'key', '') ~ '^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$' then
      select id into v_key from gimmi_push.sends where id = (p_data->>'key')::uuid and user_id = v_uid;
    end if;
    return jsonb_build_object(
      'state', coalesce((select state from gimmi_push.sends where id = v_key), 'none'),
      'this_device', exists(select 1 from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint = v_endpoint));
  end if;
  raise exception 'Unknown action' using errcode = '22023';
end $function$;
revoke all on function public.gimi_push_v67(text, jsonb) from public, anon;
grant execute on function public.gimi_push_v67(text, jsonb) to authenticated;

revoke all on function gimmi_push.close(uuid, text, text) from public, anon, authenticated;
revoke all on function gimmi_push.post(uuid) from public, anon, authenticated;
revoke all on function gimmi_push.send(uuid, text, text, text, uuid[]) from public, anon, authenticated;
revoke all on function gimmi_push.report(jsonb) from public, anon, authenticated;
revoke all on function gimmi_push.retry() from public, anon, authenticated;

-- CONTROL → «Здоровье»: сколько уведомлений на устройство отправлено и потеряно за сутки.
do $patch$
declare v text;
  a1 constant text := 'v_checks jsonb; v_ops jsonb;';
  a2 constant text := $s$  return jsonb_build_object(
    'now', now(),$s$;
begin
  v := pg_get_functiondef('gimmi_v156_private.health()'::regprocedure);
  if position(a1 in v) = 0 or position(a2 in v) = 0 then raise exception 'Не найдено место правки: gimmi_v156_private.health'; end if;
  v := replace(v, a1, 'v_checks jsonb; v_ops jsonb; v_push jsonb;');
  v := replace(v, a2, $s$  if to_regclass('gimmi_push.sends') is not null then
    execute $q$ select jsonb_build_object('sent', count(*) filter (where state = 'sent'), 'lost', count(*) filter (where state = 'lost'),
        'gone', count(*) filter (where state = 'gone'), 'wait', count(*) filter (where state = 'wait'))
      from gimmi_push.sends where created_at > now() - interval '24 hours' $q$ into v_push;
  end if;
  return jsonb_build_object(
    'push', v_push,
    'now', now(),$s$);
  execute v;
end $patch$;
