-- ГИММИ, новый аудит, п. 551: «Вместе дешевле» — сверка только нового желания, хранимые признаки, полная сверка
-- по одному разделу с остановкой и продолжением. Всё в транзакции, откатывается.
-- Запуск: psql -X -q -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/stars_incremental_test.sql
\set QUIET on
begin;

-- Состав групп одной строкой: желания каждой группы по порядку, группы по порядку.
create function pg_temp.groups(p_like text default 'Проверка 551%') returns text language sql as $$
  select coalesce(string_agg(g, ';' order by g), '') from (
    select string_agg(c.request_id::text, ',' order by c.request_id) as g
      from gimmi_v151_stars.stars s join gimmi_v151_stars.candidates c on c.star_id = s.id
     where s.category like p_like group by s.id) z
$$;
-- Вернуть разделы проверки к началу: группы убраны, желания закрыты (хранимые признаки остаются).
create function pg_temp.reset() returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  delete from public.notifications where title like '✨ Вместе дешевле%';
  delete from gimmi_v151_stars.candidates where star_id in (select id from gimmi_v151_stars.stars where category like 'Проверка 551%');
  delete from public.hochu_crowd_campaigns_v200 where id in (select campaign_id from gimmi_v151_stars.stars where category like 'Проверка 551%');
  delete from gimmi_v151_stars.stars where category like 'Проверка 551%';
  delete from gimmi_v151_stars.sweeps;
  update public.requests set status = 'closed' where category like 'Проверка 551%';
  set local session_replication_role = origin;
end $$;
create function pg_temp.status(p_id uuid, p_status text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.requests set status = p_status where id = p_id;
  set local session_replication_role = origin;
end $$;
-- Желание без триггеров. Покупатель у каждого желания свой.
create function pg_temp.wish(p_tag text, p_cat text, p_title text, p_brand text, p_model text, p_cond text, p_city text,
                             p_budget numeric, p_age interval, p_get text default 'Самовывоз') returns uuid language plpgsql as $$
declare v uuid := md5('si-' || p_tag)::uuid; b uuid := md5('si-b-' || p_tag)::uuid;
begin
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at) values (b, 'si-' || p_tag || '@example.test', now() - interval '90 days');
  insert into public.requests (id, buyer_id, title, description, category, city, budget, quantity, status, is_hidden, created_at, expires_at)
  values (v, b, p_title, 'Бренд / марка: ' || p_brand || E'\nМодель: ' || p_model || E'\nСостояние: ' || p_cond || E'\nПолучение: ' || p_get,
          p_cat, p_city, p_budget, 1, 'closed', false, now() - p_age, now() + interval '25 days');
  set local session_replication_role = origin;
  return v;
end $$;

/* Данные: два раздела по 48 желаний. В каждом — модели с разными исходами:
   A — все совместимы (одна группа растёт); B — два города без доставки (две группы, желание подходит только одной);
   C — новое и б/у (две группы); D — два далёких бюджета (две группы); E — по одному-два желания (группы нет);
   F — другой регион с доставкой (группа «по региону»). */
do $$
declare i integer; c text; v_owner uuid := md5('si-owner')::uuid; n integer := 0;
begin
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at) values (v_owner, 'si-owner@example.test', now() - interval '900 days');
  delete from public.hochu_owners;
  insert into public.hochu_owners (user_id, created_at) values (v_owner, now() - interval '10 years');
  set local session_replication_role = origin;
  for i in 1..96 loop
    c := 'Проверка 551 · ' || (i % 2);
    n := (i - 1) / 2;  -- номер внутри раздела: 0..47
    perform case n % 8
      when 0 then pg_temp.wish(i::text, c, 'Смартфон Альфа A1', 'Альфа', 'A1', 'Новое', 'Екатеринбург', 50000 + (n % 5) * 1000, make_interval(mins => 200 - i))
      when 1 then pg_temp.wish(i::text, c, 'Наушники Бета B2', 'Бета', 'B2', 'Новое', case when (n / 8) % 2 = 0 then 'Екатеринбург' else 'Москва' end, 9000 + (n % 3) * 300, make_interval(mins => 200 - i))
      when 2 then pg_temp.wish(i::text, c, 'Пылесос Гамма C3', 'Гамма', 'C3', case when (n / 8) % 2 = 0 then 'Новое' else 'Б/у' end, 'Екатеринбург', 20000 + (n % 4) * 500, make_interval(mins => 200 - i))
      when 3 then pg_temp.wish(i::text, c, 'Монитор Дельта D4', 'Дельта', 'D4', 'Новое', 'Екатеринбург', case when (n / 8) % 2 = 0 then 15000 else 60000 end + (n % 3) * 400, make_interval(mins => 200 - i))
      when 4 then pg_temp.wish(i::text, c, 'Редкость ' || i, 'Эпсилон', 'E' || i, 'Новое', 'Екатеринбург', 30000, make_interval(mins => 200 - i))
      when 5 then pg_temp.wish(i::text, c, 'Кофемашина Дзета F6', 'Дзета', 'F6', 'Не имеет значения', case when (n / 8) % 2 = 0 then 'Екатеринбург' else 'Каменск-Уральский' end, 40000 + (n % 4) * 700, make_interval(mins => 200 - i), 'Доставка')
      when 6 then pg_temp.wish(i::text, c, 'Смартфон Альфа A1 чёрный', 'Альфа', 'A1', 'Не имеет значения', 'Екатеринбург', 52000, make_interval(mins => 200 - i))
      else        pg_temp.wish(i::text, c, 'Планшет Эта G' || (n % 16), 'Эта', 'G' || (n % 16), 'Новое', 'Екатеринбург', 25000, make_interval(mins => 200 - i))
    end;
  end loop;
end $$;

/* 1. Признаки считаются один раз и хранятся; меняется желание — пересчитываются. */
do $$
declare w uuid := md5('si-1')::uuid; v_cat text := gimi_v117_private.norm('Проверка 551 · 1'); t1 tid; t2 tid; n integer; v jsonb;
begin
  perform pg_temp.status(w, 'open');
  v := gimmi_v151_stars.detect_one(w);
  if not (v->>'done')::boolean then raise exception 'FAIL сверка одного желания не закончена: %', v; end if;
  select count(*) into n from gimmi_v151_stars.features x join public.requests r on r.id = x.request_id
   where r.id = w and x.src = gimmi_v151_stars.feat_src(r) and x.f = gimmi_v151_stars.feat(r);
  if n <> 1 then raise exception 'FAIL признаки желания не сохранены или не совпадают с расчётом'; end if;
  select ctid into t1 from gimmi_v151_stars.features where request_id = w;
  perform gimmi_v151_stars.detect_one(w);
  perform gimmi_v151_stars.pool(v_cat);
  select ctid into t2 from gimmi_v151_stars.features where request_id = w;
  if t1 <> t2 then raise exception 'FAIL признаки пересчитаны без изменения желания'; end if;
  raise notice 'ok  п. 551: признаки желания посчитаны один раз и совпадают с прежним расчётом';

  set local session_replication_role = replica;
  update public.requests set title = 'Смартфон Альфа A1 синий', budget = 51000 where id = w;
  set local session_replication_role = origin;
  perform gimmi_v151_stars.pool(v_cat);
  select count(*) into n from gimmi_v151_stars.features x join public.requests r on r.id = x.request_id
   where r.id = w and x.src = gimmi_v151_stars.feat_src(r) and x.f = gimmi_v151_stars.feat(r) and (x.f).unit_budget = 51000;
  if n <> 1 then raise exception 'FAIL после изменения желания признаки не пересчитаны'; end if;
  -- Набор для подбора — тот же, что даёт прежняя функция.
  for i in 1..96 loop perform pg_temp.status(md5('si-' || i)::uuid, 'open'); end loop;
  select count(*) into n from (
    (select (x).id from unnest(gimmi_v151_stars.pool(v_cat)) x except select f.id from gimmi_v151_stars.eligible(v_cat) f)
    union all
    (select f.id from gimmi_v151_stars.eligible(v_cat) f except select (x).id from unnest(gimmi_v151_stars.pool(v_cat)) x)) d;
  if n <> 0 or cardinality(gimmi_v151_stars.pool(v_cat)) <> 48 then raise exception 'FAIL набор желаний для подбора отличается от прежнего: %', n; end if;
  select count(*) into n from unnest(gimmi_v151_stars.pool(v_cat)) x join public.requests r on r.id = (x).id
   where x is distinct from gimmi_v151_stars.feat(r);
  if n <> 0 then raise exception 'FAIL хранимые признаки расходятся с расчётом у % желаний', n; end if;
  raise notice 'ok  п. 551: изменённое желание пересчитано; набор для подбора — тот же, что у прежней функции';
  perform pg_temp.reset();
end $$;

/* 2. Желания публикуются по одному: сверка только нового даёт те же группы, что прежний полный расчёт. */
do $$
declare i integer; v_new text; v_old text; n_new integer; n_old integer; m integer; v jsonb;
begin
  for i in 1..96 loop
    perform pg_temp.status(md5('si-' || i)::uuid, 'open');
    v := gimmi_v151_stars.detect_one(md5('si-' || i)::uuid);
    if not (v->>'done')::boolean then raise exception 'FAIL желание %: сверка не закончена: %', i, v; end if;
  end loop;
  v_new := pg_temp.groups();
  select count(*) into n_new from gimmi_v151_stars.stars where category like 'Проверка 551%';
  select count(*) into m from gimmi_v151_stars.candidates c join gimmi_v151_stars.stars s on s.id = c.star_id where s.category like 'Проверка 551%';
  if n_new < 12 then raise exception 'FAIL групп найдено %, данные проверки рассчитаны минимум на 12', n_new; end if;
  if exists (select 1 from public.notifications where title = '✨ Вместе дешевле · Можно купить вместе' group by recipient_id, request_id having count(*) > 1) then
    raise exception 'FAIL покупателю дважды сообщили об одной группе'; end if;
  if (select count(*) from public.notifications where title = '✨ Вместе дешевле · Можно купить вместе') <> m then
    raise exception 'FAIL уведомлений «Можно купить вместе» не столько, сколько желаний в группах (%)', m; end if;

  perform pg_temp.reset();
  for i in 1..96 loop
    perform pg_temp.status(md5('si-' || i)::uuid, 'open');
    perform gimmi_v151_stars.detect((select category from public.requests where id = md5('si-' || i)::uuid), true);
  end loop;
  v_old := pg_temp.groups();
  select count(*) into n_old from gimmi_v151_stars.stars where category like 'Проверка 551%';
  if n_new <> n_old then raise exception 'FAIL групп: новый расчёт %, прежний %', n_new, n_old; end if;
  if v_new <> v_old then raise exception 'FAIL состав групп отличается от прежнего расчёта'; end if;
  raise notice 'ok  п. 551: 96 желаний по одному — % групп, % желаний в группах, состав совпал с прежним расчётом', n_new, m;
end $$;

/* 3. Полная сверка: по одному разделу, с остановкой и продолжением; итог — как у прежнего полного расчёта. */
do $$
declare i integer; v_old text; v_new text; v_step text; n integer; calls integer := 0; v jsonb; z record;
begin
  -- Прежний расчёт «все разделы сразу» с чистого листа.
  perform pg_temp.reset();
  for i in 1..96 loop perform pg_temp.status(md5('si-' || i)::uuid, 'open'); end loop;
  perform gimmi_v151_stars.detect('Проверка 551 · 0', false);
  perform gimmi_v151_stars.detect('Проверка 551 · 1', false);
  v_old := pg_temp.groups();

  -- Новая полная сверка за один проход.
  perform pg_temp.reset();
  for i in 1..96 loop perform pg_temp.status(md5('si-' || i)::uuid, 'open'); end loop;
  v := gimmi_v151_stars.sweep(interval '60 seconds', true);
  if (v->>'partial')::boolean or (v->>'swept')::integer < 2 then raise exception 'FAIL полная сверка не закончена: %', v; end if;
  v_new := pg_temp.groups();
  if v_new <> v_old then raise exception 'FAIL полная сверка дала другие группы, чем прежний расчёт'; end if;
  if exists (select 1 from gimmi_v151_stars.sweeps where cat like 'проверка 551%' and (started_at is not null or swept_at is null)) then
    raise exception 'FAIL раздел не отмечен сверенным'; end if;
  -- Сверенный раздел второй раз за сутки не берётся.
  v := gimmi_v151_stars.sweep(interval '60 seconds', true);
  if (v->>'swept')::integer <> 0 or (v->>'created')::integer <> 0 then raise exception 'FAIL повторная сверка в те же сутки: %', v; end if;
  raise notice 'ok  п. 551: полная сверка разделов дала те же группы, что прежний расчёт; второй раз за сутки не запускается';

  -- То же самое, но с остановкой после каждого шага (отведено 0 секунд): каждый вызов продолжает с места остановки.
  perform pg_temp.reset();
  for i in 1..96 loop perform pg_temp.status(md5('si-' || i)::uuid, 'open'); end loop;
  loop
    v := gimmi_v151_stars.sweep(interval '0', true);
    calls := calls + 1;
    if calls = 3 then
      select * into z from gimmi_v151_stars.sweeps where started_at is not null;
      if z.cat is null or z.phase <> 2 or z.after_id is null then raise exception 'FAIL место остановки не записано: %', to_jsonb(z); end if;
      if (select count(*) from gimmi_v151_stars.sweeps where started_at is not null) <> 1 then raise exception 'FAIL начато больше одного раздела сразу'; end if;
    end if;
    exit when not (v->>'partial')::boolean and (v->>'swept')::integer = 0;
    if calls > 400 then raise exception 'FAIL сверка с остановками не заканчивается'; end if;
  end loop;
  v_step := pg_temp.groups();
  if v_step <> v_old then raise exception 'FAIL сверка с остановками дала другие группы'; end if;
  if calls < 40 then raise exception 'FAIL остановок было мало (%): подбор не прерывался', calls; end if;
  raise notice 'ok  п. 551: сверка с остановкой после каждого шага (% вызовов) продолжает с места остановки и даёт те же группы', calls;
end $$;

/* 4. Подбор оборван — уведомления продавцам всё равно созданы; оборванный по времени подбор продолжается сам. */
do $$
declare w uuid; s uuid := md5('si-seller')::uuid; t text; n integer; v jsonb; v_def text; v_star uuid; r public.requests; v_cat text;
begin
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at) values (s, 'si-seller@example.test', now() - interval '30 days');
  insert into public.seller_subscriptions (seller_id, category, city, enabled) values (s, 'Проверка 551 · 0', '', true);
  set local session_replication_role = origin;
  if (select h1.priority >= h2.priority from gimmi_ops_v151.handlers h1, gimmi_ops_v151.handlers h2
       where h1.kind = 'outbox:requests' and h2.kind = 'outbox:requests.after') then
    raise exception 'FAIL задание «сообщить продавцам» не важнее подбора групп'; end if;

  -- Новое желание как копия участника самой поздней группы раздела: подходит только ей.
  select c.star_id, c.request_id into v_star, w from gimmi_v151_stars.stars st join gimmi_v151_stars.candidates c on c.star_id = st.id
   where st.category = 'Проверка 551 · 0' order by st.created_at desc, st.id desc, c.request_id limit 1;
  select * into r from public.requests where id = w;
  w := pg_temp.wish('late', r.category, r.title, gimi_v117_private.attr(r.description, 'Бренд / марка'), gimi_v117_private.attr(r.description, 'Модель'),
                    gimi_v117_private.attr(r.description, 'Состояние'), r.city, r.budget, interval '0', gimi_v117_private.attr(r.description, 'Получение'));
  perform pg_temp.status(w, 'open');

  -- 4а. Подбор падает с ошибкой: шаг «сообщить продавцам» уже выполнен своим заданием.
  v_def := pg_get_functiondef('gimmi_v151_stars.detect_one(uuid, interval)'::regprocedure);
  create or replace function gimmi_v151_stars.detect_one(p_request uuid, p_budget interval default interval '10 seconds')
  returns jsonb language plpgsql security definer set search_path = '' as $f$ begin raise exception 'подбор оборван'; end $f$;
  t := gimmi_outbox.run(jsonb_build_object('t', 'requests', 'op', 'INSERT', 'id', w));
  if t <> 'шагов: 2' then raise exception 'FAIL задание публикации: %', t; end if;
  t := gimmi_outbox.run(jsonb_build_object('t', 'requests', 'op', 'AFTER', 'id', w, 'q', 'after'));
  if t not like 'шагов: 0; ошибки: requests.stars: подбор оборван%' then raise exception 'FAIL оборванный подбор: %', t; end if;
  select count(*) into n from public.notifications where recipient_id = s and request_id = w and title = 'Подходящая заявка';
  if n <> 1 then raise exception 'FAIL подбор оборван — продавец не получил уведомление (%)', n; end if;
  select count(*) into n from gimmi_ops_v151.jobs j where j.kind = 'outbox:requests.after' and j.status = 'pending'
     and j.payload ->> 'id' = w::text and j.payload -> 'steps' = '["requests.stars"]'::jsonb and (j.payload ->> 'try')::integer = 1;
  if n <> 1 then raise exception 'FAIL повтор оборванного подбора не поставлен (%)', n; end if;
  if exists (select 1 from gimmi_v151_stars.candidates where request_id = w) then raise exception 'FAIL оборванный подбор оставил след'; end if;
  execute v_def;
  raise notice 'ok  п. 551: подбор групп оборван ошибкой — уведомление продавцу создано, повтор подбора поставлен в очередь';

  -- 4б. Подбор не уложился во время (отведено 0 секунд, в разделе несколько групп): раздел помечен, сверка продолжит сама.
  v_cat := gimi_v117_private.norm(r.category);
  delete from gimmi_v151_stars.sweeps where cat = v_cat;
  v := gimmi_v151_stars.detect_one(w, interval '0');
  if (v->>'done')::boolean or (v->>'attached')::integer <> 0 then raise exception 'FAIL ожидалась остановка по времени: %', v; end if;
  if not exists (select 1 from gimmi_v151_stars.sweeps where cat = v_cat and started_at is not null) then
    raise exception 'FAIL раздел не помечен для продолжения'; end if;
  v := gimmi_v151_stars.sweep(interval '60 seconds', false);
  if not exists (select 1 from gimmi_v151_stars.candidates where request_id = w and star_id = v_star) then
    raise exception 'FAIL после продолжения желание не попало в свою группу: %', v; end if;
  if exists (select 1 from gimmi_v151_stars.sweeps where cat = v_cat and started_at is not null) then raise exception 'FAIL раздел остался недосверенным'; end if;
  -- Повтор задания из очереди ничего не дублирует.
  t := gimmi_outbox.run(jsonb_build_object('t', 'requests', 'op', 'AFTER', 'id', w, 'q', 'after', 'steps', '["requests.stars"]'::jsonb, 'try', 1));
  if t <> 'шагов: 1' then raise exception 'FAIL повтор подбора: %', t; end if;
  select count(*) into n from gimmi_v151_stars.candidates where request_id = w;
  if n <> 1 then raise exception 'FAIL желание в группах % раз', n; end if;
  select count(*) into n from public.notifications where request_id = w and title = '✨ Вместе дешевле · Можно купить вместе';
  if n <> 1 then raise exception 'FAIL уведомлений о группе %, ожидалось 1', n; end if;
  raise notice 'ok  п. 551: подбор, остановленный по времени, продолжен ближайшей сверкой; повтор задания ничего не дублирует';
end $$;

/* 5. Ночь, задача диспетчера, права. */
do $$
declare v jsonb;
begin
  if not gimmi_v151_stars.night(timestamptz '2027-01-10 02:30:00+05') or not gimmi_v151_stars.night(timestamptz '2027-01-10 05:59:00+05')
     or gimmi_v151_stars.night(timestamptz '2027-01-10 06:00:00+05') or gimmi_v151_stars.night(timestamptz '2027-01-10 14:00:00+05')
     or gimmi_v151_stars.night(timestamptz '2027-01-10 23:59:00+05') then
    raise exception 'FAIL ночь для полной сверки — с 0 до 6 часов по Екатеринбургу'; end if;
  v := gimmi_v151_stars.tick();
  if not (v ? 'swept' and v ? 'closed') then raise exception 'FAIL задача диспетчера: %', v; end if;
  if (select fn from gimmi_ops_v151.tasks where name = 'stars_detect_v151') <> 'gimmi_v151_stars.tick()' then raise exception 'FAIL задача диспетчера переименована'; end if;
  if exists (select 1 from cron.job where command ilike '%sweep%' or command ilike '%detect_one%') then raise exception 'FAIL новое расписание pg_cron'; end if;
  if has_function_privilege('authenticated', 'gimmi_v151_stars.detect_one(uuid, interval)', 'execute')
     or has_function_privilege('anon', 'gimmi_v151_stars.sweep(interval, boolean)', 'execute')
     or has_function_privilege('authenticated', 'gimmi_v151_stars.pool(text, uuid)', 'execute')
     or has_function_privilege('authenticated', 'gimmi_v151_stars.detect_core(text, uuid, timestamptz, integer, timestamptz, uuid)', 'execute')
     or has_function_privilege('anon', 'gimmi_v151_stars.feat_src(public.requests)', 'execute')
     or has_table_privilege('authenticated', 'gimmi_v151_stars.features', 'select')
     or has_table_privilege('anon', 'gimmi_v151_stars.sweeps', 'select') then
    raise exception 'FAIL служебные функции и таблицы подбора доступны с сайта'; end if;
  if (select count(*) from gimmi_core.deletion_gaps()) <> 0 then raise exception 'FAIL столбец с id пользователя вне удаления аккаунта'; end if;
  raise notice 'ok  п. 551: ночь — с 0 до 6 по Екатеринбургу; задача диспетчера прежняя; служебное закрыто от сайта';
end $$;

rollback;
