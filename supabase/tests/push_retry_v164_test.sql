-- Новый аудит, п. 530: отправка уведомления на устройство с записью, отчётом и повтором.
-- Службы доставки и функции gimi-push-v67 здесь нет: запросы базы записываются в public.t_net, отчёты функции
-- подаются напрямую (gimmi_push.report и gimi_push_hook_v67), ответы на запросы — строками net._http_response.
begin;
create table public.t_net (id bigint generated always as identity, url text, body jsonb);
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into public.t_net (url, body) values ($1, $2) returning id $$;
alter table net._http_response add column if not exists timed_out boolean, add column if not exists error_msg text;
insert into gimi_private.push_config_v67 (key, value) values ('hook_secret', 'test-secret-0123456789abcdef'), ('vapid_private', 'test-private'), ('vapid_public', 'test-public')
on conflict (key) do update set value = excluded.value;

do $$
declare
  u uuid := gen_random_uuid(); v uuid := gen_random_uuid(); w uuid := gen_random_uuid();
  s1 uuid; s2 uuid; sv uuid; sw uuid; k uuid; k2 uuid; n integer; r record; j jsonb; posts integer;
  -- отчёт функции о попытке
  rep text := 'select jsonb_build_object(''key'', $1, ''try'', $2, ''ok'', $3, ''gone'', $4, ''retry'', $5, ''after'', $6)';
begin
  insert into auth.users (id, email, created_at)
  values (u, 'pr-u-' || u || '@example.test', now()), (v, 'pr-v-' || v || '@example.test', now()), (w, 'pr-w-' || w || '@example.test', now());
  insert into gimmi_push.prefs (user_id, quiet) values (u, false), (v, false), (w, false);   -- тихие часы здесь не проверяем
  insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth) values (u, 'https://fcm.googleapis.com/fcm/send/pr-1', repeat('k', 40), repeat('a', 16)) returning id into s1;
  insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth) values (u, 'https://fcm.googleapis.com/fcm/send/pr-2', repeat('k', 40), repeat('b', 16)) returning id into s2;
  insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth) values (v, 'https://fcm.googleapis.com/fcm/send/pr-3', repeat('k', 40), repeat('c', 16)) returning id into sv;

  -- 1. Уведомление → одна запись отправки и один запрос к функции с ключом доставки.
  insert into public.notifications (recipient_id, title, body) values (u, 'Новое предложение', 'Диван за 10 000');
  select * into r from gimmi_push.sends where user_id = u;
  select count(*) into posts from public.t_net;
  if r.state <> 'wait' or r.tries <> 1 or cardinality(r.pending) <> 2 or posts <> 1 then raise exception 'FAIL первая попытка: % попыток %, запросов %', r.state, r.tries, posts; end if;
  k := r.id;
  select body into j from public.t_net order by id desc limit 1;
  if j ->> 'key' <> k::text or j ->> 'try' <> '1' or jsonb_array_length(j -> 'subs') <> 2 or j -> 'subs' -> 0 ->> 'id' is null or j ->> 'secret' is null then
    raise exception 'FAIL запрос к функции без ключа доставки или подписок: %', j - 'secret' - 'vapid';
  end if;
  raise notice 'ok  уведомление — одна запись отправки и один запрос с ключом доставки';

  -- 2. Отчёт: одному устройству дошло, другому служба ответила «позже». Повторный и чужой отчёт ничего не меняют.
  execute rep into j using k, 1, jsonb_build_array(s1), '[]'::jsonb, jsonb_build_array(s2), 0;
  perform gimmi_push.report(j);
  select * into r from gimmi_push.sends where id = k;
  if r.state <> 'wait' or r.delivered <> 1 or r.pending <> array[s2] or r.next_at < now() + interval '50 seconds' or r.next_at > now() + interval '70 seconds' then
    raise exception 'FAIL после отчёта: % дошло %, ждут %, повтор через %', r.state, r.delivered, r.pending, r.next_at - now();
  end if;
  perform gimmi_push.report(j);
  execute rep into j using k, 7, jsonb_build_array(s2), '[]'::jsonb, '[]'::jsonb, 0;
  perform gimmi_push.report(j);
  if (select delivered from gimmi_push.sends where id = k) <> 1 then raise exception 'FAIL повторный или чужой отчёт учтён второй раз'; end if;
  n := gimmi_push.retry();
  if n <> 0 or (select count(*) from public.t_net) <> 1 then raise exception 'FAIL повтор раньше срока'; end if;
  raise notice 'ok  отчёт учитывается один раз, до срока повтора нет';

  -- 3. Срок пришёл: повтор только тому устройству, которое не подтвердило. Пауза — минута, затем пять минут.
  update gimmi_push.sends set next_at = now() - interval '1 second' where id = k;
  if gimmi_push.retry() <> 1 then raise exception 'FAIL повтор не ушёл'; end if;
  select body into j from public.t_net order by id desc limit 1;
  if jsonb_array_length(j -> 'subs') <> 1 or j -> 'subs' -> 0 ->> 'id' <> s2::text or j ->> 'try' <> '2' or j ->> 'key' <> k::text then
    raise exception 'FAIL повтор ушёл не тому устройству: %', j - 'secret' - 'vapid';
  end if;
  execute rep into j using k, 2, '[]'::jsonb, '[]'::jsonb, jsonb_build_array(s2), 120;
  perform gimmi_push.report(j);
  select * into r from gimmi_push.sends where id = k;
  if r.state <> 'wait' or r.next_at < now() + interval '290 seconds' or r.next_at > now() + interval '310 seconds' then raise exception 'FAIL вторая пауза: %', r.next_at - now(); end if;
  update gimmi_push.sends set next_at = now() - interval '1 second' where id = k;
  perform gimmi_push.retry();
  execute rep into j using k, 3, '[]'::jsonb, '[]'::jsonb, jsonb_build_array(s2), 0;
  perform gimmi_push.report(j);
  select * into r from gimmi_push.sends where id = k;
  if r.state <> 'sent' or r.title <> '' or r.body <> '' or r.done_at is null then raise exception 'FAIL итог: % (текст «%»)', r.state, r.title; end if;
  update gimmi_push.sends set next_at = now() - interval '1 hour' where id = k;
  n := gimmi_push.retry();
  if n <> 0 or (select count(*) from public.t_net) <> 3 then raise exception 'FAIL попыток больше трёх: %', (select count(*) from public.t_net); end if;
  raise notice 'ok  повтор — только не подтвердившему устройству, не больше трёх попыток, текст после отправки стёрт';

  -- 4. Никому не дошло за три попытки — «потеряно»; четвёртой попытки нет.
  delete from public.t_net;
  insert into public.notifications (recipient_id, title, body) values (v, 'Новое предложение', 'Стол');
  select id into k from gimmi_push.sends where user_id = v;
  for n in 1..3 loop
    execute rep into j using k, n, '[]'::jsonb, '[]'::jsonb, jsonb_build_array(sv), 0;
    perform gimmi_push.report(j);
    update gimmi_push.sends set next_at = now() - interval '1 second' where id = k and state = 'wait';
    perform gimmi_push.retry();
  end loop;
  select * into r from gimmi_push.sends where id = k;
  if r.state <> 'lost' or r.why not like 'попытки закончились%' or (select count(*) from public.t_net) <> 3 then
    raise exception 'FAIL потерянное уведомление: % «%», запросов %', r.state, r.why, (select count(*) from public.t_net);
  end if;
  raise notice 'ok  три неудачные попытки — «потеряно», четвёртой нет';

  -- 5. Одно уведомление — одна отправка: та же метка второй раз не уходит.
  delete from public.t_net;
  k := gimmi_push.send(v, 'Заголовок', 'Текст', 'метка-1');
  k2 := gimmi_push.send(v, 'Заголовок', 'Текст', 'метка-1');
  if k is null or k2 is not null or (select count(*) from public.t_net) <> 1 then raise exception 'FAIL уведомление ушло дважды'; end if;
  -- устаревший адрес: подписка удаляется, итог — «адрес устарел»
  execute rep into j using k, 1, '[]'::jsonb, jsonb_build_array(sv), '[]'::jsonb, 0;
  perform gimmi_push.report(j);
  if exists (select 1 from gimi_private.push_subscriptions_v67 where id = sv) or (select state from gimmi_push.sends where id = k) <> 'gone' then
    raise exception 'FAIL устаревший адрес не убран: %', (select state from gimmi_push.sends where id = k);
  end if;
  if gimmi_push.send(v, 'Ещё', 'Текст', 'метка-2') is not null then raise exception 'FAIL отправка без устройств'; end if;
  raise notice 'ok  одна метка — одна отправка; устаревший адрес удаляется сразу';

  -- 6. Возраст: вызов живёт 40 секунд — после «позже» повтора нет.
  insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth) values (v, 'https://fcm.googleapis.com/fcm/send/pr-4', repeat('k', 40), repeat('d', 16)) returning id into sv;
  k := gimmi_push.send(v, 'Входящий звонок', 'Продавец', 'звонок-1');
  execute rep into j using k, 1, '[]'::jsonb, '[]'::jsonb, jsonb_build_array(sv), 0;
  perform gimmi_push.report(j);
  if (select state from gimmi_push.sends where id = k) <> 'lost' then raise exception 'FAIL просроченный вызов повторяется'; end if;
  raise notice 'ok  возраст ограничен: вызов после 40 секунд не повторяется';
end $$;

-- 7. Отчёта нет: итог берётся из ответа функции на запрос базы.
do $$
declare
  w uuid := (select id from auth.users where email like 'pr-w-%'); sw uuid; k uuid; n integer; r record;
begin
  insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth) values (w, 'https://fcm.googleapis.com/fcm/send/pr-5', repeat('k', 40), repeat('e', 16)) returning id into sw;

  -- новая функция: отчёт повторён в ответе
  delete from public.t_net;
  k := gimmi_push.send(w, 'А', 'Б', 'ответ-1');
  insert into net._http_response (id, status_code, content, created)
  select request_id, 200, jsonb_build_object('sent', 0, 'gone', 0, 'errors', 1, 'report', jsonb_build_object('key', k, 'try', 1, 'ok', '[]'::jsonb, 'gone', '[]'::jsonb, 'retry', jsonb_build_array(sw), 'after', 0))::text, now()
    from gimmi_push.sends where id = k;
  update gimmi_push.sends set next_at = now() - interval '1 second' where id = k;
  perform gimmi_push.retry();
  select * into r from gimmi_push.sends where id = k;
  if r.state <> 'wait' or not r.reported or r.tries <> 1 or r.next_at < now() + interval '50 seconds' then raise exception 'FAIL отчёт из ответа не учтён: % %', r.state, r.reported; end if;
  update gimmi_push.sends set state = 'lost', done_at = now() where id = k;

  -- прежняя функция (без отчётов): в ответе только числа. Повтора нет — иначе уведомление пришло бы дважды.
  delete from public.t_net;
  k := gimmi_push.send(w, 'А', 'Б', 'ответ-2');
  insert into net._http_response (id, status_code, content, created) select request_id, 200, '{"sent":1,"gone":0,"errors":0}', now() from gimmi_push.sends where id = k;
  update gimmi_push.sends set next_at = now() - interval '1 second' where id = k;
  n := gimmi_push.retry();
  if n <> 0 or (select state from gimmi_push.sends where id = k) <> 'sent' or (select count(*) from public.t_net) <> 1 then
    raise exception 'FAIL прежняя функция: % повторов %, запросов %', (select state from gimmi_push.sends where id = k), n, (select count(*) from public.t_net);
  end if;
  k := gimmi_push.send(w, 'А', 'Б', 'ответ-3');
  insert into net._http_response (id, status_code, content, created) select request_id, 200, '{"sent":0,"gone":0,"errors":1}', now() from gimmi_push.sends where id = k;
  update gimmi_push.sends set next_at = now() - interval '1 second' where id = k;
  n := gimmi_push.retry();
  if n <> 0 or (select state from gimmi_push.sends where id = k) <> 'lost' then raise exception 'FAIL прежняя функция с ошибкой: %', (select state from gimmi_push.sends where id = k); end if;
  raise notice 'ok  прежняя функция без отчётов: итог по её ответу, повторов и дублей нет';

  -- функция не запустилась (ошибка 500) — ничего не отправлено, повторяем
  delete from public.t_net;
  k := gimmi_push.send(w, 'А', 'Б', 'ответ-4');
  insert into net._http_response (id, status_code, content, created) select request_id, 500, 'boot error', now() from gimmi_push.sends where id = k;
  update gimmi_push.sends set next_at = now() - interval '1 second' where id = k;
  n := gimmi_push.retry();
  if n <> 1 or (select tries from gimmi_push.sends where id = k) <> 2 or (select count(*) from public.t_net) <> 2 then raise exception 'FAIL после ошибки функции повтора нет'; end if;
  update gimmi_push.sends set state = 'lost', done_at = now() where id = k;

  -- функция не ответила за отведённое время: могла успеть отправить — не повторяем
  k := gimmi_push.send(w, 'А', 'Б', 'ответ-5');
  insert into net._http_response (id, status_code, content, created, timed_out) select request_id, null, null, now(), true from gimmi_push.sends where id = k;
  update gimmi_push.sends set next_at = now() - interval '1 second' where id = k;
  n := gimmi_push.retry();
  if n <> 0 or (select state from gimmi_push.sends where id = k) <> 'lost' then raise exception 'FAIL после молчания функции — повтор'; end if;

  -- ответа пока нет: недавно — ждём; давно — запрос потерян, повторяем
  delete from public.t_net;
  k := gimmi_push.send(w, 'А', 'Б', 'ответ-6');
  update gimmi_push.sends set next_at = now() - interval '1 second' where id = k;
  n := gimmi_push.retry();
  if n <> 0 or (select state from gimmi_push.sends where id = k) <> 'wait' or (select next_at from gimmi_push.sends where id = k) < now() + interval '50 seconds' then raise exception 'FAIL без ответа не ждём'; end if;
  update gimmi_push.sends set next_at = now() - interval '1 second', posted_at = now() - interval '4 minutes' where id = k;
  n := gimmi_push.retry();
  if n <> 1 or (select count(*) from public.t_net) <> 2 then raise exception 'FAIL потерянный запрос не повторён'; end if;
  raise notice 'ok  без отчёта: ошибка функции — повтор, молчание — без повтора, потерянный запрос — повтор';
end $$;

-- 8. Вход функции (gimi_push_hook_v67), «Проверить», права, удаление аккаунта, CONTROL.
do $$
declare
  u uuid := (select id from auth.users where email like 'pr-u-%'); w uuid := (select id from auth.users where email like 'pr-w-%');
  s1 uuid := (select id from gimi_private.push_subscriptions_v67 where endpoint like '%/pr-1'); k uuid; j jsonb; n integer; h jsonb; ok boolean;
begin
  delete from gimmi_push.sends where user_id = u;
  k := gimmi_push.send(u, 'А', 'Б', 'вход-1');
  j := jsonb_build_object('key', k, 'try', 1, 'ok', jsonb_build_array(s1), 'gone', '[]'::jsonb, 'retry', '[]'::jsonb, 'after', 0);
  -- (вызов и сверка — разными операторами: в одном операторе сверка не видит того, что функция только что записала)
  ok := public.gimi_push_hook_v67('не тот секрет', '{}', j);
  if ok or (select reported from gimmi_push.sends where id = k) then raise exception 'FAIL отчёт принят без секрета'; end if;
  ok := public.gimi_push_hook_v67('test-secret-0123456789abcdef', '{}', j);
  if not ok or (select delivered from gimmi_push.sends where id = k) <> 1 then raise exception 'FAIL отчёт с секретом не учтён'; end if;
  -- прежняя функция зовёт с двумя параметрами
  ok := public.gimi_push_hook_v67('test-secret-0123456789abcdef', array['https://fcm.googleapis.com/fcm/send/pr-2']);
  if not ok or exists (select 1 from gimi_private.push_subscriptions_v67 where endpoint like '%/pr-2') then raise exception 'FAIL прежний вызов с двумя параметрами'; end if;
  raise notice 'ok  отчёт — только с секретом; прежний вызов функции работает';

  -- «Проверить»: только на это устройство, итог можно спросить; чужой ключ доставки не раскрывается
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  j := public.gimi_push_v67('test', '{"endpoint":"https://fcm.googleapis.com/fcm/send/нет-такого-адреса"}');
  if j is distinct from '{"sent": false, "state": "gone"}'::jsonb then raise exception 'FAIL «Проверить» для неизвестного адреса: %', j; end if;
  j := public.gimi_push_v67('test', '{"endpoint":"https://fcm.googleapis.com/fcm/send/pr-1"}');
  k := (j ->> 'key')::uuid;
  if (j ->> 'sent')::boolean is not true or (select pending from gimmi_push.sends where id = k) <> array[s1] then raise exception 'FAIL «Проверить»: %', j; end if;
  if public.gimi_push_v67('result', jsonb_build_object('key', k, 'endpoint', 'https://fcm.googleapis.com/fcm/send/pr-1')) is distinct from '{"state": "wait", "this_device": true}'::jsonb then raise exception 'FAIL итог до ответа'; end if;
  perform gimmi_push.report(jsonb_build_object('key', k, 'try', 1, 'ok', '[]'::jsonb, 'gone', jsonb_build_array(s1), 'retry', '[]'::jsonb));
  j := public.gimi_push_v67('result', jsonb_build_object('key', k, 'endpoint', 'https://fcm.googleapis.com/fcm/send/pr-1'));
  if j is distinct from '{"state": "gone", "this_device": false}'::jsonb then raise exception 'FAIL итог «адрес устарел»: %', j; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
  if public.gimi_push_v67('result', jsonb_build_object('key', k)) ->> 'state' <> 'none' then raise exception 'FAIL чужая отправка видна'; end if;
  -- прежний сайт: «Проверить» без адреса — на все устройства, как раньше
  update gimi_private.push_subscriptions_v67 set last_test_at = null where user_id = w;
  if (public.gimi_push_v67('test') ->> 'sent')::boolean is not true then raise exception 'FAIL «Проверить» прежнего сайта'; end if;
  raise notice 'ok  «Проверить» отвечает по факту: адрес неизвестен, ждём, устарел';

  -- CONTROL → «Здоровье»: счёт за сутки
  perform set_config('request.jwt.claims', '', true);
  h := gimmi_v156_private.health() -> 'push';
  select count(*) into n from gimmi_push.sends where state = 'lost';
  if (h ->> 'lost')::integer <> n or (h ->> 'sent')::integer <> (select count(*) from gimmi_push.sends where state = 'sent') or h ->> 'gone' is null or h ->> 'wait' is null then
    raise exception 'FAIL здоровье: %', h;
  end if;

  -- записи старше трёх суток убираются; задача диспетчера на месте и её условие вычисляется
  update gimmi_push.sends set created_at = now() - interval '4 days' where state <> 'wait';
  perform gimmi_push.retry();
  if exists (select 1 from gimmi_push.sends where created_at < now() - interval '3 days') then raise exception 'FAIL старые записи не убраны'; end if;
  select count(*) into n from gimmi_ops_v151.tasks where name = 'gimmi-push-retry' and enabled and fn = 'gimmi_push.retry()' and every = interval '1 minute';
  if n <> 1 then raise exception 'FAIL задачи повтора нет'; end if;
  raise notice 'ok  счёт в «Здоровье», уборка старых записей, задача диспетчера';
end $$;

do $$
declare u uuid := (select id from auth.users where email like 'pr-u-%'); ok boolean;
begin
  execute 'select (' || (select guard from gimmi_ops_v151.tasks where name = 'gimmi-push-retry') || ')' into ok;
  if ok is null then raise exception 'FAIL условие задачи не вычисляется'; end if;
  if has_function_privilege('authenticated', 'gimmi_push.report(jsonb)', 'execute') or has_function_privilege('authenticated', 'gimmi_push.retry()', 'execute')
     or has_function_privilege('authenticated', 'gimmi_push.send(uuid, text, text, text, uuid[])', 'execute') or has_function_privilege('anon', 'gimmi_push.post(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.gimi_push_hook_v67(text, text[], jsonb)', 'execute') or has_function_privilege('anon', 'public.gimi_push_hook_v67(text, text[], jsonb)', 'execute')
     or not has_function_privilege('service_role', 'public.gimi_push_hook_v67(text, text[], jsonb)', 'execute') then
    raise exception 'FAIL права функций отправки';
  end if;
  if has_table_privilege('authenticated', 'gimmi_push.sends', 'select') or has_table_privilege('anon', 'gimmi_push.sends', 'select') then raise exception 'FAIL записи отправок читаются пользователем'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL deletion_gaps не пуст'; end if;
  perform gimmi_push.send(u, 'А', 'Б', 'удаление-1');
  delete from auth.users where id = u;
  if exists (select 1 from gimmi_push.sends where user_id = u) then raise exception 'FAIL отправки не удалились вместе с аккаунтом'; end if;
  raise notice 'ok push_retry_v164';
end $$;
rollback;
