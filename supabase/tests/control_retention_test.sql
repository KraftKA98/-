-- ГИММИ, новый аудит, п. 553: CONTROL → «Удержание» — один проход и готовый итог. Всё в транзакции, откатывается.
-- Запуск: psql -X -q -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/control_retention_test.sql
\set QUIET on
begin;

-- Прежний расчёт (три вложенных поиска на человека) — как эталон для сверки.
create function pg_temp.retention_old() returns jsonb language plpgsql as $$
declare v jsonb; v_tz constant text := 'Asia/Yekaterinburg';
begin
  with u as (
    select x.id, date_trunc('week', x.created_at at time zone v_tz)::date wk, x.created_at
      from auth.users x where x.created_at > now() - interval '10 weeks'
  ), act as (
    select buyer_id uid, created_at at_ from public.requests
    union all select seller_id, created_at from public.offers
    union all select sender_id, created_at from public.messages
  ), c as (
    select u.wk, u.id,
      exists (select 1 from act a where a.uid = u.id and a.at_ >= u.created_at + interval '7 days' and a.at_ < u.created_at + interval '14 days') w1,
      exists (select 1 from act a where a.uid = u.id and a.at_ >= u.created_at + interval '14 days' and a.at_ < u.created_at + interval '21 days') w2,
      exists (select 1 from act a where a.uid = u.id and a.at_ >= u.created_at + interval '28 days' and a.at_ < u.created_at + interval '35 days') w4,
      exists (select 1 from public.offers o where o.seller_id = u.id) seller
    from u
  )
  select coalesce(jsonb_agg(jsonb_build_object('week', wk, 'users', n, 'sellers', s, 'w1', w1, 'w2', w2, 'w4', w4, 's_w1', s_w1, 's_w4', s_w4) order by wk desc), '[]'::jsonb) into v from (
    select wk, count(*) n, count(*) filter (where seller) s,
           round(100.0 * count(*) filter (where w1) / count(*)) w1, round(100.0 * count(*) filter (where w2) / count(*)) w2,
           round(100.0 * count(*) filter (where w4) / count(*)) w4,
           round(100.0 * count(*) filter (where seller and w1) / nullif(count(*) filter (where seller), 0)) s_w1,
           round(100.0 * count(*) filter (where seller and w4) / nullif(count(*) filter (where seller), 0)) s_w4
      from c group by wk) g;
  return jsonb_build_object('cohorts', v);
end $$;

/* 1. 200 человек за 10 недель: проценты прежнего и нового расчёта одинаковы. Действия — в том числе ровно на границах недель. */
do $$
declare v_old jsonb; v_new jsonb; n integer; old_reoffers integer; recent_offer uuid; stale_offer uuid; b uuid := md5('cr-old')::uuid; w uuid := md5('cr-wish')::uuid; o uuid := md5('cr-offer')::uuid;
begin
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at) values (b, 'cr-old@example.test', now() - interval '300 days');
  insert into public.requests (id, buyer_id, title, description, category, city, budget, status, created_at, expires_at)
  values (w, b, 'Желание для удержания', 'Проверка', 'Проверка 553', 'Екатеринбург', 5000, 'open', now() - interval '200 days', now() + interval '30 days');
  insert into public.offers (id, request_id, seller_id, price, description, created_at) values (o, w, b, 4000, 'Опорное предложение', now() - interval '199 days');
  -- 200 человек: регистрация от 0 до 69 дней назад (включая «только что» и «почти 10 недель»).
  insert into auth.users (id, email, created_at)
  select md5('cr-u' || i)::uuid, 'cr-u' || i || '@example.test', now() - make_interval(days => (i * 7) % 70, hours => i % 23, mins => i % 59)
    from generate_series(1, 200) i;
  -- Желания: у каждого третьего, через 0, 7, 9, 13, 14, 20, 21, 28, 30, 34, 35 дней после регистрации (в том числе ровно на границе).
  insert into public.requests (buyer_id, title, description, category, city, budget, status, created_at, expires_at)
  select u.id, 'Желание ' || i, 'Проверка', 'Проверка 553', 'Екатеринбург', 5000, 'closed',
         u.created_at + make_interval(days => (array[0, 7, 9, 13, 14, 20, 21, 28, 30, 34, 35])[1 + i % 11]), now() + interval '30 days'
    from generate_series(1, 200) i join auth.users u on u.id = md5('cr-u' || i)::uuid
   where i % 3 = 0 and u.created_at + make_interval(days => (array[0, 7, 9, 13, 14, 20, 21, 28, 30, 34, 35])[1 + i % 11]) <= now();
  -- Предложения (продавцы): у каждого четвёртого, на секунду раньше границы и ровно на ней.
  insert into public.offers (request_id, seller_id, price, description, created_at)
  select md5('cr-wr' || i)::uuid, u.id, 900, 'Предложение',
         u.created_at + make_interval(days => (array[7, 14, 28, 35, 10, 1])[1 + i % 6]) - make_interval(secs => i % 2)
    from generate_series(1, 200) i join auth.users u on u.id = md5('cr-u' || i)::uuid
   where i % 4 = 0 and u.created_at + make_interval(days => (array[7, 14, 28, 35, 10, 1])[1 + i % 6]) <= now();
  -- Сообщения: у каждого пятого, на 8-й, 15-й и 29-й день.
  insert into public.messages (offer_id, sender_id, body, created_at)
  select o, u.id, 'Сообщение', u.created_at + make_interval(days => d)
    from generate_series(1, 200) i join auth.users u on u.id = md5('cr-u' || i)::uuid cross join unnest(array[8, 15, 29]) d
   where i % 5 = 0 and u.created_at + make_interval(days => d) <= now();
  set local session_replication_role = origin;

  v_old := pg_temp.retention_old();
  v_new := gimmi_core.gimmi_control_retention();
  if v_old is distinct from (v_new - 'reoffers_7d') then
    raise exception 'FAIL «Удержание»: новый расчёт отличается от прежнего. Было: % Стало: %', v_old, v_new; end if;
  -- П. 933: новая метрика повторных предложений не изменяет старые когорты;
  -- учитывает только отправленные за последние семь дней, а не старые записи.
  old_reoffers := (select count(*) from gimmi_reoffer.sent where created_at > now() - interval '7 days');
  if (v_new->>'reoffers_7d')::integer is distinct from old_reoffers then
    raise exception 'FAIL нет корректной метрики повторных предложений: %', v_new; end if;
  select id into recent_offer from public.offers where seller_id <> b order by id limit 1;
  select id into stale_offer from public.offers where seller_id <> b and id <> recent_offer order by id limit 1;
  insert into gimmi_reoffer.sent (offer_id, source, created_at)
  values (recent_offer, o, now() - interval '1 day'), (stale_offer, o, now() - interval '8 days');
  v_new := gimmi_core.gimmi_control_retention();
  if (v_new->>'reoffers_7d')::integer is distinct from old_reoffers + 1
     or (v_new - 'reoffers_7d') is distinct from v_old then
    raise exception 'FAIL повторные предложения: свежие, старые и когорты: %', v_new; end if;
  select coalesce(sum((c->>'users')::integer), 0) into n from jsonb_array_elements(v_new->'cohorts') c;
  if n < 200 then raise exception 'FAIL в расчёт попало % человек, ожидалось не меньше 200', n; end if;
  if jsonb_array_length(v_new->'cohorts') < 10 then raise exception 'FAIL недель в расчёте %', jsonb_array_length(v_new->'cohorts'); end if;
  if not exists (select 1 from jsonb_array_elements(v_new->'cohorts') c where (c->>'w1')::integer between 1 and 99)
     or not exists (select 1 from jsonb_array_elements(v_new->'cohorts') c where (c->>'w4')::integer > 0)
     or not exists (select 1 from jsonb_array_elements(v_new->'cohorts') c where (c->>'sellers')::integer > 0 and c->>'s_w1' is not null) then
    raise exception 'FAIL данные проверки бедные: %', v_new; end if;
  raise notice 'ok  п. 553: на % людях за 10 недель проценты нового расчёта совпали с прежним (недель: %)', n, jsonb_array_length(v_new->'cohorts');
end $$;

/* 2. Экран читает сохранённый итог; считает его ночная задача диспетчера. */
do $$
declare v jsonb; v_owner uuid := md5('cr-owner')::uuid; v_plain uuid := md5('cr-u1')::uuid; t text; ok boolean := false; n integer;
begin
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at) values (v_owner, 'cr-owner@example.test', now() - interval '400 days');
  insert into public.hochu_owners (user_id, created_at) values (v_owner, now() - interval '5 years') on conflict do nothing;
  set local session_replication_role = origin;
  delete from gimmi_core.control_cache where key = 'retention';

  -- Первый заход до ночного расчёта: итог считается один раз и сохраняется.
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  v := public.gimmi_control('retention', '{}'::jsonb);
  if v->'cohorts' is distinct from gimmi_core.gimmi_control_retention()->'cohorts' or v->>'computed_at' is null then
    raise exception 'FAIL экран «Удержание»: %', v; end if;
  if (select count(*) from gimmi_core.control_cache where key = 'retention' and duration_ms is not null) <> 1 then raise exception 'FAIL итог не сохранён'; end if;
  -- Дальше экран ничего не считает — отдаёт сохранённое.
  update gimmi_core.control_cache set data = '{"cohorts": [], "mark": 553}'::jsonb, computed_at = now() - interval '5 hours' where key = 'retention';
  v := public.gimmi_control('retention', '{}'::jsonb);
  if (v->>'mark')::integer is distinct from 553 or (v->>'computed_at')::timestamptz <> now() - interval '5 hours' then
    raise exception 'FAIL экран пересчитал итог вместо чтения сохранённого: %', v; end if;

  -- Ночная задача обновляет итог.
  select * into t from gimmi_ops_v151.run_task('gimmi-control-nightly', now());
  v := public.gimmi_control('retention', '{}'::jsonb);
  if v ? 'mark' or jsonb_array_length(v->'cohorts') < 10 or (v->>'computed_at')::timestamptz <> now() then
    raise exception 'FAIL ночная задача не обновила итог (задача: %): %', t, v; end if;
  if not exists (select 1 from gimmi_ops_v151.tasks where name = 'gimmi-control-nightly' and enabled and every = interval '1 day'
                    and last_status = 'ok' and extract(hour from anchor_at at time zone 'Asia/Yekaterinburg') between 0 and 5) then
    raise exception 'FAIL ночная задача: %', (select to_jsonb(x) from gimmi_ops_v151.tasks x where name = 'gimmi-control-nightly'); end if;
  if exists (select 1 from cron.job where command ilike '%control_nightly%' or command ilike '%control_retention%') then raise exception 'FAIL новое расписание pg_cron'; end if;
  raise notice 'ok  п. 553: экран читает сохранённый итог с отметкой времени; итог обновляет ночная задача диспетчера';

  -- Не администратору раздел закрыт, как и раньше; служебное с сайта не вызвать.
  perform set_config('request.jwt.claims', json_build_object('sub', v_plain, 'role', 'authenticated')::text, true);
  begin
    perform public.gimmi_control('retention', '{}'::jsonb);
  exception when insufficient_privilege then
    ok := sqlerrm = 'Раздел доступен только администраторам';
    if not ok then raise exception 'FAIL текст отказа: %', sqlerrm; end if;
  end;
  if not ok then raise exception 'FAIL «Удержание» открылось не администратору'; end if;
  perform set_config('request.jwt.claims', '', true);
  if has_function_privilege('authenticated', 'gimmi_core.gimmi_control_retention()', 'execute')
     or has_function_privilege('authenticated', 'gimmi_core.gimmi_control_nightly()', 'execute')
     or has_function_privilege('anon', 'gimmi_core.gimmi_control_nightly()', 'execute')
     or has_function_privilege('authenticated', 'gimmi_core.gimmi_control_today(text, jsonb)', 'execute')
     or has_function_privilege('anon', 'public.gimmi_control(text, jsonb)', 'execute')
     or has_table_privilege('authenticated', 'gimmi_core.control_cache', 'select') then
    raise exception 'FAIL служебные функции или итог доступны с сайта'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL столбец с id пользователя вне удаления аккаунта'; end if;
  raise notice 'ok  п. 553: не администратору раздел закрыт с прежним текстом; служебное закрыто от сайта';
end $$;

rollback;
