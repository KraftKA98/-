-- Откат 20270122050200_gimmi_push_retry: вернуть отправку одним запросом без записи и повторов.
-- Незаконченные отправки пропадают вместе с таблицей (уведомление остаётся в колокольчике).
delete from gimmi_ops_v151.tasks where name = 'gimmi-push-retry';

CREATE OR REPLACE FUNCTION gimmi_v156_private.health()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c_db_limit constant bigint := 500 * 1024 * 1024;      -- ориентир бесплатного тарифа: база 500 МБ
  c_storage_limit constant bigint := 1024 * 1024 * 1024; -- ориентир бесплатного тарифа: хранилище 1 ГБ
  v_db bigint := pg_catalog.pg_database_size(pg_catalog.current_database()); v_storage bigint := 0; v_buckets jsonb := '[]'::jsonb;
  v_cron jsonb; v_cron_state text := 'нет pg_cron'; v_errors jsonb; v_perf jsonb; v_checks jsonb; v_ops jsonb;
begin
  if to_regclass('storage.objects') is not null then
    select coalesce(sum(t.b), 0), coalesce(jsonb_agg(jsonb_build_object('bucket', t.bucket_id, 'bytes', t.b, 'files', t.n) order by t.b desc), '[]'::jsonb)
      into v_storage, v_buckets
    from (select o.bucket_id, sum(coalesce((o.metadata ->> 'size')::bigint, 0)) b, count(*) n from storage.objects o group by o.bucket_id) t;
  end if;
  -- Задания pg_cron: последний успех и последний сбой по каждому заданию (журнал cron.job_run_details, если он есть).
  if to_regclass('cron.job') is not null and to_regclass('cron.job_run_details') is not null then
    v_cron_state := 'ok';
    execute $q$
      select coalesce(jsonb_agg(jsonb_build_object('jobid', j.jobid, 'name', coalesce(j.jobname, j.jobid::text), 'schedule', j.schedule, 'active', j.active,
          'last_run', lr.start_time, 'last_status', lr.status, 'last_ok', lo.end_time, 'last_fail', lf.start_time,
          'last_error', left(lf.return_message, 300), 'runs_24h', st.runs, 'fails_24h', st.fails) order by (lr.status = 'failed') desc nulls last, j.jobname), '[]'::jsonb)
      from cron.job j
      left join lateral (select d.start_time, d.status from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1) lr on true
      left join lateral (select d.end_time from cron.job_run_details d where d.jobid = j.jobid and d.status = 'succeeded' order by d.start_time desc limit 1) lo on true
      left join lateral (select d.start_time, d.return_message from cron.job_run_details d where d.jobid = j.jobid and d.status = 'failed' order by d.start_time desc limit 1) lf on true
      left join lateral (select count(*) runs, count(*) filter (where d.status = 'failed') fails from cron.job_run_details d
                         where d.jobid = j.jobid and d.start_time > now() - interval '24 hours') st on true
    $q$ into v_cron;
  elsif to_regclass('cron.job') is not null then
    v_cron_state := 'нет журнала запусков';
    execute $q$ select coalesce(jsonb_agg(jsonb_build_object('jobid', jobid, 'name', coalesce(jobname, jobid::text), 'schedule', schedule, 'active', active) order by jobname), '[]'::jsonb) from cron.job $q$ into v_cron;
  end if;
  if to_regclass('gimmi_ops_v151.state') is not null then
    execute $q$ select jsonb_build_object('last_tick_at', s.last_tick_at, 'last_tick_ms', s.last_tick_ms,
        'errors_24h', (select count(*) from gimmi_ops_v151.log l where l.error is not null and l.at > now() - interval '24 hours'))
      from gimmi_ops_v151.state s where s.id $q$ into v_ops;
  end if;
  -- Ошибки клиента (диагностика v62): только категории. Колонки module и fn добавляет отдельная миграция 156 —
  -- читаем их через to_jsonb, чтобы не зависеть от порядка применения миграций.
  if to_regclass('gimi_launch_private.diagnostics') is not null then
    execute $q$
      select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'phase', x.phase, 'version', x.version, 'module', x.module, 'fn', x.fn,
          'hits', x.hits, 'last_seen', x.last_seen) order by x.last_seen desc), '[]'::jsonb)
      from (select j ->> 'code' code, j ->> 'phase' phase, j ->> 'version' version, j ->> 'module' module, j ->> 'fn' fn,
                   sum((j ->> 'hits')::int) hits, max((j ->> 'last_seen')::timestamptz) last_seen
            from (select to_jsonb(d) j from gimi_launch_private.diagnostics d where d.minute_at > now() - interval '7 days') t
            group by 1, 2, 3, 4, 5 order by max((j ->> 'last_seen')::timestamptz) desc limit 40) x
    $q$ into v_errors;
  end if;
  -- Время ответа (выборочные замеры health-v149 → gimmi_market.samples) за 24 часа.
  if to_regclass('gimmi_market.samples') is not null then
    execute $q$
      select coalesce(jsonb_agg(z order by z.task, z.device), '[]'::jsonb) from (
        select task, device, sum(n) n, sum(failed) failed, round(sum(ms) / nullif(sum(n - failed), 0)) ms
        from gimmi_market.samples where hour_at > now() - interval '24 hours' group by task, device) z
    $q$ into v_perf;
  end if;
  if to_regclass('gimmi_market.health') is not null then
    execute $q$ select coalesce(jsonb_agg(jsonb_build_object('component', component, 'ok', ok, 'checked', checked, 'failures', failures) order by component), '[]'::jsonb)
      from gimmi_market.health $q$ into v_checks;
  end if;
  return jsonb_build_object(
    'now', now(),
    'db_bytes', v_db, 'db_limit', c_db_limit, 'db_percent', round(100.0 * v_db / c_db_limit, 1),
    'storage_bytes', v_storage, 'storage_limit', c_storage_limit, 'storage_percent', round(100.0 * v_storage / c_storage_limit, 1),
    'buckets', v_buckets,
    'tables', (select coalesce(jsonb_agg(jsonb_build_object('name', t.nspname || '.' || t.relname, 'bytes', t.b, 'rows', t.rows) order by t.b desc), '[]'::jsonb)
      from (select n.nspname, c.relname, pg_catalog.pg_total_relation_size(c.oid) b, greatest(c.reltuples, 0)::bigint rows
            from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
            where c.relkind in ('r', 'm', 'p') and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname !~ '^pg_toast'
            order by pg_catalog.pg_total_relation_size(c.oid) desc limit 10) t),
    'cron_state', v_cron_state, 'cron', coalesce(v_cron, '[]'::jsonb), 'dispatcher', v_ops,
    'client_errors', coalesce(v_errors, '[]'::jsonb), 'perf', coalesce(v_perf, '[]'::jsonb), 'checks', coalesce(v_checks, '[]'::jsonb));
end $function$

;

CREATE OR REPLACE FUNCTION public.gimi_push_v67(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_endpoint text := p_data->>'endpoint';
  v_last timestamptz;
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
    update gimi_private.push_subscriptions_v67 set last_test_at = now() where user_id = v_uid;
    if not found then raise exception 'No devices' using errcode = 'P0002'; end if;
    perform gimi_private.push_dispatch_v67(v_uid, 'ГИММИ', 'Уведомления работают. Так придёт новое предложение продавца.', 'test');
    return jsonb_build_object('sent', true);
  end if;
  raise exception 'Unknown action' using errcode = '22023';
end $function$

;
revoke all on function public.gimi_push_v67(text, jsonb) from public, anon;
grant execute on function public.gimi_push_v67(text, jsonb) to authenticated;

drop function if exists public.gimi_push_hook_v67(text, text[], jsonb);
CREATE FUNCTION public.gimi_push_hook_v67(p_secret text, p_gone text[] DEFAULT '{}'::text[])
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  return true;
end $function$

;
revoke all on function public.gimi_push_hook_v67(text, text[]) from public, anon, authenticated;
grant execute on function public.gimi_push_hook_v67(text, text[]) to service_role;

CREATE OR REPLACE FUNCTION gimi_private.push_dispatch_v67(p_user uuid, p_title text, p_body text, p_tag text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_subs jsonb; v_secret text; v_priv text; v_pub text;
begin
  select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) into v_subs
  from (select endpoint, p256dh, auth from gimi_private.push_subscriptions_v67 where user_id = p_user order by created_at desc limit 10) s;
  if v_subs is null then return; end if;
  v_secret := gimmi_v157_private.push_secret('hook_secret');
  v_priv := gimmi_v157_private.push_secret('vapid_private');
  v_pub := gimmi_v157_private.push_secret('vapid_public');
  if v_secret is null or v_priv is null or v_pub is null then return; end if;
  perform net.http_post(
    url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimi-push-v67',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('secret', v_secret, 'vapid', jsonb_build_object('public', v_pub, 'private', v_priv),
      'subs', v_subs, 'title', left(coalesce(p_title, 'ГИММИ'), 120), 'body', left(coalesce(p_body, ''), 300), 'tag', p_tag),
    timeout_milliseconds := 8000);
end $function$

;

drop function if exists gimmi_push.retry();
drop function if exists gimmi_push.report(jsonb);
drop function if exists gimmi_push.send(uuid, text, text, text, uuid[]);
drop function if exists gimmi_push.post(uuid);
drop function if exists gimmi_push.close(uuid, text, text);
drop table if exists gimmi_push.sends;
