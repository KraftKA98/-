-- ГИММИ, новый аудит, п. 554: недельная сводка не застревает на первых 500 — доходит до всех, кому есть что написать.
-- Всё в транзакции, откатывается. Запуск: psql -X -q -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/digest_all_test.sql
\set QUIET on
begin;

-- Продавцы без триггеров: давно не заходили (p_days), подписаны на раздел.
create function pg_temp.sellers(p_tag text, p_from integer, p_to integer, p_cat text, p_days integer) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at, last_sign_in_at)
  select md5(p_tag || i)::uuid, p_tag || i || '@example.test', now() - interval '200 days', now() - make_interval(days => p_days)
    from generate_series(p_from, p_to) i;
  insert into public.seller_subscriptions (seller_id, category, city, enabled)
  select md5(p_tag || i)::uuid, p_cat, '', true from generate_series(p_from, p_to) i;
  set local session_replication_role = origin;
end $$;
create function pg_temp.wish(p_tag text, p_buyer uuid, p_cat text, p_city text default 'Екатеринбург', p_budget numeric default 5000,
                             p_age interval default '2 days', p_status text default 'open', p_hidden boolean default false) returns uuid language plpgsql as $$
declare v uuid := md5(p_tag)::uuid;
begin
  set local session_replication_role = replica;
  insert into public.requests (id, buyer_id, title, description, category, city, budget, status, is_hidden, created_at, expires_at)
  values (v, p_buyer, 'Желание ' || p_tag, 'Проверка недельной сводки', p_cat, p_city, p_budget, p_status, p_hidden, now() - p_age, now() + interval '20 days');
  set local session_replication_role = origin;
  return v;
end $$;

/* 1. 520 продавцов без новых желаний и 10 с желаниями: все 10 получают сводку в первый же день.
      Десять нужных не заходили дольше всех — раньше они оказывались за пределом первых 500. */
do $$
declare b uuid := md5('da-buyer')::uuid; n integer; m integer; w uuid; t text;
begin
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at, last_sign_in_at) values (b, 'da-buyer@example.test', now() - interval '90 days', now());
  set local session_replication_role = origin;
  perform pg_temp.sellers('da-e', 1, 520, 'Сводка 554 пусто', 10);
  perform pg_temp.sellers('da-w', 1, 10, 'Сводка 554 есть', 30);
  perform pg_temp.wish('da-1', b, 'Сводка 554 есть');
  perform pg_temp.wish('da-2', b, 'Сводка 554 есть');
  w := pg_temp.wish('da-3', b, 'Сводка 554 есть');
  set local session_replication_role = replica;
  insert into public.offers (request_id, seller_id, price, description) values (w, md5('da-e1')::uuid, 4900, 'Есть в наличии');
  set local session_replication_role = origin;

  n := gimmi_digest.run();
  select count(*) into m from gimmi_digest.sent d where d.user_id in (select md5('da-w' || i)::uuid from generate_series(1, 10) i)
     and d.wishes = 3 and d.unanswered = 2;
  if m <> 10 then raise exception 'FAIL сводку получили % из 10 продавцов с новыми желаниями (отправлено за проход: %)', m, n; end if;
  if n <> 10 then raise exception 'FAIL за проход отправлено %, ожидалось 10', n; end if;
  if exists (select 1 from gimmi_digest.sent d where d.user_id in (select md5('da-e' || i)::uuid from generate_series(1, 520) i)) then
    raise exception 'FAIL сводка продавцу без новых желаний'; end if;
  select body into t from public.notifications where recipient_id = md5('da-w1')::uuid and title = 'Неделя в твоих разделах';
  if t is distinct from '3 новых желания за неделю, без предложений — 2. Открой подборку и ответь первым.' then raise exception 'FAIL текст сводки: %', t; end if;
  if exists (select 1 from gimmi_digest.queue) then raise exception 'FAIL план не разобран'; end if;
  raise notice 'ok  п. 554: 520 продавцов без новых желаний не заслоняют 10 с желаниями — все 10 получили сводку в первый день';

  -- В тот же день второй проход никому не пишет повторно.
  n := gimmi_digest.run();
  select count(*) into m from gimmi_digest.sent;
  if n <> 0 or m <> 10 then raise exception 'FAIL повторный проход: отправлено %, всего отметок %', n, m; end if;
  raise notice 'ok  п. 554: повторный проход в тот же день никому не пишет второй раз';
end $$;

/* 2. Порции по 200: первая сразу, остальные заданиями низкой важности; очередь — кто дольше не получал сводку. */
do $$
declare b uuid := md5('da-buyer')::uuid; n integer; m integer; k integer; j record; v text;
begin
  perform pg_temp.sellers('da-p', 1, 450, 'Сводка 554 порции', 12);
  perform pg_temp.wish('da-p-wish', b, 'Сводка 554 порции');
  -- 1..50 получали сводку 10 дней назад, 51..100 — 8 дней назад, остальные — никогда.
  insert into gimmi_digest.sent (user_id, sent_at, wishes, unanswered)
  select md5('da-p' || i)::uuid, now() - make_interval(days => case when i <= 50 then 10 else 8 end), 1, 1 from generate_series(1, 100) i;

  n := gimmi_digest.run();
  if n <> 200 then raise exception 'FAIL первая порция: %, ожидалось 200', n; end if;
  select count(*) into m from gimmi_digest.queue;
  if m <> 250 then raise exception 'FAIL в плане осталось %, ожидалось 250', m; end if;
  if exists (select 1 from gimmi_digest.sent d where d.sent_at = now() and d.user_id in (select md5('da-p' || i)::uuid from generate_series(1, 100) i)) then
    raise exception 'FAIL в первой порции — уже получавшие сводку, а не получавшие ещё ждут'; end if;
  select count(*), min(priority), max(priority) into m, k, n from gimmi_ops_v151.jobs where kind = 'digest' and status = 'pending';
  if m <> 1 or k <> 90 or n <> 90 then raise exception 'FAIL задание следующей порции: штук %, важность %..%', m, k, n; end if;
  if (select max(priority) from gimmi_ops_v151.handlers where kind like 'outbox:%') >= 90 then raise exception 'FAIL порции сводки не ниже рассылок по важности'; end if;

  -- Вторая порция: оставшиеся 150 «никогда» и 50 получавших 10 дней назад; третья — получавшие 8 дней назад.
  n := gimmi_digest.portion('{}'::jsonb);
  if n <> 200 then raise exception 'FAIL вторая порция: %', n; end if;
  if exists (select 1 from gimmi_digest.queue q where q.user_id not in (select md5('da-p' || i)::uuid from generate_series(51, 100) i))
     or (select count(*) from gimmi_digest.queue) <> 50 then
    raise exception 'FAIL в очереди должны остаться 50 получавших сводку позже всех'; end if;
  select count(*) into m from gimmi_ops_v151.jobs where kind = 'digest' and status = 'pending';
  if m <> 2 then raise exception 'FAIL задание третьей порции не поставлено (%)', m; end if;

  -- Остаток разбирают задания диспетчера; повтор задания никому не пишет дважды.
  for j in select id from gimmi_ops_v151.jobs where kind = 'digest' and status = 'pending' order by id loop
    update gimmi_ops_v151.jobs set status = 'running', attempts = attempts + 1, locked_at = now() where id = j.id;
    v := gimmi_ops_v151.run_job(j.id, now());
    if v <> 'done' then raise exception 'FAIL задание порции: %', v; end if;
  end loop;
  if exists (select 1 from gimmi_digest.queue) then raise exception 'FAIL план не разобран до конца'; end if;
  if exists (select 1 from gimmi_ops_v151.jobs where kind = 'digest' and status = 'pending') then raise exception 'FAIL лишнее задание после конца плана'; end if;
  select count(*), count(distinct user_id) into m, k from gimmi_digest.sent d
   where d.sent_at = now() and d.user_id in (select md5('da-p' || i)::uuid from generate_series(1, 450) i);
  if m <> 450 or k <> 450 then raise exception 'FAIL сводок % разным людям %, ожидалось 450 и 450', m, k; end if;
  select count(*) into m from public.notifications where title = 'Неделя в твоих разделах' and recipient_id in (select md5('da-p' || i)::uuid from generate_series(1, 450) i);
  if m <> 450 then raise exception 'FAIL уведомлений о сводке %, ожидалось 450', m; end if;
  raise notice 'ok  п. 554: 450 получателей — три порции (200 + 200 + 50), сначала не получавшие сводку, никому дважды';
end $$;

/* 3. Между планом и отправкой: отключил сводку, зашёл, попал под ограничение — не пишем. */
do $$
declare b uuid := md5('da-buyer')::uuid; n integer; a uuid; c uuid; d uuid;
begin
  perform pg_temp.sellers('da-q', 1, 250, 'Сводка 554 между', 15);
  perform pg_temp.wish('da-q-wish', b, 'Сводка 554 между');
  n := gimmi_digest.run();
  if n <> 200 or (select count(*) from gimmi_digest.queue) <> 50 then raise exception 'FAIL подготовка: отправлено %, в плане %', n, (select count(*) from gimmi_digest.queue); end if;
  select user_id into a from gimmi_digest.queue order by ord limit 1;
  select user_id into c from gimmi_digest.queue order by ord offset 1 limit 1;
  select user_id into d from gimmi_digest.queue order by ord offset 2 limit 1;
  insert into gimmi_push.prefs (user_id, weekly) values (a, false);
  set local session_replication_role = replica;
  update auth.users set last_sign_in_at = now() where id = c;
  insert into public.hochu_suspensions (user_id, reason) values (d, 'Проверка сводки');
  set local session_replication_role = origin;
  n := gimmi_digest.portion('{}'::jsonb);
  if n <> 47 then raise exception 'FAIL отправлено %, ожидалось 47 (трое выбыли между планом и отправкой)', n; end if;
  if exists (select 1 from gimmi_digest.sent s where s.user_id in (a, c, d)) then raise exception 'FAIL сводка отключившему, зашедшему или ограниченному'; end if;
  raise notice 'ok  п. 554: отключивший сводку, зашедший и ограниченный после составления плана сводку не получают';
end $$;

/* 4. Числа общего запроса совпадают с прежним расчётом по одному продавцу (gimmi_digest.week) у 100 случайных продавцов. */
do $$
declare b uuid; x integer; bad integer; n integer; m integer; k integer; z integer; cats text[] := array['Сводка 554 А', 'Сводка 554 Б', 'Сводка 554 В'];
begin
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at, last_sign_in_at)
  select md5('da-mb' || i)::uuid, 'da-mb' || i || '@example.test', now() - interval '90 days', now() from generate_series(1, 6) i;
  insert into auth.users (id, email, created_at, last_sign_in_at)
  select md5('da-m' || i)::uuid, 'da-m' || i || '@example.test', now() - interval '200 days', now() - make_interval(days => 8 + i % 20) from generate_series(1, 150) i;
  -- Подписки: раздел (у каждого пятого — раздел без желаний), город или «любой», иногда границы бюджета, иногда выключена;
  -- у каждого третьего — вторая подписка, пересекающаяся с первой.
  insert into public.seller_subscriptions (seller_id, category, city, min_budget, max_budget, enabled)
  select md5('da-m' || i)::uuid, case when i % 5 = 2 then 'Сводка 554 Г' else cats[1 + i % 3] end,
         case i % 4 when 0 then 'Екатеринбург' when 1 then 'Казань' else '' end,
         case when i % 5 = 0 then 3000 end, case when i % 7 = 0 then 9000 end, i % 11 <> 0
    from generate_series(1, 150) i;
  insert into public.seller_subscriptions (seller_id, category, city, enabled)
  select md5('da-m' || i)::uuid, cats[1 + (i + 1) % 3], '', true from generate_series(1, 150) i where i % 3 = 0 and i % 5 <> 2;
  insert into public.seller_subscriptions (seller_id, category, city, enabled)
  select md5('da-m' || i)::uuid, cats[1 + i % 3], 'Пермь', true from generate_series(1, 150) i where i % 6 = 0 and i % 5 <> 2;
  set local session_replication_role = origin;
  -- Желания: 60 за неделю в трёх разделах и трёх городах, разные бюджеты; плюс старое, скрытое, закрытое.
  for x in 1..60 loop
    perform pg_temp.wish('da-mw' || x, md5('da-mb' || (1 + x % 6))::uuid, cats[1 + x % 3],
                         (array['Екатеринбург', 'Казань', 'Пермь'])[1 + (x / 3) % 3], 1000 + (x % 12) * 1000, make_interval(hours => x * 2));
  end loop;
  perform pg_temp.wish('da-mw-old', md5('da-mb1')::uuid, cats[1], 'Екатеринбург', 5000, interval '9 days');
  perform pg_temp.wish('da-mw-hidden', md5('da-mb2')::uuid, cats[2], 'Екатеринбург', 5000, interval '1 day', 'open', true);
  perform pg_temp.wish('da-mw-closed', md5('da-mb3')::uuid, cats[3], 'Екатеринбург', 5000, interval '1 day', 'closed');
  -- Собственное желание продавца, его же предложения, чужие предложения, чёрный список в обе стороны.
  perform pg_temp.wish('da-mw-own', md5('da-m2')::uuid, cats[1 + 2 % 3], 'Екатеринбург', 5000, interval '1 day');
  set local session_replication_role = replica;
  insert into public.offers (request_id, seller_id, price, description)
  select md5('da-mw' || i)::uuid, md5('da-m' || (i * 2))::uuid, 900, 'Предложение' from generate_series(1, 60) i where i % 4 = 0;
  insert into public.offers (request_id, seller_id, price, description)
  select md5('da-mw' || i)::uuid, md5('da-m' || (i + 61))::uuid, 900, 'Предложение' from generate_series(1, 60) i where i % 5 = 0;
  insert into hochu_workspace_private.blocks (owner_id, other_id)
  select md5('da-mb' || (1 + i % 6))::uuid, md5('da-m' || i)::uuid from generate_series(1, 150) i where i % 13 = 0;
  insert into hochu_workspace_private.blocks (owner_id, other_id)
  select md5('da-m' || i)::uuid, md5('da-mb' || (1 + i % 6))::uuid from generate_series(1, 150) i where i % 17 = 0;
  set local session_replication_role = origin;

  create temp table sample on commit drop as
    select md5('da-m' || i)::uuid as id from generate_series(1, 150) i order by md5('s' || i) limit 100;
  select count(*), count(*) filter (where w.wishes > 0), count(*) filter (where w.wishes = 0), count(*) filter (where w.unanswered < w.wishes)
    into n, m, z, k
    from sample s cross join lateral gimmi_digest.week(s.id) w;
  if m < 30 or z < 5 or k < 20 then raise exception 'FAIL выборка бедная: с желаниями %, без %, с отвеченными %', m, z, k; end if;
  select count(*) into bad
    from sample s cross join lateral gimmi_digest.week(s.id) w
    left join gimmi_digest.plan() p on p.seller_id = s.id
   where coalesce(p.wishes, 0) <> w.wishes or coalesce(p.unanswered, 0) <> (case when w.wishes = 0 then 0 else w.unanswered end);
  if bad <> 0 then raise exception 'FAIL числа сводки расходятся с прежним расчётом у % продавцов из 100', bad; end if;
  select count(*) into bad from sample s cross join lateral gimmi_digest.week(s.id) w
    left join gimmi_digest.plan_slice(array(select id from sample)) p on p.seller_id=s.id
   where coalesce(p.wishes,0)<>w.wishes or coalesce(p.unanswered,0)<>w.unanswered;
  if bad<>0 then raise exception 'FAIL расчёт порции отличается у % продавцов из 100',bad;end if;
  if exists (select 1 from gimmi_digest.plan() p where p.wishes = 0) then raise exception 'FAIL в плане продавец без новых желаний'; end if;
  raise notice 'ok  п. 554: числа общего запроса совпали с прежним расчётом у 100 продавцов (с желаниями %, без желаний %)', m, z;
end $$;

/* 5. Задача диспетчера, обработчик, права. */
do $$
begin
  if not exists (select 1 from gimmi_ops_v151.tasks where name = 'gimmi-digest' and enabled and fn = 'gimmi_digest.run()' and every = interval '1 day') then
    raise exception 'FAIL ежедневная задача сводки изменена'; end if;
  if gimmi_ops_v151.resolve((select fn from gimmi_ops_v151.handlers where kind = 'digest'), true) is null then raise exception 'FAIL обработчик порций не найден'; end if;
  if exists (select 1 from cron.job where command ilike '%gimmi_digest%') then raise exception 'FAIL новое расписание pg_cron'; end if;
  if has_function_privilege('authenticated', 'gimmi_digest.plan()', 'execute') or has_function_privilege('anon', 'gimmi_digest.portion(jsonb)', 'execute')
     or has_function_privilege('authenticated', 'gimmi_digest.run()', 'execute') or has_table_privilege('authenticated', 'gimmi_digest.queue', 'select')
     or has_schema_privilege('authenticated', 'gimmi_digest', 'usage') then
    raise exception 'FAIL сводки доступны с сайта'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL столбец с id пользователя вне удаления аккаунта'; end if;
  raise notice 'ok  п. 554: задача прежняя, порции — обработчик диспетчера, служебное закрыто от сайта';
end $$;

rollback;
