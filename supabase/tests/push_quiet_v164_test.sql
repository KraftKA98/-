-- ГИММИ 164.3.5 (аудит, п. 265): тихие часы и одно уведомление о подходящих желаниях в час.
do $$
declare u uuid := gen_random_uuid(); o uuid := gen_random_uuid(); night text; day text; n integer; j jsonb;
begin
  select name into night from pg_catalog.pg_timezone_names where extract(hour from now() at time zone name) = 23 and name like 'Etc/%' limit 1;
  select name into day from pg_catalog.pg_timezone_names where extract(hour from now() at time zone name) = 12 and name like 'Etc/%' limit 1;
  insert into auth.users (id, email, created_at) values (u, 'pq-' || u || '@example.test', now()), (o, 'pq-o-' || o || '@example.test', now());
  insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth) values (u, 'https://push.example.test/' || u, repeat('k', 40), repeat('a', 16));

  -- настройка: только свой аккаунт, неизвестный пояс не принимается
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  j := public.gimmi_push_prefs('Нет/Такого', null);
  if j->>'tz' <> 'Europe/Moscow' or (j->>'quiet')::boolean is not true then raise exception 'FAIL значения по умолчанию: %', j; end if;
  j := public.gimmi_push_prefs(night, null);
  if j->>'tz' <> night then raise exception 'FAIL пояс не сохранён: %', j; end if;

  -- ночь: обычное уведомление откладывается
  insert into public.notifications (recipient_id, title, body) values (u, 'Проверка ночи', 'Текст 1'), (u, 'Проверка ночи 2', 'Текст 2');
  select count(*) into n from gimmi_push.held where user_id = u and why = 'quiet';
  if n <> 2 then raise exception 'FAIL ночью отложено %, ожидалось 2', n; end if;
  n := gimmi_push.flush();
  if n <> 0 or (select count(*) from gimmi_push.held where user_id = u) <> 2 then raise exception 'FAIL ночью отложенное не должно уходить'; end if;

  -- у пользователя без подписки на устройстве ничего не копится
  insert into public.notifications (recipient_id, title, body) values (o, 'Без устройства', '');
  if exists (select 1 from gimmi_push.held where user_id = o) then raise exception 'FAIL запись для пользователя без устройства'; end if;

  -- утро: всё отложенное уходит одним разом
  perform public.gimmi_push_prefs(day, null);
  n := gimmi_push.flush();
  if n <> 1 or exists (select 1 from gimmi_push.held where user_id = u) then raise exception 'FAIL утром очередь не разобрана'; end if;

  -- днём: первое «Подходящая заявка» сразу, следующие в течение часа — в очередь
  insert into public.notifications (recipient_id, title, body) values (u, 'Подходящая заявка', 'Новый запрос 1');
  if exists (select 1 from gimmi_push.held where user_id = u) then raise exception 'FAIL первое подходящее желание отложено'; end if;
  insert into public.notifications (recipient_id, title, body) values (u, 'Подходящая заявка', 'Новый запрос 2'), (u, 'Подходящая заявка', 'Новый запрос 3');
  select count(*) into n from gimmi_push.held where user_id = u and why = 'hour';
  if n <> 2 then raise exception 'FAIL в течение часа отложено %, ожидалось 2', n; end if;
  if gimmi_push.flush() <> 0 then raise exception 'FAIL час ещё не прошёл'; end if;
  update gimmi_push.prefs set match_sent_at = now() - interval '61 minutes' where user_id = u;
  n := gimmi_push.flush();
  if n <> 1 or exists (select 1 from gimmi_push.held where user_id = u) then raise exception 'FAIL через час сводка не ушла'; end if;

  -- ночью срочное (сообщение по активной сделке) уходит сразу
  perform public.gimmi_push_prefs(night, true);
  perform gimmi_push.route(u, 'Новое сообщение', 'Срочное', 'x', true, false);
  if exists (select 1 from gimmi_push.held where user_id = u) then raise exception 'FAIL срочное уведомление отложено'; end if;

  -- выключенные тихие часы: ночью не откладываем
  perform public.gimmi_push_prefs(night, false);
  insert into public.notifications (recipient_id, title, body) values (u, 'Ночью без тихих часов', '');
  if exists (select 1 from gimmi_push.held where user_id = u) then raise exception 'FAIL тихие часы выключены, а уведомление отложено'; end if;

  -- права
  perform set_config('request.jwt.claims', '', true);
  if has_function_privilege('anon', 'public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean)', 'execute') then raise exception 'FAIL anon может вызвать настройку'; end if;
  if has_function_privilege('authenticated', 'gimmi_push.flush()', 'execute') or has_function_privilege('authenticated', 'gimmi_push.route(uuid, text, text, text, boolean, boolean)', 'execute') then raise exception 'FAIL служебные функции доступны пользователю'; end if;
  if has_table_privilege('authenticated', 'gimmi_push.held', 'select') then raise exception 'FAIL очередь читается пользователем'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL deletion_gaps не пуст'; end if;
  delete from auth.users where id in (u, o);
  if exists (select 1 from gimmi_push.prefs where user_id = u) then raise exception 'FAIL настройка не удалилась вместе с аккаунтом'; end if;
  raise notice 'ok push_quiet_v164';
end $$;
