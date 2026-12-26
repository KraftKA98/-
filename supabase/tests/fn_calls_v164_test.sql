-- Новый аудит, п. 526: журнал вызовов серверных функций и сигнал после трёх отказов подряд.
-- Серверных функций здесь нет: запросы базы получают номера из public.t_net, ответы подставляются строками net._http_response.
-- Запуск: psql -X -q -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/fn_calls_v164_test.sql (всё откатывается)
begin;
create table public.t_net (id bigint generated always as identity (start with 1000), url text);
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into public.t_net (url) values ($1) returning id $$;
alter table net._http_response add column if not exists timed_out boolean, add column if not exists error_msg text;
insert into gimi_private.push_config_v67 (key, value) values ('hook_secret', 'test-secret-0123456789abcdef'), ('vapid_private', 'test-private'), ('vapid_public', 'test-public')
on conflict (key) do update set value = excluded.value;

do $$
declare
  u uuid := gen_random_uuid(); a uuid := gen_random_uuid(); n integer; i integer; r record; j jsonb; f jsonb; ids bigint[]; v_id bigint; v_job uuid;
begin
  delete from gimmi_ops_v151.calls; delete from gimmi_ops_v151.alerts where key like 'call%';
  update gimmi_ops_v151.call_health set fails = 0, told = false, last_ok_at = null, last_fail_at = null, last_code = null, last_why = null;
  insert into auth.users (id, email, created_at) values (u, 'calls-u-' || u || '@example.test', now()), (a, 'calls-a-' || a || '@example.test', now());
  insert into public.hochu_admins (user_id) values (a);
  insert into gimmi_push.prefs (user_id, quiet) values (u, false);
  insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth) values (u, 'https://fcm.googleapis.com/fcm/send/calls-1', repeat('k', 40), repeat('a', 16));

  -- 1. Все шесть мест вызова записывают номер и имя функции.
  select count(*) into n from pg_proc p where p.oid in ('gimmi_push.post(uuid)'::regprocedure, 'gimmi_ops_v151.task_hochu_account_deletion_v31()'::regprocedure,
      'gimi_v147_private.sweep()'::regprocedure, 'gimmi_v151_biz.kick()'::regprocedure, 'gimmi_messenger.ping(text)'::regprocedure, 'gimmi_match.sweep()'::regprocedure)
    and p.prosrc ~ 'gimmi_ops_v151\.call\(''''?(gimi-push-v67|hochu-delete-account-v31|gimi-photo-auth-v147|gimmi-integrations-v151|gimmi-telegram|gimmi-match)''''?, net\.http_post\(';
  if n <> 6 then raise exception 'FAIL вызов без записи: обёрнуто % из 6', n; end if;
  select count(*) into n from pg_proc p where p.pronamespace::regnamespace::text not in ('net', 'extensions') and p.prosrc ~ 'net\.http_post' and p.prosrc !~ 'gimmi_ops_v151\.call\(';
  if n <> 0 then raise exception 'FAIL есть вызов серверной функции мимо журнала: %', n; end if;
  raise notice 'ok  шесть мест вызова пишут номер и имя функции, других вызовов нет';

  -- 2. В журнале только номер, имя функции и время — без содержимого и людей.
  select count(*) into n from information_schema.columns where table_schema = 'gimmi_ops_v151' and table_name = 'calls' and column_name not in ('id', 'fn', 'at');
  if n <> 0 then raise exception 'FAIL в журнале вызовов лишние столбцы'; end if;
  if has_table_privilege('authenticated', 'gimmi_ops_v151.calls', 'select') or has_table_privilege('anon', 'gimmi_ops_v151.call_health', 'select')
     or has_function_privilege('authenticated', 'gimmi_ops_v151.calls_check()', 'execute') or has_function_privilege('anon', 'gimmi_ops_v151.call(text, bigint)', 'execute') then
    raise exception 'FAIL журнал вызовов открыт клиентам';
  end if;
  raise notice 'ok  в журнале номер, имя и время; клиентам закрыт';

  -- 3. Удаление аккаунтов: задача диспетчера «выполнена», вызов записан под своим именем.
  insert into hochu_deletion_private.jobs (user_id, token_hash) values (null, 'calls-test') returning id into v_job;
  if gimmi_ops_v151.run_task('hochu-account-deletion-v31', now()) <> 'ok' then raise exception 'FAIL задача удаления'; end if;
  select count(*) into n from gimmi_ops_v151.calls where fn = 'hochu-delete-account-v31';
  if n <> 1 then raise exception 'FAIL вызов удаления аккаунтов не записан: %', n; end if;
  delete from hochu_deletion_private.jobs where id = v_job;
  raise notice 'ok  вызов удаления аккаунтов записан';

  -- 4. Три отказа 403 от функции уведомлений: один сигнал с названием, в «Здоровье» видна причина.
  for i in 1..3 loop
    insert into public.notifications (recipient_id, title, body) values (u, 'Новое предложение ' || i, 'Диван');
  end loop;
  select array_agg(id order by id) into ids from gimmi_ops_v151.calls where fn = 'gimi-push-v67';
  if cardinality(ids) <> 3 then raise exception 'FAIL вызовов уведомлений %, ждали 3', coalesce(cardinality(ids), 0); end if;
  if gimmi_ops_v151.calls_check() <> 0 then raise exception 'FAIL вызов без ответа разобран раньше времени'; end if;
  insert into net._http_response (id, status_code, content, created) values (ids[1], 403, '{"error":"forbidden"}', now()), (ids[2], 403, '{}', now());
  perform gimmi_ops_v151.calls_check();
  select count(*) into n from public.notifications where recipient_id = a;
  select * into r from gimmi_ops_v151.call_health where fn = 'gimi-push-v67';
  if n <> 0 or r.fails <> 2 or r.last_code <> 403 then raise exception 'FAIL два отказа: сообщений %, подряд %, код %', n, r.fails, r.last_code; end if;
  insert into net._http_response (id, status_code, content, created) values (ids[3], 403, '{}', now());
  perform gimmi_ops_v151.calls_check();
  select count(*) into n from public.notifications where recipient_id = a and title = 'Серверная функция не отвечает'
    and body like '«Уведомления на устройства» не работает: функция gimi-push-v67 не отвечает как надо, отказов подряд: 3, код 403.%';
  if n <> 1 then raise exception 'FAIL после трёх отказов сообщений администратору: %', n; end if;
  -- содержимое ответа и адреса в сообщение и журнал не попали
  if exists (select 1 from public.notifications where recipient_id = a and (body like '%forbidden%' or body like '%fcm%')) then raise exception 'FAIL в сообщении содержимое ответа'; end if;
  set local request.jwt.claims = '{}';
  j := gimmi_own157_private.usage();
  select x into f from jsonb_array_elements(j -> 'functions') x where x ->> 'fn' = 'gimi-push-v67';
  if f ->> 'title' <> 'Уведомления на устройства' or f ->> 'fails' <> '3' or f ->> 'code' <> '403' or f ->> 'why' <> 'код 403' or f ->> 'fail_at' is null or f ->> 'ok_at' is not null then
    raise exception 'FAIL «Здоровье»: %', f;
  end if;
  if jsonb_array_length(j -> 'functions') < 6 or j -> 'functions' -> 0 ->> 'fn' <> 'gimi-push-v67' or j -> 'functions' -> 1 ->> 'title' <> 'Удаление аккаунтов'
     or j -> 'functions' -> 2 ->> 'title' <> 'Проверка фото' or j ->> 'http_calls' is null then raise exception 'FAIL список функций: %', j -> 'functions'; end if;
  raise notice 'ok  три отказа 403 — одно сообщение с названием, в «Здоровье» причина';

  -- 5. Четвёртый и пятый отказ в тот же час: сообщение не повторяется.
  for i in 4..5 loop
    insert into public.notifications (recipient_id, title, body) values (u, 'Новое предложение ' || i, 'Диван');
  end loop;
  insert into net._http_response (id, status_code, content, created) select c.id, 403, '{}', now() from gimmi_ops_v151.calls c where c.fn = 'gimi-push-v67';
  perform gimmi_ops_v151.calls_check();
  select count(*) into n from public.notifications where recipient_id = a;
  if n <> 1 or (select fails from gimmi_ops_v151.call_health where fn = 'gimi-push-v67') <> 5 then raise exception 'FAIL повтор сообщения в тот же час: %', n; end if;
  -- через час — ещё одно
  update gimmi_ops_v151.alerts set last_at = now() - interval '61 minutes' where key = 'call:gimi-push-v67';
  insert into public.notifications (recipient_id, title, body) values (u, 'Новое предложение 6', 'Диван');
  insert into net._http_response (id, status_code, content, created) select c.id, 500, '{}', now() from gimmi_ops_v151.calls c where c.fn = 'gimi-push-v67';
  perform gimmi_ops_v151.calls_check();
  select count(*) into n from public.notifications where recipient_id = a and body like '%отказов подряд: 6, код 500.%';
  if n <> 1 then raise exception 'FAIL через час сообщение не повторилось'; end if;
  raise notice 'ok  сообщение — не чаще раза в час на функцию';

  -- 6. Обычный ответ: строка снова зелёная, одно сообщение «снова работает».
  insert into public.notifications (recipient_id, title, body) values (u, 'Новое предложение 7', 'Диван');
  insert into net._http_response (id, status_code, content, created) select c.id, 200, '{"sent":1}', now() from gimmi_ops_v151.calls c where c.fn = 'gimi-push-v67';
  perform gimmi_ops_v151.calls_check();
  select * into r from gimmi_ops_v151.call_health where fn = 'gimi-push-v67';
  select count(*) into n from public.notifications where recipient_id = a and title = 'Функция снова работает' and body like '«Уведомления на устройства»%';
  if r.fails <> 0 or r.last_ok_at is null or r.told or n <> 1 then raise exception 'FAIL восстановление: подряд %, сообщений %', r.fails, n; end if;
  if exists (select 1 from gimmi_ops_v151.calls where fn = 'gimi-push-v67') then raise exception 'FAIL разобранные вызовы остались в журнале'; end if;
  raise notice 'ok  после обычного ответа отказов подряд 0 и сообщение «снова работает»';

  -- 7. Нет ответа: 10 минут ждём, потом это отказ; «не ответила вовремя» и «нет связи» — тоже отказы с причиной.
  delete from gimmi_ops_v151.calls;
  v_id := gimmi_ops_v151.call('gimi-photo-auth-v147', 900001);
  if v_id <> 900001 or gimmi_ops_v151.calls_check() <> 0 then raise exception 'FAIL свежий вызов без ответа'; end if;
  update gimmi_ops_v151.calls set at = now() - interval '11 minutes' where id = 900001;
  perform gimmi_ops_v151.calls_check();
  select * into r from gimmi_ops_v151.call_health where fn = 'gimi-photo-auth-v147';
  if r.fails <> 1 or r.last_code is not null or r.last_why <> 'ответа нет' then raise exception 'FAIL нет ответа: % %', r.fails, r.last_why; end if;
  perform gimmi_ops_v151.call('gimi-photo-auth-v147', 900002); perform gimmi_ops_v151.call('gimi-photo-auth-v147', 900003);
  insert into net._http_response (id, timed_out, created) values (900002, true, now());
  insert into net._http_response (id, timed_out, error_msg, created) values (900003, false, 'Could not resolve host', now());
  perform gimmi_ops_v151.calls_check();
  select * into r from gimmi_ops_v151.call_health where fn = 'gimi-photo-auth-v147';
  if r.fails <> 3 or r.last_why <> 'нет связи с функцией' then raise exception 'FAIL отказ без кода: % %', r.fails, r.last_why; end if;
  select count(*) into n from public.notifications where recipient_id = a and body like '«Проверка фото» не работает:%нет связи с функцией.%';
  if n <> 1 or exists (select 1 from public.notifications where recipient_id = a and body like '%resolve host%') then raise exception 'FAIL сигнал о проверке фото: %', n; end if;
  raise notice 'ok  нет ответа, не ответила вовремя и нет связи считаются отказами';

  -- 8. Неизвестное имя получает свою строку; сбой записи не ломает вызов; задача диспетчера есть и запускается только при вызовах.
  perform gimmi_ops_v151.call('novaya-funkciya', 900010);
  insert into net._http_response (id, status_code, created) values (900010, 204, now());
  n := gimmi_ops_v151.calls_check();
  if n <> 1 or (select title from gimmi_ops_v151.call_health where fn = 'novaya-funkciya' and last_ok_at is not null) is distinct from 'novaya-funkciya' then
    raise exception 'FAIL новая функция без строки';
  end if;
  if gimmi_ops_v151.call(null, 5) <> 5 or gimmi_ops_v151.call('x', null) is not null or exists (select 1 from gimmi_ops_v151.calls) then raise exception 'FAIL пустой вызов'; end if;
  select * into r from gimmi_ops_v151.tasks where name = 'gimmi-calls-check';
  if r.every <> interval '5 minutes' or not r.enabled or r.guard is null or gimmi_ops_v151.resolve(r.fn, false) is null then raise exception 'FAIL задача сверки'; end if;
  if gimmi_ops_v151.run_task('gimmi-calls-check', now()) <> 'ok' then raise exception 'FAIL запуск задачи сверки'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL правило удаления данных'; end if;
  raise notice 'ok  новая функция, пустой вызов, задача диспетчера';
end $$;
rollback;
