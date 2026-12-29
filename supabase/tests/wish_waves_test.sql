-- ГИММИ, новый аудит, пп. 549, 591, 552: кого и когда зовём на новое желание. Всё в транзакции, откатывается.
-- Запуск: psql -X -q -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/wish_waves_test.sql
\set QUIET on
begin;

-- Общие заготовки: продавцы с подпиской и желания пишутся без триггеров (нужны тысячи строк), задания запускаются явно.
create function pg_temp.sellers(p_tag text, p_from integer, p_to integer, p_city text default '') returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at)
  select md5(p_tag || i)::uuid, p_tag || i || '@example.test', now() - interval '30 days' from generate_series(p_from, p_to) i;
  insert into public.seller_subscriptions (seller_id, category, city, enabled)
  select md5(p_tag || i)::uuid, 'Электроника', p_city, true from generate_series(p_from, p_to) i;
  set local session_replication_role = origin;
end $$;
create function pg_temp.wish(p_tag text, p_buyer uuid, p_age interval default '0') returns uuid language plpgsql as $$
declare v uuid := md5(p_tag)::uuid;
begin
  set local session_replication_role = replica;
  insert into public.requests (id, buyer_id, title, description, category, city, budget, status, is_hidden, created_at, expires_at)
  values (v, p_buyer, 'Наушники ' || p_tag, 'Описание желания для проверки', 'Электроника', 'Екатеринбург', 5000, 'open', false,
          now() - p_age, now() + interval '30 days');
  set local session_replication_role = origin;
  return v;
end $$;
create function pg_temp.publish(p_wish uuid) returns text language sql as $$
  select gimmi_outbox.run(jsonb_build_object('t', 'requests', 'op', 'INSERT', 'id', p_wish))
$$;

/* 1. П. 549: 1 000 подписанных и 20 желаний — зовём всех по очереди, а не одних и тех же 250. */
do $$
declare b uuid := md5('ww-buyer')::uuid; w uuid; i integer; n integer; m integer; t text;
begin
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at) values (b, 'ww-buyer@example.test', now() - interval '90 days');
  set local session_replication_role = origin;
  perform pg_temp.sellers('ww-s', 1, 1000);
  for i in 1..20 loop
    w := pg_temp.wish('ww-' || i, b);
    t := pg_temp.publish(w);
    if t <> 'шагов: 2' then raise exception 'FAIL задание публикации: %', t; end if;
  end loop;

  select count(distinct recipient_id), count(*) into n, m from public.notifications where title = 'Подходящая заявка';
  if n < 900 then raise exception 'FAIL разных получателей %, ожидалось не меньше 900', n; end if;
  if m <> 5000 then raise exception 'FAIL уведомлений %, ожидалось 5000 (20 желаний по 250)', m; end if;
  select max(c) into n from (select count(*) c from public.notifications where title = 'Подходящая заявка' group by request_id) x;
  if n > 250 then raise exception 'FAIL в первой волне % на желание, ожидалось не больше 250', n; end if;
  select max(c) into n from (select count(*) c from public.notifications where title = 'Подходящая заявка' group by request_id, recipient_id) x;
  if n <> 1 then raise exception 'FAIL человек узнал об одном желании % раз', n; end if;
  select max(c) - min(c) into n from (select count(*) c from gimmi_outbox.wish_calls group by seller_id) x;
  if n > 1 then raise exception 'FAIL желания розданы неровно: разница % между продавцами', n; end if;
  raise notice 'ok  п. 549: 20 желаний узнали 1 000 разных продавцов, в волне не больше 250, каждому поровну';

  -- Повтор того же задания никого не зовёт второй раз и не начинает следующую волну раньше времени.
  w := md5('ww-1')::uuid;
  perform pg_temp.publish(w);
  select count(*) into n from public.notifications where request_id = w and title = 'Подходящая заявка';
  if n <> 250 then raise exception 'FAIL после повтора задания уведомлений о желании %, ожидалось 250', n; end if;
  raise notice 'ok  п. 549: повтор задания не зовёт никого дважды';

  -- Вторая волна — через час, если предложений нет; третья — ещё через 23 часа; четвёртой нет.
  select count(*) into n from gimmi_ops_v151.jobs j where j.kind = 'outbox:requests' and j.status = 'pending' and j.payload ->> 'op' = 'WAVE'
     and j.payload ->> 'id' = w::text and j.payload #>> '{ctx,wave}' = '2' and j.run_at between now() + interval '59 minutes' and now() + interval '61 minutes';
  if n <> 1 then raise exception 'FAIL задание второй волны через час: %', n; end if;
  t := gimmi_outbox.run(jsonb_build_object('t', 'requests', 'op', 'WAVE', 'id', w, 'ctx', '{"wave": 2}'::jsonb));
  select count(*), count(distinct recipient_id) into n, m from public.notifications where request_id = w and title = 'Подходящая заявка';
  if n <> 500 or m <> 500 then raise exception 'FAIL после второй волны уведомлений % (разных %), ожидалось 500', n, m; end if;
  if not exists (select 1 from gimmi_ops_v151.jobs j where j.kind = 'outbox:requests' and j.status = 'pending' and j.payload #>> '{ctx,wave}' = '3'
                    and j.payload ->> 'id' = w::text and j.run_at between now() + interval '22 hours' and now() + interval '24 hours') then
    raise exception 'FAIL нет задания третьей волны через сутки'; end if;
  perform gimmi_outbox.run(jsonb_build_object('t', 'requests', 'op', 'WAVE', 'id', w, 'ctx', '{"wave": 3}'::jsonb));
  select count(*), count(distinct recipient_id) into n, m from public.notifications where request_id = w and title = 'Подходящая заявка';
  if n <> 750 or m <> 750 then raise exception 'FAIL после третьей волны % (разных %), ожидалось 750', n, m; end if;
  if exists (select 1 from gimmi_ops_v151.jobs j where j.payload ->> 'id' = w::text and j.payload #>> '{ctx,wave}' = '4') then
    raise exception 'FAIL поставлена четвёртая волна'; end if;
  raise notice 'ok  п. 549: вторая волна через час, третья через сутки — по 250 новых продавцов, четвёртой нет';

  -- На желание ответили — следующих не зовём.
  w := md5('ww-2')::uuid;
  set local session_replication_role = replica;
  insert into public.offers (request_id, seller_id, price, description) values (w, md5('ww-s1')::uuid, 4000, 'Есть такие наушники');
  set local session_replication_role = origin;
  perform gimmi_outbox.run(jsonb_build_object('t', 'requests', 'op', 'WAVE', 'id', w, 'ctx', '{"wave": 2}'::jsonb));
  select count(*) into n from public.notifications where request_id = w and title = 'Подходящая заявка';
  if n <> 250 then raise exception 'FAIL при готовом предложении вторая волна позвала ещё: %', n; end if;
  -- Закрытое желание — тоже.
  w := md5('ww-3')::uuid;
  set local session_replication_role = replica;
  update public.requests set status = 'closed' where id = w;
  set local session_replication_role = origin;
  perform gimmi_outbox.run(jsonb_build_object('t', 'requests', 'op', 'WAVE', 'id', w, 'ctx', '{"wave": 2}'::jsonb));
  select count(*) into n from public.notifications where request_id = w and title = 'Подходящая заявка';
  if n <> 250 then raise exception 'FAIL закрытое желание: вторая волна позвала ещё: %', n; end if;
  raise notice 'ok  п. 549: есть предложение или желание закрыто — следующая волна никого не зовёт';

  -- Подпись «сколько продавцов узнает» — с учётом волн: до 750, а не 250.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  n := public.gimmi_wish_reach(md5('ww-4')::uuid);
  perform set_config('request.jwt.claims', '', true);
  if n <> 750 then raise exception 'FAIL подпись после публикации: %, ожидалось 750', n; end if;
  raise notice 'ok  п. 549: автору показано 750 продавцов — три волны по 250';

  -- Письма — тем, кого позвали, отдельным заданием «следом»; повтор письма не дублирует.
  select count(*) into n from gimmi_ops_v151.jobs j where j.kind = 'outbox:requests.after' and j.payload ->> 'op' = 'MAIL' and j.payload ->> 'id' = md5('ww-5')::uuid::text;
  if n <> 1 then raise exception 'FAIL задание писем: %', n; end if;
  t := gimmi_outbox.run(jsonb_build_object('t', 'requests', 'op', 'MAIL', 'id', md5('ww-5')::uuid, 'q', 'after'));
  select count(*) into n from gimmi_mail157_private.outbox o where o.kind = 'wishes' and md5('ww-5')::uuid = any (o.items);
  select count(*) into m from gimmi_outbox.wish_calls c where c.request_id = md5('ww-5')::uuid;
  if t <> 'шагов: 1' or n <> 250 or m <> 250 then raise exception 'FAIL письма: итог %, писем %, позвали %', t, n, m; end if;
  perform gimmi_outbox.run(jsonb_build_object('t', 'requests', 'op', 'MAIL', 'id', md5('ww-5')::uuid, 'q', 'after'));
  select count(*) into n from gimmi_mail157_private.outbox o where o.kind = 'wishes' and md5('ww-5')::uuid = any (o.items);
  if n <> 250 then raise exception 'FAIL повтор задания писем: %', n; end if;
  if exists (select 1 from gimmi_mail157_private.outbox o where o.kind = 'wishes' and md5('ww-5')::uuid = any (o.items)
               and not exists (select 1 from gimmi_outbox.wish_calls c where c.request_id = md5('ww-5')::uuid and c.seller_id = o.recipient)) then
    raise exception 'FAIL письмо тому, кого не звали'; end if;
  raise notice 'ok  п. 549: письмо получают те же 250, кого позвали; повтор не дублирует';
end $$;

/* 2. П. 591: чёрный список в любую сторону — ни уведомления, ни письма, ни PRO; остальные получают. */
do $$
declare b uuid := md5('wb-buyer')::uuid; x uuid := md5('wb-s1')::uuid; y uuid := md5('wb-s2')::uuid; z uuid := md5('wb-s3')::uuid;
  p uuid := md5('wb-s4')::uuid; w uuid; n integer;
begin
  delete from public.seller_subscriptions where seller_id in (select md5('ww-s' || i)::uuid from generate_series(1, 1000) i);
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at) values (b, 'wb-buyer@example.test', now() - interval '90 days');
  set local session_replication_role = origin;
  perform pg_temp.sellers('wb-s', 1, 4);
  insert into hochu_workspace_private.blocks (owner_id, other_id) values (b, x), (z, b), (b, p);
  insert into public.hochu_pro_entitlements_v19 (seller_id, valid_until) values (p, now() + interval '30 days');
  w := pg_temp.wish('wb-1', b);
  perform pg_temp.publish(w);
  perform gimmi_outbox.drain();
  if exists (select 1 from public.notifications where request_id = w and recipient_id in (x, z, p)) then
    raise exception 'FAIL продавец из чёрного списка получил уведомление о желании'; end if;
  if exists (select 1 from gimmi_mail157_private.outbox o where o.recipient in (x, z, p) and w = any (o.items)) then
    raise exception 'FAIL продавец из чёрного списка получил письмо'; end if;
  select count(*) into n from public.notifications where request_id = w and recipient_id = y and title = 'Подходящая заявка';
  if n <> 1 or not exists (select 1 from gimmi_mail157_private.outbox o where o.recipient = y and w = any (o.items)) then
    raise exception 'FAIL другой подписанный продавец не получил уведомление и письмо'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform public.hochu_pro_alert_batch_v192(250);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  n := public.gimmi_wish_reach(w);
  perform set_config('request.jwt.claims', '', true);
  if exists (select 1 from public.notifications where request_id = w and recipient_id = p) then
    raise exception 'FAIL продавец с PRO из чёрного списка получил оповещение страховочной задачей'; end if;
  if n <> 1 then raise exception 'FAIL в подписи автору учтены продавцы из чёрного списка: %', n; end if;
  raise notice 'ok  п. 591: блокировка в любую сторону — нет уведомления, письма и PRO; другой продавец получил всё';
  -- Аудит 118, п. 806: «Корпоративный заказ» — своё уведомление, правило то же. Заказ с данными компании получает только y.
  insert into gimi_v145_private.seller_b2b (user_id, enabled, vat) select unnest(array[x, y, z, p]), true, 'both';
  insert into public.profiles (id, display_name) values (b, 'Покупатель') on conflict (id) do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.gimi_corp_save_v145(w, jsonb_build_object('quantity', 50, 'need_by', current_date + 20, 'company_name', 'ООО Пример', 'inn', '7707083893', 'contact_name', 'Имя Фамилия'));
  perform set_config('request.jwt.claims', '', true);
  if exists (select 1 from public.notifications where request_id = w and title ~ 'Корпоративный заказ' and recipient_id in (x, z, p)) then
    raise exception 'FAIL «Корпоративный заказ» пришёл продавцу из чёрного списка'; end if;
  select count(*) into n from public.notifications where request_id = w and title ~ 'Корпоративный заказ';
  if n <> 1 or not exists (select 1 from public.notifications where request_id = w and title ~ 'Корпоративный заказ' and recipient_id = y) then
    raise exception 'FAIL «Корпоративный заказ» должен получить только незаблокированный продавец, уведомлений %', n; end if;
  raise notice 'ok  п. 806: «Корпоративный заказ» не приходит при блокировке в любую сторону, остальным приходит';
end $$;

/* 3. П. 552: PRO-оповещение — в том же задании, одно на желание, по силе совпадения; прочитанное остаётся прочитанным. */
do $$
declare b uuid := md5('wp-buyer')::uuid; late uuid; w uuid; w_old uuid; n integer; m integer; t text; j jsonb; v_read timestamptz;
begin
  delete from public.seller_subscriptions where seller_id in (select md5('wb-s' || i)::uuid from generate_series(1, 4) i);
  set local session_replication_role = replica;
  update public.requests set status = 'closed' where status = 'open';  -- желания прежних разделов теста в страховочную рассылку не идут
  insert into auth.users (id, email, created_at) values (b, 'wp-buyer@example.test', now() - interval '90 days');
  set local session_replication_role = origin;
  perform pg_temp.sellers('wp-p', 1, 590);                  -- PRO, подписка на все города
  perform pg_temp.sellers('wp-p', 591, 600, 'Екатеринбург'); -- PRO, подписка на город желания: совпадение сильнее
  perform pg_temp.sellers('wp-f', 1, 400);                  -- без PRO
  insert into public.hochu_pro_entitlements_v19 (seller_id, valid_until)
  select md5('wp-p' || i)::uuid, now() + interval '30 days' from generate_series(1, 600) i;
  insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth)
  values (md5('wp-p1')::uuid, 'https://push.example.test/wp-p1', repeat('k', 40), repeat('a', 16));
  insert into gimmi_push.prefs (user_id, quiet) values (md5('wp-p1')::uuid, false);

  w := pg_temp.wish('wp-1', b);
  t := pg_temp.publish(w);
  select count(*), count(distinct recipient_id) into n, m from public.notifications where request_id = w and title = '⭐ PRO · Умное совпадение';
  if n <> 600 or m <> 600 then raise exception 'FAIL PRO-оповещений % (разных получателей %), ожидалось 600 сразу', n, m; end if;
  if exists (select 1 from public.notifications x where x.request_id = w and x.title = 'Подходящая заявка'
               and x.recipient_id in (select seller_id from public.hochu_pro_entitlements_v19)) then
    raise exception 'FAIL продавец с PRO получил ещё и обычное уведомление'; end if;
  select count(*) into n from public.notifications where request_id = w and title = 'Подходящая заявка';
  if n <> 250 then raise exception 'FAIL обычных уведомлений в том же задании %, ожидалось 250', n; end if;
  select count(*) into n from public.hochu_pro_alert_deliveries_v192 d join public.notifications x on x.id = d.notification_id and x.recipient_id = d.seller_id
   where d.request_id = w;
  if n <> 600 then raise exception 'FAIL доставок PRO со ссылкой на уведомление %, ожидалось 600', n; end if;
  raise notice 'ok  п. 552: 600 продавцов с PRO получили оповещение в задании публикации, по одному; остальные — свои 250';

  -- Сила совпадения: подписка на город желания — 90, на все города — 75 (свежее желание даёт +5).
  select body into t from public.notifications where request_id = w and recipient_id = md5('wp-p600')::uuid;
  if t not like 'Совпадение 90/100 · «Наушники wp-1» · Екатеринбург · бюджет 5 000 ₽' then raise exception 'FAIL текст PRO-оповещения: %', t; end if;
  select body into t from public.notifications where request_id = w and recipient_id = md5('wp-p1')::uuid;
  if t not like 'Совпадение 75/100 %' then raise exception 'FAIL сила совпадения без города: %', t; end if;
  raise notice 'ok  п. 552: в оповещении — сила совпадения';

  -- Страховочная задача после волны никого не оповещает второй раз.
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  j := public.hochu_pro_alert_batch_v192(500);
  if (j ->> 'processed')::int <> 0 then raise exception 'FAIL страховочная задача оповестила повторно: %', j; end if;

  -- Продавец купил PRO позже: его обычное уведомление дополняется, но прочитанное остаётся прочитанным.
  select x.recipient_id into late from public.notifications x where x.request_id = w and x.title = 'Подходящая заявка' order by x.recipient_id limit 1;
  update public.notifications set read_at = now() - interval '5 minutes' where request_id = w and recipient_id = late and title = 'Подходящая заявка'
  returning read_at into v_read;
  if v_read is null then raise exception 'FAIL заготовка: продавец без PRO не получил обычное уведомление'; end if;
  insert into public.hochu_pro_entitlements_v19 (seller_id, valid_until) values (late, now() + interval '30 days');
  j := public.hochu_pro_alert_batch_v192(500);
  select count(*), max(title), max(read_at) into n, t, v_read from public.notifications where request_id = w and recipient_id = late;
  if n <> 1 or t <> '⭐ PRO · Умное совпадение' or v_read is null or (j ->> 'enriched_existing')::int <> 1 then
    raise exception 'FAIL дополнение уведомления: штук %, тема %, прочитано %, итог %', n, t, v_read, j; end if;
  raise notice 'ok  п. 552: страховочная задача не дублирует, прочитанное уведомление не становится непрочитанным';

  -- Страховочная задача: новые желания — первыми, внутри желания — сначала сильное совпадение.
  delete from public.hochu_pro_entitlements_v19 where seller_id not in (md5('wp-p600')::uuid, md5('wp-p1')::uuid);
  w_old := pg_temp.wish('wp-old', b, interval '40 hours');
  w := pg_temp.wish('wp-new', b, interval '2 hours');
  j := public.hochu_pro_alert_batch_v192(1);
  if not exists (select 1 from public.hochu_pro_alert_deliveries_v192 d where d.request_id = w and d.seller_id = md5('wp-p600')::uuid and d.score = 85)
     or (select count(*) from public.hochu_pro_alert_deliveries_v192 d where d.request_id in (w, w_old)) <> 1 then
    raise exception 'FAIL порядок страховочной задачи: %', (select jsonb_agg(to_jsonb(d)) from public.hochu_pro_alert_deliveries_v192 d where d.request_id in (w, w_old)); end if;
  j := public.hochu_pro_alert_batch_v192(500);
  if (j ->> 'processed')::int <> 3 then raise exception 'FAIL остаток страховочной задачи: %', j; end if;
  perform set_config('request.jwt.claims', '', true);
  -- Волна после страховочной задачи: PRO уже оповещён — второго оповещения нет.
  perform pg_temp.publish(w);
  select count(*) into n from public.notifications where request_id = w and recipient_id in (md5('wp-p600')::uuid, md5('wp-p1')::uuid);
  if n <> 2 then raise exception 'FAIL после волны у продавцов с PRO % уведомлений о желании, ожидалось по одному', n; end if;
  raise notice 'ok  п. 552: страховочная задача — новые желания и сильные совпадения первыми; волна после неё не дублирует';

  -- На телефон PRO-оповещения идут не чаще раза в час, как и обычные: второе за час ждёт в очереди.
  select count(*) into n from gimmi_push.held where user_id = md5('wp-p1')::uuid and why = 'hour';
  if n < 1 then raise exception 'FAIL второе PRO-оповещение за час ушло на телефон сразу'; end if;
  raise notice 'ok  п. 552: правило «не чаще раза в час» действует и на PRO-оповещения';
end $$;

/* 4. Сохранённые поиски: совпало 700 человек — уведомлены все, желание уходит из очереди только после этого. */
do $$
declare b uuid := md5('wq-buyer')::uuid; w uuid; n integer; v_block uuid := md5('wq-u700')::uuid;
begin
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at) values (b, 'wq-buyer@example.test', now() - interval '90 days');
  insert into auth.users (id, email, created_at)
  select md5('wq-u' || i)::uuid, 'wq-u' || i || '@example.test', now() - interval '30 days' from generate_series(1, 700) i;
  insert into public.saved_searches (user_id, name, created_at)
  select md5('wq-u' || i)::uuid, 'Все желания', now() - interval '1 day' from generate_series(1, 700) i;
  set local session_replication_role = origin;
  insert into hochu_workspace_private.blocks (owner_id, other_id) values (b, v_block);
  w := pg_temp.wish('wq-1', b);
  insert into hochu_search_private.pending_v158 (request_id) values (w);

  perform hochu_search_private.process_pending_v158();
  select count(*) into n from public.notifications where request_id = w and title = 'Совпадение с сохранённым поиском';
  if n <> 500 then raise exception 'FAIL первая порция: %, ожидалось 500', n; end if;
  if not exists (select 1 from hochu_search_private.pending_v158 q where q.request_id = w and q.after_user is not null) then
    raise exception 'FAIL желание ушло из очереди, хотя уведомлены не все'; end if;
  perform hochu_search_private.process_pending_v158();
  select count(*), count(distinct recipient_id) into n from public.notifications where request_id = w and title = 'Совпадение с сохранённым поиском';
  if n <> 699 then raise exception 'FAIL уведомлены %, ожидалось 699 (700 без одного из чёрного списка)', n; end if;
  if exists (select 1 from public.notifications where request_id = w and recipient_id = v_block) then
    raise exception 'FAIL уведомлён владелец поиска из чёрного списка автора'; end if;
  if exists (select 1 from hochu_search_private.pending_v158 q where q.request_id = w) then raise exception 'FAIL желание осталось в очереди'; end if;
  select max(c) into n from (select count(*) c from public.notifications where request_id = w group by recipient_id) x;
  if n <> 1 then raise exception 'FAIL повторное уведомление одному человеку'; end if;
  raise notice 'ok  п. 549: сохранённый поиск у 700 человек — уведомлены все (кроме чёрного списка), по одному разу';
end $$;

/* 5. Одобренное после проверки желание — та же первая волна; подбор групп — отдельным заданием с меньшей важностью. */
do $$
declare b uuid := md5('wr-buyer')::uuid; s uuid := md5('wr-s1')::uuid; w uuid; n integer; q gimmi_v151_safety.queue;
begin
  delete from public.seller_subscriptions where category = 'Электроника';
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at) values (b, 'wr-buyer@example.test', now() - interval '90 days');
  set local session_replication_role = origin;
  perform pg_temp.sellers('wr-s', 1, 1);
  w := pg_temp.wish('wr-1', b);
  set local session_replication_role = replica;
  update public.requests set is_hidden = true where id = w;
  set local session_replication_role = origin;
  perform pg_temp.publish(w);
  if exists (select 1 from public.notifications where request_id = w) then raise exception 'FAIL уведомление о желании на проверке'; end if;
  q := jsonb_populate_record(null::gimmi_v151_safety.queue, jsonb_build_object('kind', 'request', 'request_id', w));
  perform gimmi_v151_safety.release(q);
  perform gimmi_outbox.drain();
  select count(*) into n from public.notifications where request_id = w and recipient_id = s and title = 'Подходящая заявка';
  if n <> 1 then raise exception 'FAIL после одобрения продавец получил % уведомлений', n; end if;
  perform gimmi_v151_safety.release(q);
  perform gimmi_outbox.drain();
  select count(*) into n from public.notifications where request_id = w and recipient_id = s;
  if n <> 1 then raise exception 'FAIL повторное одобрение — повторное уведомление'; end if;

  if gimmi_outbox.steps('requests', 'INSERT') <> array['requests.match', 'requests.monitor'] or gimmi_outbox.steps('requests', 'AFTER') <> array['requests.stars']
     or gimmi_outbox.steps('requests', 'MAIL') <> array['requests.mail'] then raise exception 'FAIL состав заданий'; end if;
  select count(*) into n from gimmi_ops_v151.handlers h where (h.kind = 'outbox:requests' and h.priority = 15 and h.max_attempts = 3)
     or (h.kind = 'outbox:requests.after' and h.priority > 15 and h.max_attempts >= 2);
  if n <> 2 then raise exception 'FAIL очереди заданий: %', n; end if;
  raise notice 'ok  одобренное желание — волной, один раз; уведомления продавцам — своим заданием с повторами, остальное — следом';
end $$;

/* 6. Права: клиент не читает журнал вызовов и не вызывает отбор. */
do $$ declare e text; begin
  set local role authenticated;
  begin perform 1 from gimmi_outbox.wish_calls limit 1; e := 'выполнено'; exception when others then e := sqlstate; end;
  reset role;
  if e <> '42501' then raise exception 'FAIL authenticated читает wish_calls: %', e; end if;
  if has_function_privilege('authenticated', 'gimmi_outbox.request_sellers(public.requests)', 'execute')
     or has_function_privilege('anon', 'gimmi_outbox.request_match(public.requests, jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.hochu_pro_alert_batch_v192(integer)', 'execute') then
    raise exception 'FAIL функции рассылки доступны клиенту'; end if;
  if (select count(*) from gimmi_core.deletion_gaps()) <> 0 then raise exception 'FAIL столбец с id пользователя вне удаления аккаунта'; end if;
  raise notice 'ok  права: журнал вызовов и функции рассылки закрыты от клиента; данные уходят вместе с аккаунтом';
end $$;
rollback;
