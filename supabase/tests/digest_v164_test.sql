-- ГИММИ 164.3.80 (аудит, п. 264): недельная сводка продавцу, который не заходил 7 дней.
do $$
declare s uuid := gen_random_uuid(); fresh uuid := gen_random_uuid(); empty uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  r1 uuid; r2 uuid; r3 uuid; n integer; t record; j jsonb; cat text := 'Проверка сводки ' || left(gen_random_uuid()::text, 8);
begin
  insert into auth.users (id, email, created_at, last_sign_in_at)
  select x, 'dg-' || x || '@example.test', now() - interval '60 days', now() - interval '30 days' from unnest(array[s, fresh, empty, b]) x;
  -- fresh вошёл давно, но сеанс обновлялся вчера: он заходит, сводка ему не нужна
  insert into auth.sessions (id, user_id, created_at, refreshed_at) values
    (gen_random_uuid(), fresh, now() - interval '30 days', (now() - interval '1 day') at time zone 'UTC'),
    (gen_random_uuid(), s, now() - interval '30 days', (now() - interval '9 days') at time zone 'UTC');
  if gimmi_digest.last_visit(s) not between now() - interval '9 days 1 minute' and now() - interval '8 days 23 hours' then raise exception 'FAIL последний заход: %', gimmi_digest.last_visit(s); end if;
  insert into public.seller_subscriptions (seller_id, category, city) values (s, cat, 'Казань'), (s, cat, ''), (fresh, cat, ''), (empty, cat || ' нет', '');
  perform set_config('session_replication_role', 'replica', true);
  insert into public.requests (buyer_id, title, description, category, city, budget, status, created_at, expires_at)
  values (b, 'Желание сводки 1', 'Проверка', cat, 'Казань', 5000, 'open', now() - interval '2 days', now() + interval '20 days') returning id into r1;
  insert into public.requests (buyer_id, title, description, category, city, budget, status, created_at, expires_at)
  values (b, 'Желание сводки 2', 'Проверка', cat, 'Москва', 5000, 'open', now() - interval '3 days', now() + interval '20 days') returning id into r2;
  -- старше недели — не новое
  insert into public.requests (buyer_id, title, description, category, city, budget, status, created_at, expires_at)
  values (b, 'Желание сводки 3', 'Проверка', cat, 'Москва', 5000, 'open', now() - interval '9 days', now() + interval '20 days') returning id into r3;
  insert into public.offers (request_id, seller_id, price, description) values (r2, fresh, 4900, 'Есть в наличии');
  perform set_config('session_replication_role', 'origin', true);

  n := gimmi_digest.run();
  select * into t from gimmi_digest.sent where user_id = s;
  if t.wishes is distinct from 2 or t.unanswered is distinct from 1 then raise exception 'FAIL сводка: %', t; end if;
  if (select body from public.notifications where id = t.notice_id) <> '2 новых желания за неделю, без предложений — 1. Открой подборку и ответь первым.' then
    raise exception 'FAIL текст: %', (select body from public.notifications where id = t.notice_id); end if;
  if exists (select 1 from gimmi_digest.sent where user_id in (fresh, empty)) then raise exception 'FAIL сводка тому, кто заходил, или без новых желаний'; end if;

  -- повторно в ту же неделю — нет
  perform gimmi_digest.run();
  if (select count(*) from gimmi_digest.sent where user_id = s) <> 1 then raise exception 'FAIL вторая сводка за неделю'; end if;

  -- через неделю — новая, прошлая непрочитанная уходит в прочитанные; после третьей подряд — молчим
  update gimmi_digest.sent set sent_at = sent_at - interval '7 days' where user_id = s;
  perform gimmi_digest.run();
  if (select count(*) from gimmi_digest.sent where user_id = s) <> 2 then raise exception 'FAIL через неделю сводки нет'; end if;
  select count(*) into n from public.notifications where recipient_id = s and title = 'Неделя в твоих разделах' and read_at is null;
  if n <> 1 then raise exception 'FAIL непрочитанных сводок %, ожидалась 1', n; end if;
  update auth.sessions set refreshed_at = refreshed_at - interval '40 days' where user_id = s;
  update auth.sessions set created_at = created_at - interval '40 days' where user_id = s;
  update auth.users set last_sign_in_at = now() - interval '50 days' where id = s;
  update gimmi_digest.sent set sent_at = sent_at - interval '7 days' where user_id = s;
  perform gimmi_digest.run();
  update gimmi_digest.sent set sent_at = sent_at - interval '7 days' where user_id = s;
  perform gimmi_digest.run();
  if (select count(*) from gimmi_digest.sent where user_id = s) <> 3 then raise exception 'FAIL после трёх сводок без ответа должно быть тихо: %', (select count(*) from gimmi_digest.sent where user_id = s); end if;

  -- вернулся через сутки после сводки: отметка о возвращении, и отсчёт начинается заново
  update gimmi_digest.sent set sent_at = now() - interval '30 hours' where user_id = s and sent_at = (select max(sent_at) from gimmi_digest.sent where user_id = s);
  update auth.sessions set refreshed_at = (now() - interval '6 hours') at time zone 'UTC' where user_id = s;
  perform gimmi_digest.run();
  if (select count(returned_at) from gimmi_digest.sent where user_id = s) <> 1 then raise exception 'FAIL возвращение не отмечено'; end if;

  -- отключение одной настройкой; прежний вызов с двумя параметрами её не меняет
  perform set_config('request.jwt.claims', json_build_object('sub', empty, 'role', 'authenticated')::text, true);
  j := public.gimmi_push_prefs(p_tz => null, p_quiet => true);
  if (j->>'weekly')::boolean is not true then raise exception 'FAIL по умолчанию сводка включена: %', j; end if;
  j := public.gimmi_push_prefs(p_weekly => false);
  if (j->>'weekly')::boolean is not false or (j->>'quiet')::boolean is not true then raise exception 'FAIL отключение: %', j; end if;
  j := public.gimmi_push_prefs(p_tz => null, p_quiet => null);
  if (j->>'weekly')::boolean is not false then raise exception 'FAIL настройка сброшена прежним вызовом: %', j; end if;
  perform set_config('request.jwt.claims', '', true); -- раздел теста выдуманный: человеку его не принял бы сторож подписок (п. 702)
  update public.seller_subscriptions set category = cat where seller_id = empty;
  perform gimmi_digest.run();
  if exists (select 1 from gimmi_digest.sent where user_id = empty) then raise exception 'FAIL сводка после отключения'; end if;
  perform set_config('request.jwt.claims', '', true);

  if has_function_privilege('anon', 'public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean, boolean)', 'execute') then raise exception 'FAIL настройка доступна гостю'; end if;
  if has_function_privilege('authenticated', 'gimmi_digest.run()', 'execute') or has_table_privilege('authenticated', 'gimmi_digest.sent', 'select')
     or has_schema_privilege('authenticated', 'gimmi_digest', 'usage') then raise exception 'FAIL права на сводки'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL deletion_gaps не пуст'; end if;
  if not exists (select 1 from gimmi_ops_v151.tasks where name = 'gimmi-digest' and enabled) then raise exception 'FAIL задачи нет в диспетчере'; end if;
  delete from public.requests where id in (r1, r2, r3);
  delete from auth.users where id in (s, fresh, empty, b);
  if exists (select 1 from gimmi_digest.sent where user_id = s) then raise exception 'FAIL отметки пережили аккаунт'; end if;
  raise notice 'ok digest_v164';
end $$;
