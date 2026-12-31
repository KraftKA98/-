-- ГИММИ 164.3.70 (аудит, п. 238): страница «Тарифы» — права, уровень и срок, заявка и её отзыв, лимит, свои заказы.
-- Новый аудит: разд. 9 — сверки платежа с отказами (п. 532), разд. 10 — оплата и возврат ограниченного аккаунта (п. 586).
begin;
-- Проверяем исторический платный сценарий только на изолированном стенде.
update gimmi_v156_private.flags set enabled=true,needs_edition=false where key='platform_paid_sale';
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); j jsonb; ok boolean;
begin
  if has_function_privilege('anon', 'public.gimmi_tariffs(text)', 'execute') then raise exception 'FAIL гость может вызвать gimmi_tariffs'; end if;
  if not has_function_privilege('authenticated', 'public.gimmi_tariffs(text)', 'execute') then raise exception 'FAIL вошедший не может вызвать gimmi_tariffs'; end if;

  insert into auth.users (id, email, created_at) values (a, 'tf-a-' || a || '@example.test', now()), (b, 'tf-b-' || b || '@example.test', now());
  insert into public.profiles (id, display_name, city) values (a, 'Продавец', 'Екатеринбург'), (b, 'Посторонний', 'Екатеринбург') on conflict (id) do nothing;
  insert into hochu_guidance_private.tariff_orders (id, user_id, items, snapshot, note) values
    (gen_random_uuid(), b, '{"buyer_month":1}', '{"lines":[{"code":"buyer_month","title":"Чужая подписка","qty":1}]}', '');

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  -- 1. Обычный человек: бесплатно, без срока и заявки; чужого заказа не видно.
  j := public.gimmi_tariffs();
  if (j ->> 'level')::int <> 0 or j ->> 'until' is not null or j ->> 'request' is not null or (j ->> 'history')::boolean or (j ->> 'owner')::boolean then
    raise exception 'FAIL начальное состояние: %', j; end if;
  if (j -> 'quota' ->> 'plan') <> 'free' or (j -> 'quota' ->> 'limit')::int < 1 then raise exception 'FAIL лимит: %', j -> 'quota'; end if;
  if (j ->> 'pro_price')::int <> (public.hochu_social_v27('plans', '{}'::jsonb) ->> 'pro')::int then raise exception 'FAIL цена PRO расходится с прежней функцией'; end if;
  if (j -> 'buyer' ->> 'price_minor')::int <> 19900 then raise exception 'FAIL цена подписки покупателя: %', j -> 'buyer'; end if;
  if jsonb_array_length(j -> 'orders') <> 0 then raise exception 'FAIL видны чужие заказы: %', j -> 'orders'; end if;

  -- 2. Заявка видна, вторая не проходит, отзыв возвращает возможность отправить новую.
  perform public.hochu_social_v27('plan_request', '{"plan":"pro","note":"нужна витрина"}'::jsonb);
  j := public.gimmi_tariffs();
  if j -> 'request' ->> 'plan' <> 'pro' or j -> 'request' ->> 'created_at' is null then raise exception 'FAIL заявка не видна: %', j -> 'request'; end if;
  begin
    perform public.hochu_social_v27('plan_request', '{"plan":"business","note":""}'::jsonb); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL вторая заявка принята'; end if;
  j := public.gimmi_tariffs('cancel');
  if j ->> 'request' is not null then raise exception 'FAIL заявка не отозвана: %', j -> 'request'; end if;
  perform public.hochu_social_v27('plan_request', '{"plan":"business","note":""}'::jsonb);
  if public.gimmi_tariffs() -> 'request' ->> 'plan' <> 'business' then raise exception 'FAIL новая заявка после отзыва'; end if;

  -- 3. Заказ подписки покупателя — свой, со строкой состава.
  perform public.gimi_buyer_v58('order');
  j := public.gimmi_tariffs();
  if jsonb_array_length(j -> 'orders') <> 1 or coalesce(j -> 'orders' -> 0 ->> 'title', '') = '' or j -> 'orders' -> 0 ->> 'status' <> 'requested' then
    raise exception 'FAIL свой заказ: %', j -> 'orders'; end if;
  begin
    perform public.gimmi_tariffs('всё'); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL неизвестное действие принято'; end if;

  -- 4. Чужую заявку отозвать нельзя: отзыв касается только своей.
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.gimmi_tariffs('cancel');
  execute 'reset role';
  if (select status from hochu_social_private.plan_requests where user_id = a order by created_at desc, status desc limit 1) is distinct from 'pending'
     and not exists (select 1 from hochu_social_private.plan_requests where user_id = a and status = 'pending') then raise exception 'FAIL отозвана чужая заявка'; end if;

  -- 5. Уровень и срок: прежняя выдача PRO, затем лицензия Business; просроченная не считается.
  insert into public.hochu_pro_entitlements_v19 (seller_id, valid_until) values (a, now() + interval '7 days');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  j := public.gimmi_tariffs();
  if (j ->> 'level')::int <> 1 or (j ->> 'until')::timestamptz <> now() + interval '7 days' or not (j ->> 'history')::boolean then raise exception 'FAIL прежний PRO: %', j; end if;
  insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (a, 'business', now() + interval '30 days', 'проверка страницы тарифов');
  j := public.gimmi_tariffs();
  if (j ->> 'level')::int <> 2 or (j ->> 'until')::timestamptz <> now() + interval '30 days' then raise exception 'FAIL лицензия: %', j; end if;
  update hochu_social_private.licenses set valid_until = now() - interval '1 day' where user_id = a;
  delete from public.hochu_pro_entitlements_v19 where seller_id = a;
  j := public.gimmi_tariffs();
  if (j ->> 'level')::int <> 0 or j ->> 'until' is not null then raise exception 'FAIL просроченная лицензия: %', j; end if;

  -- 6. Без входа — отказ.
  perform set_config('request.jwt.claims', '{}', true);
  begin
    perform public.gimmi_tariffs(); ok := false;
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL без входа'; end if;

  -- 7. 164.3.86 (п. 220, вариант А): подписка покупателя включается сразу после подтверждённой оплаты; тестовый платёж и
  --    инструменты, которые подключает владелец, остаются «оплачено»; возврат доступ снимает.
  declare
    o_live uuid := gen_random_uuid(); o_test uuid := gen_random_uuid(); o_tool uuid := gen_random_uuid(); r jsonb; pay jsonb;
  begin
    insert into hochu_guidance_private.tariff_orders (id, user_id, items, snapshot, note, status, amount_minor) values
      (o_live, b, '{"buyer_month":1}', '{"lines":[{"code":"buyer_month","title":"Подписка","qty":1,"unit_minor":19900}]}', '', 'approved', 19900),
      (o_test, b, '{"buyer_month":1}', '{"lines":[{"code":"buyer_month","title":"Подписка","qty":1,"unit_minor":19900}]}', '', 'approved', 19900),
      (o_tool, b, '{"store":1,"buyer_month":1}', '{"lines":[{"code":"store","title":"Магазин","qty":1,"unit_minor":100000},{"code":"buyer_month","title":"Подписка","qty":1,"unit_minor":19900}]}', '', 'approved', 119900);
    pay := '{"currency":"RUB","status":"succeeded","paid":true,"test":false,"refunded_minor":0}';
    r := public.hochu_payment_sync_v35(pay || jsonb_build_object('order_id', o_test, 'payment_id', gen_random_uuid(), 'amount_minor', 19900, 'test', true));
    if r ->> 'status' <> 'paid' or gimi_buyer_private.quota(b) ->> 'plan' <> 'free' then raise exception 'FAIL тестовый платёж дал доступ: %', r; end if;
    r := public.hochu_payment_sync_v35(pay || jsonb_build_object('order_id', o_tool, 'payment_id', gen_random_uuid(), 'amount_minor', 119900));
    if r ->> 'status' <> 'paid' then raise exception 'FAIL набор с инструментом подключился без владельца: %', r; end if;
    pay := pay || jsonb_build_object('order_id', o_live, 'payment_id', gen_random_uuid(), 'amount_minor', 19900);
    r := public.hochu_payment_sync_v35(pay || '{"status":"pending","paid":false}');
    if r ->> 'status' <> 'payment_pending' then raise exception 'FAIL ожидание оплаты: %', r; end if;
    r := public.hochu_payment_sync_v35(pay);
    if r ->> 'status' <> 'fulfilled' or gimi_buyer_private.quota(b) ->> 'plan' <> 'paid' then raise exception 'FAIL подписка не включилась: %', r; end if;
    perform public.hochu_payment_sync_v35(pay); -- повторное уведомление ничего не меняет
    if (select string_agg(kind, ',' order by id) from hochu_guidance_private.tariff_events where order_id = o_live) <> 'payment_verified,fulfilled' then raise exception 'FAIL журнал заказа'; end if;
    r := public.hochu_payment_sync_v35(pay || '{"refunded_minor":19900}');
    if r ->> 'status' <> 'refunded' or gimi_buyer_private.quota(b) ->> 'plan' <> 'free' then raise exception 'FAIL возврат не снял доступ: %', r; end if;
  end;

  -- 8. 164.3.88 (п. 241): PRO продавца — покупка на 30 дней. Выключено — отказ; включено — заказ без согласования, право сразу
  --    после оплаты, продление складывается, возврат снимает ровно 30 дней и только один раз; тестовый платёж права не даёт.
  declare
    s uuid := gen_random_uuid(); v_id uuid; v_id2 uuid; j2 jsonb; pay jsonb; v_until timestamptz;
  begin
    insert into auth.users (id, email, created_at) values (s, 'tf-s-' || s || '@example.test', now());
    insert into public.profiles (id, display_name, city) values (s, 'Продавец PRO', 'Екатеринбург') on conflict (id) do nothing;
    perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
    if (public.gimmi_tariffs() ->> 'pro_sale')::boolean then raise exception 'FAIL продажа PRO включена сразу'; end if;
    begin perform public.gimmi_tariffs('pro_order'); ok := false; exception when others then ok := sqlerrm like '%пока нельзя%'; end;
    if not ok or exists (select 1 from hochu_guidance_private.tariff_orders where user_id = s) then raise exception 'FAIL заказ PRO при выключенной продаже'; end if;
    update gimmi_v156_private.flags set enabled = true where key = 'seller_pro_sale';
    v_id := (public.gimmi_tariffs('pro_order') ->> 'id')::uuid;
    if (public.gimmi_tariffs('pro_order') ->> 'id')::uuid <> v_id then raise exception 'FAIL второй заказ вместо открытого'; end if;
    if (select status || ' ' || amount_minor || ' ' || (terms like '%Автопродления нет%') from hochu_guidance_private.tariff_orders where id = v_id) <> 'approved 99000 true' then raise exception 'FAIL заказ PRO: %', (select to_jsonb(x) from hochu_guidance_private.tariff_orders x where id = v_id); end if;
    if (public.gimmi_tariffs() ->> 'level')::int <> 0 then raise exception 'FAIL PRO до оплаты'; end if;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    pay := jsonb_build_object('currency', 'RUB', 'status', 'succeeded', 'paid', true, 'test', false, 'refunded_minor', 0, 'amount_minor', 99000, 'order_id', v_id, 'payment_id', gen_random_uuid());
    j2 := public.hochu_payment_sync_v35(pay); perform public.hochu_payment_sync_v35(pay);
    select valid_until into v_until from public.hochu_pro_entitlements_v19 where seller_id = s;
    if j2 ->> 'status' <> 'fulfilled' or v_until <> now() + interval '30 days' or hochu_social_private.plan(s) <> 1 then raise exception 'FAIL PRO после оплаты: %, %', j2, v_until; end if;
    -- Продление: второй заказ добавляет 30 дней.
    perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
    v_id2 := (public.gimmi_tariffs('pro_order') ->> 'id')::uuid;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    pay := pay || jsonb_build_object('order_id', v_id2, 'payment_id', gen_random_uuid());
    perform public.hochu_payment_sync_v35(pay);
    if v_id2 = v_id or (select valid_until from public.hochu_pro_entitlements_v19 where seller_id = s) <> now() + interval '60 days' then raise exception 'FAIL продление'; end if;
    -- Частичный возврат срок не меняет, полный — минус 30 дней, повтор уведомления — без изменений.
    perform public.hochu_payment_sync_v35(pay || '{"refunded_minor":1000}');
    if (select valid_until from public.hochu_pro_entitlements_v19 where seller_id = s) <> now() + interval '60 days' then raise exception 'FAIL частичный возврат'; end if;
    perform public.hochu_payment_sync_v35(pay || '{"refunded_minor":99000}'); perform public.hochu_payment_sync_v35(pay || '{"refunded_minor":99000}');
    if (select valid_until from public.hochu_pro_entitlements_v19 where seller_id = s) <> now() + interval '30 days' then raise exception 'FAIL полный возврат'; end if;
    if (select string_agg(action, ',' order by id) from public.hochu_pro_audit_v19 where seller_id = s) <> 'paid,paid,refunded' then raise exception 'FAIL журнал PRO'; end if;
    if (select count(*) from public.notifications where recipient_id = s and title in ('⭐ PRO подключён', 'Деньги за PRO возвращены')) <> 3 then raise exception 'FAIL уведомления о PRO'; end if;
    -- Тестовый платёж права не даёт.
    perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
    v_id := (public.gimmi_tariffs('pro_order') ->> 'id')::uuid;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    j2 := public.hochu_payment_sync_v35(pay || jsonb_build_object('order_id', v_id, 'payment_id', gen_random_uuid(), 'test', true));
    if j2 ->> 'status' <> 'paid' or (select valid_until from public.hochu_pro_entitlements_v19 where seller_id = s) <> now() + interval '30 days' then raise exception 'FAIL тестовый платёж дал PRO'; end if;
  end;

  -- 9. Новый аудит, п. 532: сверки платежа. Заказ на 1 199 ₽ нельзя закрыть платежом в 1 ₽, чужим или пробным платежом,
  --    «успешным» без признака «оплачено»; возврат не может быть больше оплаченного. На каждый отказ — точный текст,
  --    сверка, что заказ не изменился, и тот же вызов без нарушения. Уберёшь сверку в payment_sync_v35 — проверка упадёт.
  declare
    u uuid := gen_random_uuid(); o1 uuid := gen_random_uuid(); o2 uuid := gen_random_uuid(); o3 uuid := gen_random_uuid(); o4 uuid := gen_random_uuid();
    p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); good jsonb; bad record; r jsonb; was text; msg text;
  begin
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    if has_function_privilege('anon', 'public.hochu_payment_sync_v35(jsonb)', 'execute') or has_function_privilege('authenticated', 'public.hochu_payment_sync_v35(jsonb)', 'execute')
       or has_function_privilege('authenticated', 'hochu_guidance_private.payment_sync_v35(jsonb)', 'execute') or not has_function_privilege('service_role', 'public.hochu_payment_sync_v35(jsonb)', 'execute') then
      raise exception 'FAIL п. 532: записывать оплату может не только сервер'; end if;
    insert into auth.users (id, email, created_at) values (u, 'tf-u-' || u || '@example.test', now());
    insert into public.profiles (id, display_name, city) values (u, 'Покупатель', 'Екатеринбург') on conflict (id) do nothing;
    insert into hochu_guidance_private.tariff_orders (id, user_id, items, snapshot, note, status, amount_minor) values
      (o1, u, '{"store":1,"buyer_month":1}', '{"lines":[{"code":"store","title":"Магазин","qty":1,"unit_minor":100000},{"code":"buyer_month","title":"Подписка","qty":1,"unit_minor":19900}]}', '', 'approved', 119900),
      (o2, u, '{"buyer_month":1}', '{"lines":[{"code":"buyer_month","title":"Подписка","qty":1,"unit_minor":19900}]}', '', 'approved', 19900),
      (o3, u, '{"buyer_month":1}', '{"lines":[{"code":"buyer_month","title":"Подписка","qty":1,"unit_minor":19900}]}', '', 'rejected', 19900),
      (o4, u, '{"buyer_month":1}', '{"lines":[{"code":"buyer_month","title":"Подписка","qty":1,"unit_minor":19900}]}', '', 'approved', 19900);
    good := jsonb_build_object('order_id', o1, 'payment_id', p1, 'amount_minor', 119900, 'currency', 'RUB', 'status', 'succeeded', 'paid', true, 'test', false, 'refunded_minor', 0);
    was := (select to_jsonb(x)::text from hochu_guidance_private.tariff_orders x where id = o1);
    -- 9.1. Новый заказ: каждое нарушение — отказ с точным текстом, заказ остаётся как был.
    for bad in select * from (values
      ('платёж 1 ₽ за заказ на 1 199 ₽', '{"amount_minor":100}'::jsonb, 'Payment identity or amount mismatch'),
      ('сумма больше заказа', '{"amount_minor":119901}', 'Payment identity or amount mismatch'),
      ('суммы нет', '{"amount_minor":null}', 'Payment identity or amount mismatch'),
      ('другая валюта', '{"currency":"USD"}', 'Payment identity or amount mismatch'),
      ('валюты нет', '{"currency":null}', 'Payment identity or amount mismatch'),
      ('номер платежа не похож на номер ЮKassa', '{"payment_id":"1"}', 'Payment identity or amount mismatch'),
      ('неизвестное состояние платежа', '{"status":"authorized"}', 'Invalid verified status'),
      ('вид платежа (пробный или настоящий) не указан', '{"test":null}', 'Invalid verified status'),
      ('адрес оплаты не ЮKassa', '{"status":"pending","paid":false,"confirmation_url":"https://yoomoney.ru.evil.example/pay"}', 'Unexpected provider URL'),
      ('возврат больше оплаченного', '{"refunded_minor":119901}', 'Invalid refund amount'),
      ('возврат меньше нуля', '{"refunded_minor":-1}', 'Invalid refund amount')) t(name, patch, reason)
    loop
      begin perform public.hochu_payment_sync_v35(good || bad.patch); msg := 'принято'; exception when others then msg := sqlerrm; end;
      if msg <> bad.reason or (select to_jsonb(x)::text from hochu_guidance_private.tariff_orders x where id = o1) <> was then
        raise exception 'FAIL п. 532, %: ждали «%», получили «%»', bad.name, bad.reason, msg; end if;
    end loop;
    begin perform public.hochu_payment_sync_v35(good || jsonb_build_object('order_id', gen_random_uuid())); msg := 'принято'; exception when others then msg := sqlerrm; end;
    if msg <> 'Unknown payment order' then raise exception 'FAIL п. 532, незнакомый заказ: %', msg; end if;
    begin perform public.hochu_payment_sync_v35(good || jsonb_build_object('order_id', o3, 'amount_minor', 19900)); msg := 'принято'; exception when others then msg := sqlerrm; end;
    if msg <> 'Order not payable' or (select status from hochu_guidance_private.tariff_orders where id = o3) <> 'rejected' then raise exception 'FAIL п. 532, отклонённый заказ оплачен: %', msg; end if;
    -- 9.2. «Успешно» без признака «оплачено» и «оплачено» без «успешно» — заказ не оплачен.
    r := public.hochu_payment_sync_v35(good || '{"paid":false}');
    if r ->> 'status' <> 'payment_pending' or (select paid_at from hochu_guidance_private.tariff_orders where id = o1) is not null then raise exception 'FAIL п. 532: «успешно» без «оплачено» засчитано: %', r; end if;
    r := public.hochu_payment_sync_v35(good || '{"status":"pending"}');
    if r ->> 'status' <> 'payment_pending' or (select paid_at from hochu_guidance_private.tariff_orders where id = o1) is not null then raise exception 'FAIL п. 532: «оплачено» без «успешно» засчитано: %', r; end if;
    was := (select to_jsonb(x)::text from hochu_guidance_private.tariff_orders x where id = o1);
    -- 9.3. За заказом закреплён номер платежа p1 и вид «настоящий»: другой номер и пробный платёж не подходят.
    for bad in select * from (values
      ('другой номер платежа', jsonb_build_object('payment_id', p2), 'Payment identity or amount mismatch'),
      ('пробный платёж вместо настоящего', '{"test":true}'::jsonb, 'Payment mode mismatch')) t(name, patch, reason)
    loop
      begin perform public.hochu_payment_sync_v35(good || bad.patch); msg := 'принято'; exception when others then msg := sqlerrm; end;
      if msg <> bad.reason or (select to_jsonb(x)::text from hochu_guidance_private.tariff_orders x where id = o1) <> was then
        raise exception 'FAIL п. 532, %: ждали «%», получили «%»', bad.name, bad.reason, msg; end if;
    end loop;
    -- 9.4. Чужой заказ: платёж, закреплённый за заказом o1, не оплачивает заказ o2 (у каждого заказа свой номер платежа).
    begin perform public.hochu_payment_sync_v35(good || jsonb_build_object('order_id', o2, 'amount_minor', 19900)); msg := 'принято'; exception when unique_violation then msg := 'номер платежа занят'; when others then msg := sqlerrm; end;
    if msg <> 'номер платежа занят' or (select status || coalesce(provider_id, '') from hochu_guidance_private.tariff_orders where id = o2) <> 'approved' then raise exception 'FAIL п. 532: платёж чужого заказа принят: %', msg; end if;
    -- 9.5. Тот же вызов без нарушений записывает оплату: отказывали именно сверки.
    r := public.hochu_payment_sync_v35(good);
    if r ->> 'status' <> 'paid' or (select provider_id || ' ' || (paid_at is not null) || ' ' || refunded_minor from hochu_guidance_private.tariff_orders where id = o1) <> p1 || ' true 0' then raise exception 'FAIL п. 532: верный платёж не записан: %', r; end if;
    -- 9.6. Возврат: больше оплаченного — отказ; частичный и полный — записываются, меньший возврат не уменьшает записанный.
    was := (select to_jsonb(x)::text from hochu_guidance_private.tariff_orders x where id = o1);
    begin perform public.hochu_payment_sync_v35(good || '{"refunded_minor":119901}'); msg := 'принято'; exception when others then msg := sqlerrm; end;
    if msg <> 'Invalid refund amount' or (select to_jsonb(x)::text from hochu_guidance_private.tariff_orders x where id = o1) <> was then raise exception 'FAIL п. 532: возврат больше оплаченного: %', msg; end if;
    r := public.hochu_payment_sync_v35(good || '{"refunded_minor":5000}');
    if r ->> 'status' <> 'partially_refunded' or (select refunded_minor from hochu_guidance_private.tariff_orders where id = o1) <> 5000 then raise exception 'FAIL п. 532: частичный возврат: %', r; end if;
    perform public.hochu_payment_sync_v35(good || '{"refunded_minor":1000}');
    if (select refunded_minor from hochu_guidance_private.tariff_orders where id = o1) <> 5000 then raise exception 'FAIL п. 532: записанный возврат уменьшился'; end if;
    r := public.hochu_payment_sync_v35(good || '{"refunded_minor":119900}');
    if r ->> 'status' <> 'refunded' or (select refunded_minor from hochu_guidance_private.tariff_orders where id = o1) <> 119900 then raise exception 'FAIL п. 532: полный возврат: %', r; end if;
    -- 9.7. Отменённый платёж заказ не оплачивает.
    r := public.hochu_payment_sync_v35(good || jsonb_build_object('order_id', o4, 'payment_id', gen_random_uuid(), 'amount_minor', 19900, 'status', 'canceled', 'paid', false));
    if r ->> 'status' <> 'cancelled' or (select paid_at from hochu_guidance_private.tariff_orders where id = o4) is not null or gimi_buyer_private.quota(u) ->> 'plan' <> 'free' then raise exception 'FAIL п. 532: отменённый платёж: %', r; end if;
  end;

  -- 10. Новый аудит, п. 586: оплата и возврат записываются, даже если аккаунт успели ограничить; доступ при этом не включается.
  declare
    w uuid := gen_random_uuid(); lim uuid := gen_random_uuid(); gone uuid := gen_random_uuid(); leaving uuid := gen_random_uuid();
    o_sub uuid := gen_random_uuid(); o_pro uuid := gen_random_uuid(); o_old uuid := gen_random_uuid(); o_try uuid := gen_random_uuid();
    o_wait uuid := gen_random_uuid(); o_idle uuid := gen_random_uuid(); o_new uuid := gen_random_uuid(); o_mark uuid := gen_random_uuid();
    p_wait uuid := gen_random_uuid(); pay jsonb; r jsonb; msg text; n int;
    sub constant jsonb := '{"lines":[{"code":"buyer_month","title":"Подписка","qty":1,"unit_minor":19900}]}';
    pro constant jsonb := '{"lines":[{"code":"seller_pro","title":"PRO","qty":1,"unit_minor":99000}]}';
  begin
    insert into auth.users (id, email, created_at) select x, 'tf-x-' || x || '@example.test', now() from unnest(array[w, lim, gone, leaving]) x;
    insert into public.profiles (id, display_name, city) select x, 'Участник', 'Екатеринбург' from unnest(array[w, lim, gone, leaving]) x on conflict (id) do nothing;
    insert into public.hochu_owners (user_id) values (w) on conflict do nothing;
    insert into hochu_guidance_private.tariff_orders (id, user_id, items, snapshot, note, status, amount_minor) values
      (o_old, lim, '{"seller_pro":1}', pro, '', 'approved', 99000), (o_sub, lim, '{"buyer_month":1}', sub, '', 'approved', 19900),
      (o_pro, lim, '{"seller_pro":1}', pro, '', 'approved', 99000), (o_try, lim, '{"buyer_month":1}', sub, '', 'approved', 19900),
      (o_mark, leaving, '{"buyer_month":1}', sub, '', 'approved', 19900),
      (o_wait, gone, '{"buyer_month":1}', sub, '', 'approved', 19900), (o_idle, gone, '{"buyer_month":1}', sub, '', 'approved', 19900);
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    pay := '{"currency":"RUB","status":"succeeded","paid":true,"test":false,"refunded_minor":0}';
    -- До ограничения: PRO оплачен и включён как обычно.
    r := public.hochu_payment_sync_v35(pay || jsonb_build_object('order_id', o_old, 'payment_id', gen_random_uuid(), 'amount_minor', 99000));
    if r ->> 'status' <> 'fulfilled' or hochu_social_private.plan(lim) <> 1 then raise exception 'FAIL п. 586 (посев): обычная оплата PRO: %', r; end if;
    -- Модератор ограничил аккаунт, пока человек был на странице банка.
    insert into public.hochu_suspensions (user_id, reason) values (lim, 'проверка п. 586');
    delete from public.notifications where recipient_id = w;
    -- 10.1. Подписка покупателя: оплата записана, доступ не включён, пометка и событие есть, владельцу — одно уведомление.
    pay := pay || jsonb_build_object('order_id', o_sub, 'payment_id', gen_random_uuid(), 'amount_minor', 19900);
    r := public.hochu_payment_sync_v35(pay); perform public.hochu_payment_sync_v35(pay); -- повтор уведомления ЮKassa ничего не добавляет
    if r ->> 'status' <> 'paid' or (select (paid_at is not null) || ' ' || (fulfilled_at is null) || ' ' || (provider_id = pay ->> 'payment_id') || ' ' || (fulfillment_note like 'Нужен разбор:%') from hochu_guidance_private.tariff_orders where id = o_sub) <> 'true true true true' then
      raise exception 'FAIL п. 586: оплата ограниченного аккаунта не записана как «оплачен, нужен разбор»: %, %', r, (select to_jsonb(x) from hochu_guidance_private.tariff_orders x where id = o_sub); end if;
    if gimi_buyer_private.quota(lim) ->> 'plan' <> 'free' then raise exception 'FAIL п. 586: ограниченному включилась подписка покупателя'; end if;
    if (select string_agg(kind, ',' order by id) from hochu_guidance_private.tariff_events where order_id = o_sub) <> 'payment_verified,needs_review' then raise exception 'FAIL п. 586: журнал заказа: %', (select string_agg(kind, ',' order by id) from hochu_guidance_private.tariff_events where order_id = o_sub); end if;
    select count(*) into n from public.notifications where recipient_id = w and title = 'Оплата от ограниченного аккаунта' and body like '%' || o_sub || '%' and body like '%199 ₽%'; -- суммы в уведомлениях одним видом (новый аудит, п. 609)
    if n <> 1 then raise exception 'FAIL п. 586: уведомлений владельцу об оплате ограниченного: % вместо 1', n; end if;
    -- 10.2. PRO продавца: оплата записана, срок PRO не прибавился.
    r := public.hochu_payment_sync_v35(pay || jsonb_build_object('order_id', o_pro, 'payment_id', gen_random_uuid(), 'amount_minor', 99000));
    if r ->> 'status' <> 'paid' or (select valid_until from public.hochu_pro_entitlements_v19 where seller_id = lim) <> now() + interval '30 days' or (select count(*) from public.hochu_pro_audit_v19 where seller_id = lim and action = 'paid') <> 1 then
      raise exception 'FAIL п. 586: ограниченному прибавился PRO: %', r; end if;
    -- 10.3. Пробный платёж ограниченного: записан, владельца не беспокоит.
    r := public.hochu_payment_sync_v35(pay || jsonb_build_object('order_id', o_try, 'payment_id', gen_random_uuid(), 'test', true));
    if r ->> 'status' <> 'paid' or (select count(*) from public.notifications where recipient_id = w and body like '%' || o_try || '%') <> 0 then raise exception 'FAIL п. 586: пробный платёж ограниченного: %', r; end if;
    -- 10.4. Возврат ограниченному записывается: и по заказу «нужен разбор», и по включённому раньше PRO (PRO при этом снимается).
    r := public.hochu_payment_sync_v35(pay || '{"refunded_minor":19900}');
    if r ->> 'status' <> 'refunded' or (select refunded_minor from hochu_guidance_private.tariff_orders where id = o_sub) <> 19900 then raise exception 'FAIL п. 586: возврат ограниченному не записан: %', r; end if;
    r := public.hochu_payment_sync_v35(pay || jsonb_build_object('order_id', o_old, 'payment_id', (select provider_id from hochu_guidance_private.tariff_orders where id = o_old), 'amount_minor', 99000, 'refunded_minor', 99000));
    if r ->> 'status' <> 'refunded' or hochu_social_private.plan(lim) <> 0 then raise exception 'FAIL п. 586: возврат за включённый PRO ограниченному: %', r; end if;
    -- 10.5. Сверки для ограниченного те же: 1 ₽ за 990 ₽ не проходит.
    begin perform public.hochu_payment_sync_v35(pay || jsonb_build_object('order_id', o_pro, 'payment_id', (select provider_id from hochu_guidance_private.tariff_orders where id = o_pro), 'amount_minor', 100, 'refunded_minor', 100)); msg := 'принято'; exception when others then msg := sqlerrm; end;
    if msg <> 'Payment identity or amount mismatch' then raise exception 'FAIL п. 586: сверка суммы у ограниченного: %', msg; end if;
    -- 10.6. Владелец решает включить доступ: подтверждение включает и PRO продавца.
    perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
    if not exists (select 1 from jsonb_array_elements(public.hochu_tariff_v35('owner', '{}') -> 'orders') x where x ->> 'id' = o_pro::text and x ->> 'status' = 'paid' and x ->> 'fulfillment_note' like 'Нужен разбор:%') then raise exception 'FAIL п. 586: владелец не видит заказ с пометкой'; end if;
    perform public.hochu_tariff_v35('fulfill', jsonb_build_object('id', o_pro, 'note', 'Блокировка снята, PRO включён вручную'));
    if (select status from hochu_guidance_private.tariff_orders where id = o_pro) <> 'fulfilled' or (select valid_until from public.hochu_pro_entitlements_v19 where seller_id = lim) <> now() + interval '30 days' or hochu_social_private.plan(lim) <> 1 then
      raise exception 'FAIL п. 586: подтверждение владельца не включило PRO'; end if;
    -- 10.7. Начатое удаление аккаунта — такое же ограничение: оплата записана, доступа нет.
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    insert into hochu_deletion_private.markers (user_id) values (leaving);
    r := public.hochu_payment_sync_v35(pay || jsonb_build_object('order_id', o_mark, 'payment_id', gen_random_uuid()));
    if r ->> 'status' <> 'paid' or gimi_buyer_private.quota(leaving) ->> 'plan' <> 'free' or (select fulfillment_note from hochu_guidance_private.tariff_orders where id = o_mark) not like 'Нужен разбор:%' then raise exception 'FAIL п. 586: оплата при начатом удалении: %', r; end if;
    -- 10.8. Обычному человеку подписка включается как раньше (ограничение не задело остальных).
    insert into hochu_guidance_private.tariff_orders (id, user_id, items, snapshot, note, status, amount_minor) values (o_new, w, '{"buyer_month":1}', sub, '', 'approved', 19900);
    r := public.hochu_payment_sync_v35(pay || jsonb_build_object('order_id', o_new, 'payment_id', gen_random_uuid()));
    if r ->> 'status' <> 'fulfilled' or gimi_buyer_private.quota(w) ->> 'plan' <> 'paid' or (select fulfillment_note from hochu_guidance_private.tariff_orders where id = o_new) like 'Нужен разбор%' then raise exception 'FAIL п. 586: обычная оплата: %', r; end if;
    -- 10.9. Удаление аккаунта с незавершённой оплатой: заказ «ожидает оплаты» с номером платежа остаётся в архиве, без номера — нет.
    perform public.hochu_payment_sync_v35(pay || jsonb_build_object('order_id', o_wait, 'payment_id', p_wait, 'status', 'pending', 'paid', false));
    if (select status || ' ' || provider_id from hochu_guidance_private.tariff_orders where id = o_wait) <> 'payment_pending ' || p_wait then raise exception 'FAIL п. 586 (посев): ожидание оплаты'; end if;
    delete from public.notifications where recipient_id = w;
    delete from auth.users where id = gone;
    if exists (select 1 from hochu_guidance_private.tariff_orders where user_id = gone) then raise exception 'FAIL п. 586 (посев): заказы удалённого остались'; end if;
    if (select count(*) from gimmi_v158_private.legal_archive where kind = 'tariff_order' and record ->> 'id' = o_wait::text and record ->> 'status' = 'payment_pending' and record ->> 'provider_id' = p_wait::text and record ->> 'amount_minor' = '19900' and keep_until > now() + interval '4 years') <> 1 then
      raise exception 'FAIL п. 586: заказ «ожидает оплаты» с номером платежа не попал в архив'; end if;
    if exists (select 1 from gimmi_v158_private.legal_archive where record ->> 'id' = o_idle::text) then raise exception 'FAIL п. 586: в архив попал заказ без платежа'; end if;
    -- 10.10. Деньги пришли уже после удаления: факт дописан в архив один раз, владелец знает; чужая сумма и чужой номер — отказ.
    pay := pay || jsonb_build_object('order_id', o_wait, 'payment_id', p_wait);
    for msg in select x from unnest(array['{"amount_minor":100}', '{"currency":"USD"}', '{"test":true}', '{"refunded_minor":19901}']) x loop
      begin perform public.hochu_payment_sync_v35(pay || msg::jsonb); ok := false; exception when others then ok := sqlerrm in ('Payment identity or amount mismatch', 'Payment mode mismatch', 'Invalid refund amount'); end;
      if not ok then raise exception 'FAIL п. 586: платёж по архивному заказу принят без сверки: %', msg; end if;
    end loop;
    begin perform public.hochu_payment_sync_v35(pay || jsonb_build_object('payment_id', gen_random_uuid())); ok := false; exception when others then ok := sqlerrm = 'Payment identity or amount mismatch'; end;
    if not ok then raise exception 'FAIL п. 586: чужой номер платежа по архивному заказу принят'; end if;
    begin perform public.hochu_payment_sync_v35(pay || jsonb_build_object('order_id', o_idle)); ok := false; exception when others then ok := sqlerrm = 'Unknown payment order'; end;
    if not ok then raise exception 'FAIL п. 586: платёж по заказу, которого нет и в архиве'; end if;
    r := public.hochu_payment_sync_v35(pay); perform public.hochu_payment_sync_v35(pay);
    if r ->> 'status' <> 'archived' or (select count(*) from gimmi_v158_private.legal_archive where record ->> 'id' = o_wait::text and record ->> 'event' = 'payment_after_deletion' and record ->> 'status' = 'paid') <> 1 then raise exception 'FAIL п. 586: оплата после удаления не дописана в архив: %', r; end if;
    if (select count(*) from public.notifications where recipient_id = w and title = 'Оплата по заказу удалённого аккаунта' and body like '%' || p_wait || '%') <> 1 then raise exception 'FAIL п. 586: владелец не узнал об оплате после удаления'; end if;
    perform public.hochu_payment_sync_v35(pay || '{"refunded_minor":19900}'); perform public.hochu_payment_sync_v35(pay || '{"refunded_minor":19900}');
    if (select string_agg(record ->> 'status', ',' order by id) from gimmi_v158_private.legal_archive where record ->> 'id' = o_wait::text) <> 'payment_pending,paid,refunded' then raise exception 'FAIL п. 586: история заказа в архиве: %', (select string_agg(record ->> 'status', ',' order by id) from gimmi_v158_private.legal_archive where record ->> 'id' = o_wait::text); end if;
    if (select count(*) from public.notifications where recipient_id = w and title = 'Возврат по заказу удалённого аккаунта') <> 1 then raise exception 'FAIL п. 586: уведомление о возврате после удаления'; end if;
  end;
end $$;
rollback;
\echo 'ok: страница «Тарифы» — права, уровень, заявка, лимит и заказы; сверки платежа (п. 532); оплата ограниченного аккаунта (п. 586)'
