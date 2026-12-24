-- ГИММИ 164.3.70 (аудит, п. 238): страница «Тарифы» — права, уровень и срок, заявка и её отзыв, лимит, свои заказы.
begin;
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
end $$;
rollback;
\echo 'ok: страница «Тарифы» — права, уровень, заявка, лимит и заказы'
