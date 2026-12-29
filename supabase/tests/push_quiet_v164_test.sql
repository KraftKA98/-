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
  if has_function_privilege('anon', 'public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean, boolean)', 'execute') then raise exception 'FAIL anon может вызвать настройку'; end if;
  if has_function_privilege('authenticated', 'gimmi_push.flush()', 'execute') or has_function_privilege('authenticated', 'gimmi_push.route(uuid, text, text, text, boolean, boolean)', 'execute') then raise exception 'FAIL служебные функции доступны пользователю'; end if;
  if has_table_privilege('authenticated', 'gimmi_push.held', 'select') then raise exception 'FAIL очередь читается пользователем'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL deletion_gaps не пуст'; end if;
  delete from auth.users where id in (u, o);
  if exists (select 1 from gimmi_push.prefs where user_id = u) then raise exception 'FAIL настройка не удалилась вместе с аккаунтом'; end if;
  raise notice 'ok push_quiet_v164';
end $$;

-- Аудит 119, п. 829: утром не присылаем прочитанное и потерявшее смысл; «Торги, которые кончаются ночью, — сразу».
begin;
do $$
declare s uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); b uuid := gen_random_uuid(); night text; day text; j jsonb; n integer; sent integer;
  r uuid; o uuid; o2 uuid; rn uuid; c uuid; d uuid; note uuid; lt timestamp;
begin
  select name into night from pg_catalog.pg_timezone_names where extract(hour from now() at time zone name) = 23 and name like 'Etc/%' limit 1;
  select name into day from pg_catalog.pg_timezone_names where extract(hour from now() at time zone name) = 12 and name like 'Etc/%' limit 1;
  insert into auth.users (id, email, created_at) select x, 'pf-' || x || '@example.test', now() from unnest(array[s, s2, b]) x;
  insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth) values (s, 'https://push.example.test/' || s, repeat('k', 40), repeat('a', 16));
  set local session_replication_role = replica;
  insert into public.requests (buyer_id, title, category, city, budget, expires_at) values (b, 'Кофемашина рожковая', 'Электроника', 'Тюмень', 50000, now() + interval '20 days') returning id into r;
  insert into public.requests (buyer_id, title, category, city, budget, expires_at) values (b, 'Кофемолка', 'Электроника', 'Тюмень', 5000, now() + interval '20 days') returning id into rn;
  insert into public.offers (request_id, seller_id, price, description) values (r, s, 45000, 'Хорошая') returning id into o;
  insert into public.offers (request_id, seller_id, price, description) values (r, s2, 42000, 'Хорошая') returning id into o2;
  insert into hochu_auction_private.auctions (request_id, buyer_id, starts_at, ends_at, min_step) values (r, b, now() - interval '3 hours', now() + interval '3 hours', 500);
  set local session_replication_role = origin;
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);

  -- значение по умолчанию — выключено; прежний вызов сайта (без нового параметра) его не меняет
  j := public.gimmi_push_prefs(p_tz => night, p_quiet => null);
  if (j->>'night_trades')::boolean is not false then raise exception 'FAIL настройка по умолчанию: %', j; end if;

  -- 1. два отложенных: одно прочитано, по второму торги кончились — утром отправок нет
  insert into public.notifications (recipient_id, offer_id, title, body) values (s, o, 'Новое сообщение', 'Покупатель написал тебе') returning id into note;
  insert into public.notifications (recipient_id, offer_id, title, body) values (s, o, 'Твою цену перебили', 'Лучшая цена теперь 42000 ₽');
  if (select count(*) from gimmi_push.held where user_id = s) <> 2 then raise exception 'FAIL (посев) ночью отложено не два'; end if;
  update public.notifications set read_at = now() where id = note;
  update hochu_auction_private.auctions set ends_at = now() - interval '1 minute' where request_id = r;
  select count(*) into sent from gimmi_push.sends where user_id = s;
  if gimmi_push.flush() <> 0 or (select count(*) from gimmi_push.held where user_id = s) <> 2 then raise exception 'FAIL ночью очередь тронута'; end if;
  perform public.gimmi_push_prefs(p_tz => day);
  n := gimmi_push.flush();
  if n <> 0 or exists (select 1 from gimmi_push.held where user_id = s) or (select count(*) from gimmi_push.sends where user_id = s) <> sent then raise exception 'FAIL утром ушло прочитанное или устаревшее: %', n; end if;
  if (select count(*) from public.notifications where recipient_id = s) <> 2 then raise exception 'FAIL уведомления в колокольчике пропали'; end if;

  -- 2. торги ещё идут — уходит; своя цена снова лучшая — нет
  update hochu_auction_private.auctions set ends_at = now() + interval '3 hours' where request_id = r;
  perform public.gimmi_push_prefs(p_tz => night);
  insert into public.notifications (recipient_id, offer_id, title, body) values (s, o, 'Твою цену перебили', 'Лучшая цена теперь 42000 ₽');
  perform public.gimmi_push_prefs(p_tz => day);
  if gimmi_push.flush() <> 1 then raise exception 'FAIL актуальное не ушло'; end if;
  perform public.gimmi_push_prefs(p_tz => night);
  insert into public.notifications (recipient_id, offer_id, title, body) values (s, o, 'Твою цену перебили', 'Лучшая цена теперь 42000 ₽');
  set local session_replication_role = replica; update public.offers set price = 41000 where id = o; set local session_replication_role = origin;
  perform public.gimmi_push_prefs(p_tz => day);
  if gimmi_push.flush() <> 0 then raise exception 'FAIL цена снова лучшая, а телефон зовёт снизить'; end if;
  set local session_replication_role = replica; update public.offers set price = 45000 where id = o; set local session_replication_role = origin;

  -- 3. снятое предложение, закрытое желание, закрытое подтверждение покупки — нет; живое предложение и желание — одной сводкой
  perform public.gimmi_push_prefs(p_tz => night);
  insert into public.notifications (recipient_id, offer_id, request_id, title, body) values (s, o2, r, 'Новое предложение по твоему желанию', 'Продавец предложил вариант.');
  insert into gimmi_market.price_asks (offer_id, answer, answered_at, reason) values (o2, false, now(), 'sold');
  insert into public.notifications (recipient_id, request_id, title, body) values (s, rn, 'Подходящая заявка', 'Кофемолка');
  set local session_replication_role = replica;
  update public.requests set status = 'closed' where id = rn;
  insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, status, ends_at) values (b, 'Группа на фильтры', 'Электроника', 'Тюмень', '', 5, 'closed', now() - interval '1 hour') returning id into c;
  set local session_replication_role = origin;
  insert into public.notifications (recipient_id, kind, ref, title, body) values (s, 'crowd', c, 'Совместная покупка: набралось 5 из 5 — открой подтверждение', '«Группа на фильтры»');
  if (select count(*) from gimmi_push.held where user_id = s) <> 3 then raise exception 'FAIL (посев) отложено не три'; end if;
  perform public.gimmi_push_prefs(p_tz => day);
  if gimmi_push.flush() <> 0 then raise exception 'FAIL ушло про снятое предложение, закрытое желание или группу'; end if;
  perform public.gimmi_push_prefs(p_tz => night);
  delete from gimmi_market.price_asks where offer_id = o2;
  insert into public.notifications (recipient_id, offer_id, request_id, title, body) values (s, o2, r, 'Новое предложение по твоему желанию', 'Продавец предложил вариант.');
  insert into public.notifications (recipient_id, offer_id, title, body) values (s, o, 'Новое сообщение', 'Покупатель написал тебе');
  perform public.gimmi_push_prefs(p_tz => day);
  if gimmi_push.flush() <> 1 then raise exception 'FAIL актуальные не ушли одной сводкой'; end if;

  -- 4. деньги, спор, безопасность — всегда, даже прочитанные
  perform public.gimmi_push_prefs(p_tz => night);
  insert into public.notifications (recipient_id, offer_id, title, body, read_at) values (s, o, 'Покупатель открыл спор', 'Ответь', now()), (s, null, 'Деньги за PRO возвращены', '', now()), (s, null, 'Желание скрыто модератором', '', now());
  if (select count(*) from gimmi_push.held h where h.user_id = s and not gimmi_push.stale(h.tag)) <> 3 then raise exception 'FAIL важное отброшено'; end if;
  perform public.gimmi_push_prefs(p_tz => day);
  if gimmi_push.flush() <> 1 then raise exception 'FAIL важное не ушло'; end if;

  -- 5. «Торги, которые кончаются ночью, — сразу»
  select now() at time zone night into lt;
  j := public.gimmi_push_prefs(p_tz => night, p_night_trades => true);
  if (j->>'night_trades')::boolean is not true or (j->>'quiet')::boolean is not true then raise exception 'FAIL настройка не сохранилась: %', j; end if;
  insert into public.notifications (recipient_id, offer_id, title, body) values (s, o, 'Твою цену перебили', 'Лучшая цена теперь 42000 ₽');
  if exists (select 1 from gimmi_push.held where user_id = s) then raise exception 'FAIL торги кончаются ночью, а уведомление отложено'; end if;
  insert into public.notifications (recipient_id, offer_id, title, body) values (s, o, 'Новое сообщение', 'Покупатель написал тебе');
  if (select count(*) from gimmi_push.held where user_id = s) <> 1 then raise exception 'FAIL остальное ночью должно ждать утра'; end if;
  update hochu_auction_private.auctions set ends_at = (date_trunc('day', lt) + interval '1 day 9 hours') at time zone night where request_id = r;
  insert into public.notifications (recipient_id, offer_id, title, body) values (s, o, 'Твою цену перебили', 'Лучшая цена теперь 42000 ₽');
  if (select count(*) from gimmi_push.held where user_id = s) <> 2 then raise exception 'FAIL торги кончаются утром — ждём утра'; end if;
  if has_function_privilege('authenticated', 'gimmi_push.stale(text)', 'execute') or has_function_privilege('authenticated', 'gimmi_push.night_trade(uuid, text, uuid)', 'execute')
     or has_function_privilege('anon', 'public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean, boolean)', 'execute') then raise exception 'FAIL права'; end if;
  raise notice 'ok push_quiet_v164: п. 829';
end $$;
rollback;
