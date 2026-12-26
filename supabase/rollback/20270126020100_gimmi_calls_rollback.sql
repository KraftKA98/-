-- Откат 20270126020100_gimmi_calls: прежние тела шести функций и usage(), задача и таблицы журнала вызовов убираются.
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

CREATE OR REPLACE FUNCTION gimmi_ops_v151.task_hochu_account_deletion_v31()
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'extensions'
AS $function$
  select net.http_post(url:='https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/hochu-delete-account-v31',
                       headers:='{"Content-Type":"application/json"}'::jsonb, body:='{"op":"tick"}'::jsonb)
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
  perform net.http_post(url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimi-photo-auth-v147', headers := jsonb_build_object('Content-Type', 'application/json', 'x-gimi-sweep', v_token), body := '{"sweep":true}'::jsonb, timeout_milliseconds := 20000);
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
  perform net.http_post(url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimmi-match',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-gimmi-token', (select token from gimmi_match.settings)),
    body := '{}'::jsonb, timeout_milliseconds := 25000);
end $function$;

CREATE OR REPLACE FUNCTION gimmi_messenger.ping(p_action text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select net.http_post(url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimmi-telegram',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-gimmi-token', s.token),
    body := jsonb_build_object('action', p_action), timeout_milliseconds := 20000) from gimmi_messenger.settings s;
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
    execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 30000)'
      using s.function_url, jsonb_build_object('Content-Type', 'application/json', 'x-gimmi-tick', s.tick_token), '{"action":"tick"}'::jsonb;
  end if;
end $function$;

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
    'task_errors_24h', (select count(*) from gimmi_ops_v151.log l where l.at > now() - interval '24 hours' and l.status = 'error'));
end $function$;

delete from gimmi_ops_v151.tasks where name = 'gimmi-calls-check';
delete from gimmi_ops_v151.alerts where key like 'call:%' or key like 'call-ok:%';
drop function if exists gimmi_ops_v151.calls_check();
drop function if exists gimmi_ops_v151.call(text, bigint);
drop table if exists gimmi_ops_v151.calls;
drop table if exists gimmi_ops_v151.call_health;
