-- ГИММИ 159.1 (AUDIT-076): побочные действия записи идут через очередь диспетчера (outbox), а не в транзакции пользователя.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/outbox_v159_test.sql
\set QUIET on
begin;
do $$ declare a uuid; b uuid; c uuid; s uuid; r uuid; r2 uuid; o1 uuid; o2 uuid; n int; t text; j jsonb; begin
  /* 1. Структура: один побочный AFTER-триггер на таблице, прежние сняты. */
  select count(*) into n from pg_trigger where tgrelid = 'public.offers'::regclass and not tgisinternal and tgfoid = 'gimmi_outbox.capture'::regproc;
  if n <> 1 then raise exception 'FAIL offers: триггеров outbox %, ожидался 1', n; end if;
  select count(*) into n from pg_trigger t join pg_class c on c.oid = t.tgrelid
   where c.relnamespace = 'public'::regnamespace and c.relname in ('requests', 'offers', 'deals') and t.tgname in
     ('hochu_notify_matching_sellers_v9', 'social_instant_monitor', 'zzz_stars_wish_v151', 'hochu_offer_notify', 'zz_mail_offer_v157',
      'gimmi_biz_offer_v151', 'zz_trade_price_v55', 'zz_lost_offers_v157', 'zz_mail_deal_v157', 'gimmi_biz_deal_v151');
  if n <> 0 then raise exception 'FAIL осталось прежних побочных триггеров: %', n; end if;
  select count(*) into n from pg_trigger where tgrelid = 'public.offers'::regclass and not tgisinternal and tgtype & 2 = 0 and tgname <> 'zz_live'; -- zz_live — не рассылка: событие «у тебя новое» в той же записи (DB-001)
  if n > 6 then raise exception 'FAIL offers: AFTER-триггеров %, ожидалось не больше 6', n; end if;
  /* Проверка чата на мошенничество осталась синхронной. */
  if not exists (select 1 from pg_trigger where tgrelid = 'public.messages'::regclass and tgname = 'zz_gimmi_safety_v151') then
    raise exception 'FAIL проверка сообщений чата снята с триггера'; end if;
  raise notice 'ok  структура: offers — один триггер outbox, прежние побочные сняты, проверка чата на месте';

  insert into auth.users (email) values ('a-v159@test.local') returning id into a;
  insert into auth.users (email) values ('b-v159@test.local') returning id into b;
  insert into auth.users (email) values ('c-v159@test.local') returning id into c;
  insert into auth.users (email) values ('s-v159@test.local') returning id into s;
  insert into public.profiles (id, display_name) values (a, 'A'), (b, 'B'), (c, 'C'), (s, 'S') on conflict (id) do nothing;
  insert into public.seller_subscriptions (seller_id, category, city) values (s, 'Электроника', '');

  /* 2. Публикация желания: рассылка подписчикам — не в транзакции автора, а заданием. */
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.requests (buyer_id, title, description, category, city, budget)
  values (a, 'Проверка 159', 'Описание желания для проверки', 'Электроника', 'Екатеринбург', 1000) returning id into r;
  select count(*) into n from public.notifications where recipient_id = s and request_id = r and title = 'Подходящая заявка';
  if n <> 0 then raise exception 'FAIL «Подходящая заявка» отправлена в транзакции автора'; end if;
  select count(*) into n from gimmi_ops_v151.jobs where kind = 'outbox:requests' and payload->>'id' = r::text and status = 'pending';
  if n <> 1 then raise exception 'FAIL задание outbox:requests: %', n; end if;
  perform set_config('request.jwt.claims', '', true);
  perform gimmi_outbox.drain();
  select count(*) into n from public.notifications where recipient_id = s and request_id = r and title = 'Подходящая заявка';
  if n <> 1 then raise exception 'FAIL после обработки очереди подписчик получил % уведомлений, ожидалось 1', n; end if;
  select status into t from gimmi_ops_v151.jobs where kind = 'outbox:requests' and payload->>'id' = r::text;
  if t <> 'done' then raise exception 'FAIL задание не завершено: %', t; end if;
  raise notice 'ok  желание: «Подходящая заявка» — заданием диспетчера, ровно одна';

  /* 3. Предложение: уведомление и письмо покупателю — после обработки очереди. */
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  insert into public.offers (request_id, seller_id, price, description) values (r, b, 900, 'Предложение B') returning id into o1;
  select count(*) into n from public.notifications where recipient_id = a and offer_id = o1 and title = 'Новое предложение по твоему желанию';
  if n <> 0 then raise exception 'FAIL уведомление покупателю — в транзакции продавца'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  insert into public.offers (request_id, seller_id, price, description) values (r, c, 950, 'Предложение C') returning id into o2;
  perform set_config('request.jwt.claims', '', true);
  perform gimmi_outbox.drain();
  select count(*) into n from public.notifications where recipient_id = a and offer_id in (o1, o2) and title = 'Новое предложение по твоему желанию';
  if n <> 2 then raise exception 'FAIL покупатель получил % уведомлений о предложениях, ожидалось 2', n; end if;
  select count(*) into n from gimmi_mail157_private.outbox where recipient = a and request_id = r and kind = 'offers';
  if n <> 1 then raise exception 'FAIL писем о предложениях %, ожидалось 1 (не чаще раза в 3 часа)', n; end if;
  raise notice 'ok  предложения: уведомления и одно письмо покупателю — после очереди';

  /* 4. Изменение цены (бывает только в торгах) ставит задание только с шагом порога цены. */
  select pg_get_triggerdef(oid) into t from pg_trigger where tgrelid = 'public.offers'::regclass and tgname = 'zz_outbox_v159';
  if t not like '%AFTER INSERT OR UPDATE OF price ON public.offers%' then raise exception 'FAIL триггер offers: %', t; end if;
  if gimmi_outbox.steps('offers', 'UPDATE') <> array['offers.price'] then raise exception 'FAIL шаги изменения цены'; end if;
  raise notice 'ok  цена: задание только при изменении цены, шаг — порог цены';

  /* 5. Выбор продавца: невыбранный продавец узнаёт после очереди, ровно один раз. */
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.stand_select_offer(o1, 900, 'Предложение B');
  select count(*) into n from public.notifications where recipient_id = c and title = 'Покупатель выбрал другое предложение';
  if n <> 0 then raise exception 'FAIL уведомление проигравшему — в транзакции покупателя'; end if;
  perform set_config('request.jwt.claims', '', true);
  perform gimmi_outbox.drain();
  select count(*) into n from public.notifications where recipient_id = c and offer_id = o2 and title = 'Покупатель выбрал другое предложение';
  if n <> 1 then raise exception 'FAIL проигравший продавец получил % уведомлений', n; end if;
  select count(*) into n from public.notifications where recipient_id = b and title = 'Покупатель выбрал другое предложение';
  if n <> 0 then raise exception 'FAIL выбранный продавец получил отказ'; end if;
  select count(*) into n from gimmi_mail157_private.outbox where recipient = b and request_id = r and kind = 'chosen';
  if n <> 1 then raise exception 'FAIL письмо выбранному продавцу: %', n; end if;
  raise notice 'ok  сделка: отказ проигравшему и письмо выбранному — после очереди';

  /* 6. Сбой шага не мешает остальным и повторяется отдельно, удачные шаги не дублируются. */
  select count(*) into n from public.notifications where recipient_id = a and offer_id = o2;
  t := gimmi_outbox.run(jsonb_build_object('t', 'offers', 'op', 'INSERT', 'id', o2, 'steps', jsonb_build_array('offers.biz', 'нет_такого')));
  if t not like 'шагов: 1; ошибки: нет_такого%' then raise exception 'FAIL итог обработчика: %', t; end if;
  select payload into j from gimmi_ops_v151.jobs where kind = 'outbox:offers' and payload->>'id' = o2::text and payload ? 'steps' and status = 'pending';
  if j is null or j->'steps' <> '["нет_такого"]'::jsonb or (j->>'try')::int <> 1 then raise exception 'FAIL повтор неудавшегося шага: %', j; end if;
  if not exists (select 1 from gimmi_ops_v151.jobs where kind = 'outbox:offers' and payload = j and run_at > now()) then
    raise exception 'FAIL повтор без задержки'; end if;
  t := gimmi_outbox.run(j || '{"try": 4}'::jsonb);
  if exists (select 1 from gimmi_ops_v151.jobs where kind = 'outbox:offers' and (payload->>'try')::int = 5) then
    raise exception 'FAIL после пятой попытки шаг снова поставлен в очередь'; end if;
  raise notice 'ok  сбой шага изолирован, повтор только неудавшегося, не больше 5 попыток';

  /* 7. Строка удалена до обработки — рассылки нет. */
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.requests (buyer_id, title, description, category, city, budget)
  values (a, 'Удалю сразу 159', 'Описание желания для проверки', 'Электроника', 'Екатеринбург', 1000) returning id into r2;
  perform set_config('request.jwt.claims', '', true);
  delete from public.requests where id = r2;
  perform gimmi_outbox.drain();
  if exists (select 1 from public.notifications where request_id = r2) then raise exception 'FAIL рассылка по удалённому желанию'; end if;
  if not exists (select 1 from gimmi_ops_v151.log where kind = 'job' and name = 'outbox:requests' and result = 'строки уже нет') then
    raise exception 'FAIL в журнале нет отметки об удалённой строке'; end if;
  raise notice 'ok  удалённое до обработки не рассылается';
end $$;

/* 8. Права: клиенту схема и функции outbox недоступны. */
do $$ declare e text; begin
  set local role authenticated;
  begin perform gimmi_outbox.drain(); e := 'выполнено'; exception when others then e := sqlstate; end;
  reset role;
  if e <> '42501' then raise exception 'FAIL authenticated вызвал drain: %', e; end if;
  set local role anon;
  begin perform gimmi_outbox.run('{}'::jsonb); e := 'выполнено'; exception when others then e := sqlstate; end;
  reset role;
  if e <> '42501' then raise exception 'FAIL anon вызвал run: %', e; end if;
  if has_function_privilege('authenticated', 'gimmi_outbox.capture()', 'execute') then raise exception 'FAIL capture исполним для authenticated'; end if;
  raise notice 'ok  права: anon и authenticated не вызывают функции outbox';
end $$;
rollback;
