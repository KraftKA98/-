-- ГИММИ (новый аудит, группа «Защита данных сделки»): пп. 556, 558, 560. Одна транзакция, в конце откат.
--   556 — желание со сделкой или с идущими торгами автор удалить не может; без сделки — может; удаление аккаунта и очистка идут;
--   558 — пустое действие (p_action = null) отклоняется до любой работы, наличие меняет только продавец;
--   560 — время сообщения, предложения, фото предложения и жалобы ставит сервер.
\set QUIET on
begin;
create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8556-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
create function pg_temp.as_service() returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', '', true); perform set_config('role', 'postgres', true); end $$;
create table pg_temp.w (n integer primary key, wish uuid, offer uuid, deal uuid);
grant select on pg_temp.w to authenticated;
set session_replication_role = replica;
-- 1 — продавец, 2 — покупатель, 3 — посторонний, 4 — второй покупатель (его аккаунт удаляем целиком), 5 — второй продавец
do $$ declare n integer; begin
  for n in 1..5 loop
    insert into auth.users (id, email, email_confirmed_at, created_at) values (pg_temp.u(n), 't556-' || n || '@example.invalid', now(), now() - interval '90 days');
    insert into public.profiles (id, display_name, city) values (pg_temp.u(n), 'Тест ' || n, 'Екатеринбург') on conflict (id) do nothing;
  end loop;
end $$;
-- Желание с предложением; p_status = null — без сделки.
create function pg_temp.wish(p_n integer, p_buyer integer, p_status text) returns void language plpgsql as $$
declare r uuid; o uuid; v uuid; begin
  insert into public.requests (buyer_id, title, category, city, budget, expires_at, status)
    values (pg_temp.u(p_buyer), 'Желание ' || p_n, 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days', case when p_status is null then 'open' else 'closed' end) returning id into r;
  insert into public.offers (request_id, seller_id, price, description) values (r, pg_temp.u(1), 900, 'Хорошее состояние') returning id into o;
  insert into public.messages (offer_id, sender_id, body) values (o, pg_temp.u(1), 'Могу привезти завтра');
  if p_status is not null then
    insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at)
      values (r, o, pg_temp.u(p_buyer), pg_temp.u(1), p_status, now() - interval '5 days', case when p_status = 'completed' then now() - interval '3 days' end) returning id into v;
    insert into hochu_workspace_private.flow (deal_id, stage) values (v, p_status) on conflict (deal_id) do nothing;
  end if;
  insert into pg_temp.w values (p_n, r, o, v);
end $$;
-- 1 — завершённая сделка со спором и двумя отзывами; 2 — без сделки; 3 — идут торги; 4 и 5 — желания покупателя 4 (со сделкой и без)
select pg_temp.wish(1, 2, 'completed'), pg_temp.wish(2, 2, null), pg_temp.wish(3, 2, null), pg_temp.wish(4, 4, 'completed'), pg_temp.wish(5, 4, null) \g /dev/null
-- 6 — открытое желание с предложением (наличие, выбор); 7 — идущая сделка (условия, команда, сроки); 8 — завершённая сделка (оценка сервиса)
select pg_temp.wish(6, 2, null), pg_temp.wish(7, 2, 'selected'), pg_temp.wish(8, 2, 'completed') \g /dev/null
insert into hochu_growth_private.cases (deal_id, opened_by, reason) select deal, pg_temp.u(1), 'Покупатель не выходит на связь после получения' from pg_temp.w where n = 1;
insert into hochu_growth_private.evidence (deal_id, author_id, note) select deal, pg_temp.u(1), 'Снимок переписки с подтверждением получения' from pg_temp.w where n = 1;
insert into public.seller_reviews (deal_id, buyer_id, seller_id, rating, comment) select deal, pg_temp.u(2), pg_temp.u(1), 1, 'Товар не работает' from pg_temp.w where n = 1;
insert into hochu_growth_private.buyer_reviews (deal_id, seller_id, buyer_id, rating, comment) select deal, pg_temp.u(1), pg_temp.u(2), 2, 'Долго отвечал' from pg_temp.w where n = 1;
insert into hochu_auction_private.auctions (request_id, buyer_id, starts_at, ends_at, min_step) select wish, pg_temp.u(2), now() - interval '1 hour', now() + interval '1 day', 10 from pg_temp.w where n = 3;
set session_replication_role = origin;

-- ───────────── 556. Удаление желания ─────────────
do $$ begin
  if has_function_privilege('authenticated', 'gimmi_market.wish_delete_guard()', 'execute') or has_function_privilege('anon', 'gimmi_market.wish_delete_guard()', 'execute') then
    raise exception 'FAIL сторож удаления доступен клиенту'; end if;
end $$;
select pg_temp.as_user(2);
do $$ declare k integer; v_deal uuid := (select deal from pg_temp.w where n = 1); begin
  -- Со сделкой: отказ с понятным текстом, сделка, спор, доказательство и оба отзыва на месте.
  begin
    delete from public.requests where id = (select wish from pg_temp.w where n = 1);
    raise exception 'FAIL желание со сделкой удалено';
  exception when object_not_in_prerequisite_state then
    if sqlerrm <> 'Желание со сделкой удалить нельзя — его можно закрыть' then raise exception 'FAIL текст отказа: %', sqlerrm; end if;
  end;
  perform pg_temp.as_service();
  select (select count(*) from public.deals where id = v_deal) + (select count(*) from hochu_growth_private.cases where deal_id = v_deal)
       + (select count(*) from hochu_growth_private.evidence where deal_id = v_deal) + (select count(*) from public.seller_reviews where deal_id = v_deal)
       + (select count(*) from hochu_growth_private.buyer_reviews where deal_id = v_deal) + (select count(*) from public.messages where offer_id = (select offer from pg_temp.w where n = 1)) into k;
  if k <> 6 then raise exception 'FAIL после отказа пропали данные сделки: %', k; end if;
  -- Идут торги: отказ.
  perform pg_temp.as_user(2);
  begin
    delete from public.requests where id = (select wish from pg_temp.w where n = 3);
    raise exception 'FAIL желание с идущими торгами удалено';
  exception when object_not_in_prerequisite_state then
    if sqlerrm not like 'Пока идут торги%' then raise exception 'FAIL текст отказа при торгах: %', sqlerrm; end if;
  end;
end $$;
-- Посторонний не удаляет чужое желание (политика), автор без сделки — удаляет вместе с предложением и перепиской.
select pg_temp.as_user(3);
do $$ declare k integer; begin
  delete from public.requests where id = (select wish from pg_temp.w where n = 2);
  get diagnostics k = row_count;
  if k <> 0 then raise exception 'FAIL посторонний удалил чужое желание'; end if;
end $$;
select pg_temp.as_user(2);
do $$ declare k integer; begin
  delete from public.requests where id = (select wish from pg_temp.w where n = 2);
  get diagnostics k = row_count;
  if k <> 1 then raise exception 'FAIL желание без сделки не удалилось: %', k; end if;
  perform pg_temp.as_service();
  if exists (select 1 from public.offers where id = (select offer from pg_temp.w where n = 2)) then raise exception 'FAIL предложение удалённого желания осталось'; end if;
  -- Торги закончились, сделки нет — желание удаляется.
  update hochu_auction_private.auctions set starts_at = now() - interval '2 days', ends_at = now() - interval '1 day' where request_id = (select wish from pg_temp.w where n = 3);
  perform pg_temp.as_user(2);
  delete from public.requests where id = (select wish from pg_temp.w where n = 3);
  get diagnostics k = row_count;
  if k <> 1 then raise exception 'FAIL желание после окончания торгов не удалилось'; end if;
end $$;
-- Удаление аккаунта покупателя 4 проходит до конца: заявка → файлы → очистка → учётная запись → квитанция.
select pg_temp.as_service();
do $$ declare j uuid; v jsonb; begin
  j := (hochu_deletion_private.worker('begin', jsonb_build_object('user_id', pg_temp.u(4), 'token', repeat('ab', 32)))->>'id')::uuid;
  perform hochu_deletion_private.worker('prepare', jsonb_build_object('id', j));
  v := hochu_deletion_private.worker('files', jsonb_build_object('id', j));
  perform hochu_deletion_private.worker('ack', jsonb_build_object('id', j, 'files', v));
  perform hochu_deletion_private.worker('purge', jsonb_build_object('id', j));
  delete from auth.users where id = pg_temp.u(4);
  perform hochu_deletion_private.worker('finish', jsonb_build_object('id', j));
  if (select stage from hochu_deletion_private.jobs where id = j) <> 'done' then raise exception 'FAIL удаление аккаунта не дошло до конца'; end if;
  if exists (select 1 from public.requests where buyer_id = pg_temp.u(4)) or exists (select 1 from public.deals where buyer_id = pg_temp.u(4))
     or exists (select 1 from public.requests where id in (select wish from pg_temp.w where n in (4, 5))) then
    raise exception 'FAIL после удаления аккаунта остались желания или сделки';
  end if;
  -- Очистка по срокам (служебная, без пользователя) удаляет и желание со сделкой, если правило его отобрало: сторож её не держит.
  delete from public.requests where id = (select wish from pg_temp.w where n = 1);
  if exists (select 1 from public.deals where id = (select deal from pg_temp.w where n = 1)) then raise exception 'FAIL служебное удаление остановлено сторожем'; end if;
  raise notice 'ok deal_data_guard: 556 удаление желания';
end $$;

-- ───────────── 558. Пустое действие и чужое наличие ─────────────
create function pg_temp.avail() returns text language sql security definer as $$
  select a.status || '|' || coalesce(a.note, '') || '|' || a.revision || '|' || (select count(*) from gimi_v119_private.availability_history h where h.offer_id = a.offer_id)
    from gimi_v119_private.availability a where a.offer_id = (select offer from pg_temp.w where n = 6) $$;
-- Вызов с пустым действием: нужен отказ 22023 «Неизвестное действие».
create function pg_temp.refused(p_fn text, p_data jsonb) returns void language plpgsql as $$
begin
  execute format('select public.%I(null, $1)', p_fn) using p_data;
  raise exception 'FAIL % с пустым действием отработала', p_fn;
exception when invalid_parameter_value then
  if sqlerrm <> 'Неизвестное действие' then raise exception 'FAIL % с пустым действием: %', p_fn, sqlerrm; end if;
end $$;
select pg_temp.as_user(1);
select public.gimi_offer_availability_v119('set', jsonb_build_object('offer_id', (select offer from pg_temp.w where n = 6), 'status', 'to_order', 'note', 'Привезу за неделю')) \g /dev/null
do $$ declare v_offer uuid := (select offer from pg_temp.w where n = 6); v_fake jsonb; v_was text := pg_temp.avail(); k integer; begin
  v_fake := jsonb_build_object('offer_id', v_offer, 'status', 'in_stock', 'note', 'Доставка бесплатно, гарантия 3 года');
  if v_was <> 'to_order|Привезу за неделю|1|1' then raise exception 'FAIL продавец не смог указать наличие: %', v_was; end if;
  -- покупатель и посторонний: пустое действие — отказ, запись о наличии и история не меняются, уведомлений продавцу нет
  for k in 2..3 loop
    perform pg_temp.as_user(k);
    perform pg_temp.refused('gimi_offer_availability_v119', v_fake);
    begin perform public.gimi_offer_availability_v119('set', v_fake); raise exception 'FAIL чужой изменил наличие (set)';
    exception when no_data_found then null; end;
    begin perform public.gimi_offer_availability_v119('arrived', v_fake); raise exception 'FAIL чужой отметил поступление';
    exception when no_data_found then null; end;
    begin perform public.gimi_offer_availability_v119('удалить', v_fake); raise exception 'FAIL неизвестное действие принято';
    exception when invalid_parameter_value then null; end;
  end loop;
  if pg_temp.avail() <> v_was then raise exception 'FAIL наличие изменено не продавцом: %', pg_temp.avail(); end if;
  -- продавец не отвечает за покупателя, а наличие меняет как раньше
  perform pg_temp.as_user(1);
  begin perform public.gimi_offer_availability_v119('answer', jsonb_build_object('offer_id', v_offer, 'answer', 'wait')); raise exception 'FAIL продавец ответил за покупателя';
  exception when no_data_found then null; end;
  perform pg_temp.refused('gimi_offer_availability_v119', v_fake);
  perform public.gimi_offer_availability_v119('set', jsonb_build_object('offer_id', v_offer, 'status', 'expected', 'expected_from', (current_date + 5)::text, 'note', 'Жду поставку'));
  if pg_temp.avail() not like 'expected|Жду поставку|2|2' then raise exception 'FAIL продавец не смог изменить наличие: %', pg_temp.avail(); end if;
  perform pg_temp.as_user(2);
  perform public.gimi_offer_availability_v119('answer', jsonb_build_object('offer_id', v_offer, 'answer', 'wait', 'term_revision', 2));
  if jsonb_array_length(public.gimi_offer_availability_v119('get', jsonb_build_object('request_id', (select wish from pg_temp.w where n = 6)))->'items') <> 1 then
    raise exception 'FAIL покупатель не видит наличие'; end if;
end $$;
-- Четыре похожие функции и сроки сделки: пустое действие — отказ, ничего не записано.
select pg_temp.as_user(2);
do $$ declare v_offer uuid := (select offer from pg_temp.w where n = 6); v_deal uuid := (select deal from pg_temp.w where n = 7); v_done uuid := (select deal from pg_temp.w where n = 8); v jsonb; begin
  v := public.gimi_selection_v122('terms', jsonb_build_object('offer_id', v_offer));
  perform pg_temp.refused('gimi_selection_v122', jsonb_build_object('offer_id', v_offer, 'expected', v->'version'));
  perform pg_temp.refused('gimi_deal_terms_v122', jsonb_build_object('deal_id', v_deal));
  perform pg_temp.refused('gimi_deal_team_v120', jsonb_build_object('deal_id', v_deal));
  perform pg_temp.refused('gimmi_nps_v156', jsonb_build_object('deal_id', v_done, 'score', 0, 'comment', 'пустое действие'));
  perform pg_temp.refused('hochu_guidance_v32', jsonb_build_object('deal_id', v_deal, 'revision', 0));
  perform pg_temp.as_user(1);
  perform pg_temp.refused('gimi_selection_v122', jsonb_build_object('offer_id', v_offer, 'expected', v->'version'));
  perform pg_temp.refused('hochu_guidance_v32', jsonb_build_object('deal_id', v_deal, 'revision', 0));
  perform pg_temp.as_service();
  if exists (select 1 from public.deals where offer_id = v_offer) then raise exception 'FAIL пустое действие выбрало предложение'; end if;
  if exists (select 1 from gimmi_v156_private.nps where deal_id = v_done) then raise exception 'FAIL пустое действие записало оценку сервиса'; end if;
  if exists (select 1 from hochu_guidance_private.events where deal_id = v_deal) then raise exception 'FAIL пустое действие записало событие о сроках'; end if;
end $$;
-- Общая проверка: ни одна функция с параметром p_action, доступная вошедшему, не выполняет пустое действие.
select pg_temp.as_service();
do $$ declare f record; v jsonb; v_ok text[] := array[
    -- чтение своих настроек: пустое действие отдаёт то же, что «get», и ничего не пишет
    'gimi_corp_profile_v145', 'gimi_journey_v59', 'gimmi_mail_v157'];
  v_bad text := ''; k integer := 0;
begin
  for f in select p.proname, p.pronargs from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proargnames[1] = 'p_action' and p.proargtypes[0] = 'text'::regtype
              and p.pronargs between 1 and 2 and (p.pronargs = 1 or p.proargtypes[1] = 'jsonb'::regtype)
              and has_function_privilege('authenticated', p.oid, 'execute') and p.proname <> all (v_ok) order by 1 loop
    k := k + 1;
    perform pg_temp.as_user(2);
    begin
      if f.pronargs = 2 then execute format('select to_jsonb(public.%I(null, %L::jsonb))', f.proname, '{}') into v;
      else execute format('select to_jsonb(public.%I(null))', f.proname) into v; end if;
      v_bad := v_bad || ' ' || f.proname;
    exception when others then null; end;
    perform pg_temp.as_service();
  end loop;
  if k < 40 then raise exception 'FAIL общая проверка нашла мало функций: %', k; end if;
  if v_bad <> '' then raise exception 'FAIL функции выполняют пустое действие:%', v_bad; end if;
  -- В коде: «if p_action not in (…) then raise» без «p_action is null» пропускает пустое действие.
  select coalesce(string_agg(p.oid::regprocedure::text, ', '), '') into v_bad from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname !~ '^(pg_|information_schema)' and p.prosrc ~* 'p_action\s+not\s+in\s*\([^)]*\)\s*then' and p.prosrc !~* 'p_action\s+is\s+null'
     -- только владелец: пустое действие попадает в «повторить задание» и без номера задания отвечает отказом
     and p.oid <> 'gimmi_core.gimmi_ops_tasks(text,jsonb)'::regprocedure;
  if v_bad <> '' then raise exception 'FAIL проверка действия без «is null»: %', v_bad; end if;
  raise notice 'ok deal_data_guard: 558 пустое действие (функций в общей проверке: %)', k;
end $$;

-- ───────────── 560. Время ставит сервер ─────────────
do $$ declare v_missing text; begin
  select string_agg(t, ', ') into v_missing from unnest(array['messages', 'offers', 'offer_images', 'hochu_reports', 'seller_subscriptions']) t
   where not exists (select 1 from pg_trigger g where g.tgrelid = ('public.' || t)::regclass and g.tgname = 'a00_server_created_at' and g.tgenabled = 'O');
  if v_missing is not null then raise exception 'FAIL нет серверного времени у таблиц: %', v_missing; end if;
  -- Других таблиц, куда клиент сам пишет created_at, нет (появится новая — её нужно защитить так же).
  select string_agg(c.oid::regclass::text, ', ') into v_missing from pg_class c join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'created_at' and not a.attisdropped
   where c.relkind = 'r' and n.nspname not in ('auth', 'storage', 'pg_catalog', 'information_schema')
     and (has_column_privilege('authenticated', c.oid, a.attnum, 'insert') or has_column_privilege('authenticated', c.oid, a.attnum, 'update')
       or has_column_privilege('anon', c.oid, a.attnum, 'insert') or has_column_privilege('anon', c.oid, a.attnum, 'update'))
     and not exists (select 1 from pg_trigger g where g.tgrelid = c.oid and g.tgname in ('a00_server_created_at', 'aa_request_created_at_v157'));
  if v_missing is not null then raise exception 'FAIL клиент сам задаёт created_at: %', v_missing; end if;
end $$;
-- Шесть вопросов покупателя, на каждый продавец ответил через двое суток.
select pg_temp.as_service();
set session_replication_role = replica;
insert into public.messages (offer_id, sender_id, body, created_at)
  select (select offer from pg_temp.w where n = 6), pg_temp.u(case when x.k % 2 = 1 then 2 else 1 end), 'Сообщение ' || x.k,
         now() - interval '20 days' + ((x.k - 1) / 2) * interval '3 days' + case when x.k % 2 = 0 then interval '2 days' else interval '0' end
    from generate_series(1, 12) x(k);
set session_replication_role = origin;
-- Внутренняя функция базы (security definer) пишет со своим временем, как раньше: перенос, импорт, служебные вставки.
create function pg_temp.internal_message(p_offer uuid, p_sender uuid, p_at timestamptz) returns timestamptz language sql security definer as $$
  insert into public.messages (offer_id, sender_id, body, created_at) values (p_offer, p_sender, 'Перенос из старой переписки', p_at) returning created_at $$;
do $$ declare r record; begin
  select * into r from gimmi_v156_private.response_compute(pg_temp.u(1));
  if r.median_minutes <> 2880 then raise exception 'FAIL исходная скорость ответа: %', r; end if;
end $$;
select pg_temp.as_user(1);
do $$ declare v_offer uuid := (select offer from pg_temp.w where n = 6); v_id uuid; v_at timestamptz; k integer; r record; begin
  if pg_temp.internal_message(v_offer, pg_temp.u(1), now() - interval '25 days') <> now() - interval '25 days' then raise exception 'FAIL внутренняя функция потеряла своё время'; end if;
  -- дата годом раньше и из 2099 года: в базе — текущее время
  insert into public.messages (offer_id, sender_id, body, created_at) values (v_offer, pg_temp.u(1), 'Мы же договорились о возврате', now() - interval '1 year') returning id, created_at into v_id, v_at;
  if v_at <> now() then raise exception 'FAIL сообщение принято с датой из прошлого: %', v_at; end if;
  insert into public.messages (offer_id, sender_id, body, created_at) values (v_offer, pg_temp.u(1), 'Из будущего', '2099-01-01') returning created_at into v_at;
  if v_at <> now() then raise exception 'FAIL сообщение принято с датой из будущего: %', v_at; end if;
  -- шесть «ответов через минуту» задним числом: подпись о скорости не меняется
  for k in 0..5 loop
    insert into public.messages (offer_id, sender_id, body, created_at) values (v_offer, pg_temp.u(1), 'Быстрый ответ ' || k, now() - interval '20 days' + k * interval '3 days' + interval '1 minute');
  end loop;
  perform pg_temp.as_service();
  select * into r from gimmi_v156_private.response_compute(pg_temp.u(1));
  if r.median_minutes <> 2880 then raise exception 'FAIL подставленные даты изменили скорость ответа: %', r; end if;
  -- старые записи с невозможным временем (остались от прежних версий) в расчёт не идут
  perform pg_temp.as_user(1);
  perform pg_temp.internal_message(v_offer, pg_temp.u(1), '2099-01-01');
  perform pg_temp.as_user(2);
  perform pg_temp.internal_message(v_offer, pg_temp.u(2), '2001-01-01');
  perform pg_temp.as_service();
  select * into r from gimmi_v156_private.response_compute(pg_temp.u(1));
  if r.median_minutes <> 2880 then raise exception 'FAIL старые записи с невозможным временем меняют скорость ответа: %', r; end if;
end $$;
-- Предложение, подписка и жалоба с подставленной датой; подписку нельзя «состарить» и правкой.
select pg_temp.as_user(5);
do $$ declare v_at timestamptz; begin
  insert into public.offers (request_id, seller_id, price, description, created_at)
    values ((select wish from pg_temp.w where n = 6), pg_temp.u(5), 950, 'Новый, с гарантией', '2099-01-01') returning created_at into v_at;
  if v_at <> now() then raise exception 'FAIL предложение принято с подставленной датой: %', v_at; end if;
  insert into public.seller_subscriptions (seller_id, category, created_at) values (pg_temp.u(5), 'Электроника', now() - interval '2 years') returning created_at into v_at;
  if v_at <> now() then raise exception 'FAIL подписка принята с подставленной датой: %', v_at; end if;
  update public.seller_subscriptions set created_at = now() - interval '2 years' where seller_id = pg_temp.u(5) returning created_at into v_at;
  if v_at <> now() then raise exception 'FAIL дату подписки изменили правкой: %', v_at; end if;
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason, details, created_at)
    values (pg_temp.u(5), 'request', (select wish from pg_temp.w where n = 6), 'spam', 'Это реклама, а не желание', now() - interval '1 year') returning created_at into v_at;
  if v_at <> now() then raise exception 'FAIL жалоба принята с подставленной датой: %', v_at; end if;
  raise notice 'ok deal_data_guard: 560 время ставит сервер';
end $$;
rollback;
