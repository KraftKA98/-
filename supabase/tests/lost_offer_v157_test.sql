-- ГИММИ 157 (CL2-FIX-03): после выбора продавца каждый невыбранный продавец получает ровно одно уведомление, выбранный — своё.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/lost_offer_v157_test.sql
\set QUIET on
begin;
do $$ declare a uuid; b uuid; c uuid; d uuid; r uuid; o1 uuid; o2 uuid; o3 uuid; n int; begin
  insert into auth.users (email) values ('a-v157@test.local') returning id into a;
  insert into auth.users (email) values ('b-v157@test.local') returning id into b;
  insert into auth.users (email) values ('c-v157@test.local') returning id into c;
  insert into auth.users (email) values ('d-v157@test.local') returning id into d;
  insert into public.profiles (id, display_name) values (a, 'A'), (b, 'B'), (c, 'C'), (d, 'D') on conflict (id) do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.requests (buyer_id, title, description, category, city, budget) values (a, 'Проверка 157', 'Описание желания для проверки', 'Электроника', 'Екатеринбург', 1000) returning id into r;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  insert into public.offers (request_id, seller_id, price, description) values (r, b, 900, 'Предложение B') returning id into o1;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  insert into public.offers (request_id, seller_id, price, description) values (r, c, 950, 'Предложение C') returning id into o2;
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  insert into public.offers (request_id, seller_id, price, description) values (r, d, 980, 'Предложение D') returning id into o3;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.gimi_select_offer_v58(o1, 900, 'Предложение B');
  if not exists (select 1 from public.deals where offer_id = o1) then raise exception 'FAIL сделка не создана'; end if;
  /* ГИММИ 159.1 (AUDIT-076): уведомления о выборе — заданием диспетчера (outbox), обрабатываем очередь сразу. */
  perform gimmi_outbox.drain();
  select count(*) into n from public.notifications where recipient_id in (c, d) and title = 'Покупатель выбрал другое предложение';
  if n <> 2 then raise exception 'FAIL невыбранным продавцам: % уведомлений, ожидалось 2', n; end if;
  select count(*) into n from public.notifications where recipient_id = c and title = 'Покупатель выбрал другое предложение' and offer_id = o2 and request_id = r;
  if n <> 1 then raise exception 'FAIL у продавца C уведомление не одно или без ссылок: %', n; end if;
  select count(*) into n from public.notifications where recipient_id = b and title = 'Покупатель выбрал другое предложение';
  if n <> 0 then raise exception 'FAIL выбранный продавец получил уведомление об отказе'; end if;
  select count(*) into n from public.notifications where recipient_id = b and offer_id = o1;
  if n < 1 then raise exception 'FAIL выбранный продавец не получил своё уведомление'; end if;
  select count(*) into n from public.notifications where recipient_id = a and title = 'Покупатель выбрал другое предложение';
  if n <> 0 then raise exception 'FAIL покупатель получил уведомление для продавцов'; end if;
  /* Продавец видит своё уведомление через RLS, посторонний — нет. */
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.notifications where title = 'Покупатель выбрал другое предложение';
  reset role;
  if n <> 1 then raise exception 'FAIL продавец C видит % уведомлений об отказе, ожидалось 1', n; end if;
  raise notice 'ok  невыбранные продавцы получили по одному уведомлению, выбранный и покупатель — нет, RLS';
end $$;
rollback;
