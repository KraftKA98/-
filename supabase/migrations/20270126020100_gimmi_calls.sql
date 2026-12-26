-- ГИММИ: новый аудит, п. 526 — сообщать владельцу, когда серверная функция перестала отвечать.
-- Было: база ставит вызов серверной функции в очередь (net.http_post) и ответ не читает. Функция отвечает отказом
-- (сменили ключ, не выложили версию) — задача диспетчера остаётся «выполнено», в CONTROL видно только общее число ошибок.
-- Стало:
--  1) каждый вызов записывается: номер запроса и имя функции (gimmi_ops_v151.calls) — без содержимого и людей;
--  2) задача диспетчера gimmi-calls-check раз в 5 минут сверяет номера с журналом ответов pg_net и ведёт по каждой
--     функции: последний успех, последний отказ и его код, отказов подряд (gimmi_ops_v151.call_health);
--  3) после трёх отказов подряд — уведомление администраторам (gimmi_ops_v151.alert: не чаще раза в час на функцию),
--     после восстановления — одно сообщение «снова работает»;
--  4) gimmi_own157_private.usage() отдаёт список functions — в CONTROL «Здоровье» строка на каждую функцию.
-- Совместимость: выложенный сайт новое поле не читает; серверные функции не меняются.

create table if not exists gimmi_ops_v151.calls (
  id bigint primary key,                       -- номер запроса pg_net
  fn text not null check (char_length(fn) between 1 and 80),
  at timestamptz not null default now()
);
create table if not exists gimmi_ops_v151.call_health (
  fn text primary key check (char_length(fn) between 1 and 80),
  title text not null,
  sort integer not null default 100,
  last_ok_at timestamptz,
  last_fail_at timestamptz,
  last_code integer,                           -- код последнего отказа; пусто — ответа не было
  last_why text,
  fails integer not null default 0,            -- отказов подряд
  told boolean not null default false          -- о поломке уже сообщили: после успеха скажем «снова работает»
);
alter table gimmi_ops_v151.calls enable row level security;
alter table gimmi_ops_v151.call_health enable row level security;
revoke all on table gimmi_ops_v151.calls, gimmi_ops_v151.call_health from public, anon, authenticated;

insert into gimmi_ops_v151.call_health (fn, title, sort) values
  ('gimi-push-v67', 'Уведомления на устройства', 10),
  ('hochu-delete-account-v31', 'Удаление аккаунтов', 20),
  ('gimi-photo-auth-v147', 'Проверка фото', 30),
  ('gimmi-match', 'Подбор желаний по смыслу', 40),
  ('gimmi-telegram', 'Уведомления в Telegram', 50),
  ('gimmi-integrations-v151', 'Обмен с CRM продавцов', 60)
on conflict (fn) do nothing;

-- Запись вызова. Возвращает тот же номер, чтобы оборачивать net.http_post на месте. Сбой записи вызов не ломает.
create or replace function gimmi_ops_v151.call(p_fn text, p_id bigint)
returns bigint language plpgsql security definer set search_path = '' as $function$
begin
  if p_id is not null and p_fn is not null then
    insert into gimmi_ops_v151.calls (id, fn) values (p_id, left(p_fn, 80))
    on conflict (id) do update set fn = excluded.fn, at = excluded.at;
  end if;
  return p_id;
exception when others then
  return p_id;
end $function$;

-- Сверка вызовов с журналом ответов. Возвращает число разобранных вызовов.
create or replace function gimmi_ops_v151.calls_check()
returns integer language plpgsql security definer set search_path = '' as $function$
declare
  c record; h gimmi_ops_v151.call_health; j jsonb; v_code integer; v_why text; v_ok boolean; v_queued boolean; v_n integer := 0;
  v_has boolean := to_regclass('net._http_response') is not null;
  v_queue boolean := to_regclass('net.http_request_queue') is not null;
begin
  for c in select * from gimmi_ops_v151.calls order by id limit 2000 loop
    j := null;
    if v_has then execute 'select to_jsonb(r) from net._http_response r where r.id = $1 limit 1' into j using c.id; end if;
    if j is null then
      -- Ответа ещё нет: ждём, пока запрос в очереди pg_net (до часа) или отправлен недавно.
      v_queued := false;
      if v_queue then execute 'select exists (select 1 from net.http_request_queue q where q.id = $1)' into v_queued using c.id; end if;
      if c.at > now() - interval '10 minutes' or (v_queued and c.at > now() - interval '1 hour') then continue; end if;
      v_code := null; v_why := case when v_queued then 'вызов не отправлен: очередь стоит' else 'ответа нет' end;
    elsif j->>'status_code' is not null then
      v_code := (j->>'status_code')::integer; v_why := 'код ' || v_code;
    elsif coalesce(j->>'timed_out', '') = 'true' then
      v_code := null; v_why := 'не ответила вовремя';
    else
      v_code := null; v_why := 'нет связи с функцией';
    end if;
    v_ok := v_code between 200 and 299;
    delete from gimmi_ops_v151.calls where id = c.id;
    insert into gimmi_ops_v151.call_health (fn, title) values (c.fn, c.fn) on conflict (fn) do nothing;
    if v_ok then
      update gimmi_ops_v151.call_health x set last_ok_at = c.at, fails = 0 where x.fn = c.fn returning * into h;
      if h.told then
        update gimmi_ops_v151.call_health x set told = false where x.fn = c.fn;
        perform gimmi_ops_v151.alert('call-ok:' || c.fn, 'Функция снова работает', '«' || h.title || '»: серверная функция ' || c.fn || ' снова отвечает.');
      end if;
    else
      update gimmi_ops_v151.call_health x set last_fail_at = c.at, last_code = v_code, last_why = v_why, fails = x.fails + 1
       where x.fn = c.fn returning * into h;
      if h.fails >= 3 and gimmi_ops_v151.alert('call:' || c.fn, 'Серверная функция не отвечает',
           '«' || h.title || '» не работает: функция ' || c.fn || ' не отвечает как надо, отказов подряд: ' || h.fails || ', ' || v_why
           || '. Подробности — CONTROL → «Здоровье».') then
        update gimmi_ops_v151.call_health x set told = true where x.fn = c.fn;
      end if;
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $function$;

revoke all on function gimmi_ops_v151.call(text, bigint) from public, anon, authenticated;
revoke all on function gimmi_ops_v151.calls_check() from public, anon, authenticated;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, guard, description)
values ('gimmi-calls-check', 'gimmi_ops_v151.calls_check()', interval '5 minutes', 40, true,
  'exists (select 1 from gimmi_ops_v151.calls)',
  'новый аудит, п. 526: сверка вызовов серверных функций с журналом ответов и сигнал после трёх отказов подряд')
on conflict (name) do nothing;

-- Шесть мест вызова: тела с актуального стенда, вызов обёрнут в gimmi_ops_v151.call('<функция>', …).
CREATE OR REPLACE FUNCTION gimmi_push.post(p_send uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_req := gimmi_ops_v151.call('gimi-push-v67', net.http_post(
    url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimi-push-v67',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('secret', v_secret, 'vapid', jsonb_build_object('public', v_pub, 'private', v_priv),
      'subs', v_subs, 'title', s.title, 'body', s.body, 'tag', s.tag, 'key', s.id, 'try', s.tries + 1),
    timeout_milliseconds := 25000));
  update gimmi_push.sends set tries = tries + 1, request_id = v_req, reported = false, posted_at = now(),
         next_at = now() + interval '90 seconds'
   where id = s.id;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_ops_v151.task_hochu_account_deletion_v31()
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'extensions'
AS $function$
  select gimmi_ops_v151.call('hochu-delete-account-v31', net.http_post(url:='https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/hochu-delete-account-v31',
                       headers:='{"Content-Type":"application/json"}'::jsonb, body:='{"op":"tick"}'::jsonb))
   where exists (select 1 from hochu_deletion_private.jobs where stage <> 'done') or exists (select 1 from gimmi_ops_v151.file_trash);
$function$;

CREATE OR REPLACE FUNCTION gimi_v147_private.sweep()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_token text;
begin
  delete from gimi_v147_private.prints p where not exists (select 1 from storage.objects o where o.bucket_id = p.bucket and o.name = p.path);
  delete from gimi_v147_private.marks m where (m.offer_id is not null and not exists (select 1 from public.offers o where o.id = m.offer_id))
    or (m.offer_id is null and not exists (select 1 from storage.objects o where o.bucket_id = m.bucket and o.name = m.path));
  if not exists (select 1 from public.offer_images i where i.created_at > now() - interval '2 days' and not exists (select 1 from gimi_v147_private.prints p where p.bucket = 'hochu-offer-images' and p.path = i.path)) then return; end if;
  select sweep_token into v_token from gimi_v147_private.settings;
  perform gimmi_ops_v151.call('gimi-photo-auth-v147', net.http_post(url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimi-photo-auth-v147', headers := jsonb_build_object('Content-Type', 'application/json', 'x-gimi-sweep', v_token), body := '{"sweep":true}'::jsonb, timeout_milliseconds := 20000));
end $function$;

CREATE OR REPLACE FUNCTION gimmi_match.sweep()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Желание закрыто или скрыто — его вектор больше не нужен.
  delete from gimmi_match.wishes w using public.requests r where r.id = w.request_id and (r.status <> 'open' or r.is_hidden or r.expired_at is not null);
  if not gimmi_v156_private.flag('match_meaning') or not exists (select 1 from gimmi_match.queue(1)) then return; end if;
  perform gimmi_ops_v151.call('gimmi-match', net.http_post(url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimmi-match',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-gimmi-token', (select token from gimmi_match.settings)),
    body := '{}'::jsonb, timeout_milliseconds := 25000));
end $function$;

CREATE OR REPLACE FUNCTION gimmi_messenger.ping(p_action text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select gimmi_ops_v151.call('gimmi-telegram', net.http_post(url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimmi-telegram',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-gimmi-token', s.token),
    body := jsonb_build_object('action', p_action), timeout_milliseconds := 20000)) from gimmi_messenger.settings s;
$function$;

CREATE OR REPLACE FUNCTION gimmi_v151_biz.kick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s gimmi_v151_biz.settings;
begin
  delete from gimmi_v151_biz.events where at < now() - interval '90 days';
  delete from gimmi_v151_biz.onec_sessions where expires_at < now();
  delete from gimmi_v151_biz.onec_files where at < now() - interval '1 day';
  -- Новый аудит, п. 540: предел возраста очереди. Запись, которая ждала отправки в CRM больше 14 дней (подключение всё это
  -- время не работало), снимается с очереди и остаётся в счётчике «не ушло» — продавец может отправить её кнопкой
  -- «Отправить заново». Заказы для 1С не трогаем: 1С забирает их сама. Запись «в работе» (next_at впереди) не трогаем.
  with old as (
    update gimmi_v151_biz.outbox o set state = 'failed', last_error = 'ждала отправки больше 14 дней'
    from gimmi_v151_biz.integrations i
    where i.id = o.integration_id and i.provider <> 'onec' and o.state = 'pending' and o.created_at < now() - interval '14 days' and o.next_at <= now()
    returning o.integration_id)
  insert into gimmi_v151_biz.events(integration_id, level, message)
  select integration_id, 'error', 'Не отправлено записей: ' || count(*) || ' — ждали в очереди больше 14 дней. Отправить их можно кнопкой «Отправить заново»' from old group by 1;
  if not exists (select 1 from gimmi_v151_biz.providers where enabled) then return; end if;
  if not exists (select 1 from gimmi_v151_biz.outbox o join gimmi_v151_biz.integrations i on i.id = o.integration_id where o.state = 'pending' and o.next_at <= now() and i.active and i.status = 'ok' and i.provider <> 'onec')
     and not exists (select 1 from gimmi_v151_biz.integrations i, gimmi_v151_biz.settings st where i.provider = 'moysklad' and i.active and i.status = 'ok'
                     and coalesce((i.config->>'import')::boolean, false) and (i.last_sync_at is null or i.last_sync_at < now() - st.import_every or i.sync_requested_at > coalesce(i.last_sync_at, '-infinity'))) then
    return;
  end if;
  select * into s from gimmi_v151_biz.settings;
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null then
    execute 'select gimmi_ops_v151.call(''gimmi-integrations-v151'', net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 30000))'
      using s.function_url, jsonb_build_object('Content-Type', 'application/json', 'x-gimmi-tick', s.tick_token), '{"action":"tick"}'::jsonb;
  end if;
end $function$;

-- «Здоровье»: строка на каждую функцию.
CREATE OR REPLACE FUNCTION gimmi_own157_private.usage()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_db bigint := pg_database_size(current_database()); v_st bigint := 0; v_http int; v_http_err int;
begin
  begin
    select coalesce(sum((o.metadata->>'size')::bigint), 0) into v_st from storage.objects o;
  exception when others then v_st := null;
  end;
  if to_regclass('net._http_response') is not null then
    execute 'select count(*)::int, count(*) filter (where status_code is null or status_code >= 400)::int from net._http_response'
      into v_http, v_http_err;
  end if;
  return jsonb_build_object(
    'db_bytes', v_db, 'db_limit', 500 * 1024 * 1024,
    'storage_bytes', v_st, 'storage_limit', 1024 * 1024 * 1024,
    'http_calls', v_http, 'http_errors', v_http_err,
    'functions', (select coalesce(jsonb_agg(jsonb_build_object('fn', x.fn, 'title', x.title, 'ok_at', x.last_ok_at, 'fail_at', x.last_fail_at,
        'code', x.last_code, 'why', x.last_why, 'fails', x.fails) order by x.sort, x.fn), '[]'::jsonb) from gimmi_ops_v151.call_health x),
    'task_errors_24h', (select count(*) from gimmi_ops_v151.log l where l.at > now() - interval '24 hours' and l.status = 'error'));
end $function$;

