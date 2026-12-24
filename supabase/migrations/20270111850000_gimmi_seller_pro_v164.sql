-- ГИММИ 164.3.88 (аудит, п. 241, вариант Б): PRO продавца — самостоятельная покупка на 30 дней без автопродления.
-- Право включается само после подтверждённой оплаты и снимается при полном возврате. Продажа выключена флагом seller_pro_sale,
-- приём оплаты — секретом HOCHU_BILLING_ENABLED функции hochu-payments-v35; миграция ни того, ни другого не включает.
insert into gimmi_v156_private.flags (key, enabled, description)
values ('seller_pro_sale', false, 'п. 241: продавец сам покупает PRO на 30 дней (990 ₽). Включать вместе с приёмом оплаты и новой редакцией «Платных услуг»')
on conflict (key) do nothing;
insert into hochu_guidance_private.tariff_catalog (code, title, kind, price_min, price_max, unit_minor, enabled, sort)
values ('seller_pro', 'PRO для продавца · 30 дней', 'month', 990, 990, 99000, true, 101)
on conflict (code) do nothing;

-- Право на срок заказа: + 30 дней после оплаты, − 30 дней при полном возврате (не раньше текущего момента).
create or replace function gimmi_core.gimmi_pro_paid(p_user uuid, p_on boolean)
returns timestamptz language plpgsql security definer set search_path = '' as $function$
declare v_until timestamptz;
begin
  if p_on then
    insert into public.hochu_pro_entitlements_v19 (seller_id, valid_until, updated_at, granted_by, grant_reason)
    values (p_user, now() + interval '30 days', now(), null, 'paid')
    on conflict (seller_id) do update set valid_until = greatest(public.hochu_pro_entitlements_v19.valid_until, now()) + interval '30 days',
      updated_at = now(), granted_by = null, grant_reason = 'paid'
    returning valid_until into v_until;
    insert into public.notifications (recipient_id, title, body)
    values (p_user, '⭐ PRO подключён', 'Действует до ' || pg_catalog.to_char(v_until at time zone 'Europe/Moscow', 'DD.MM.YYYY') || '. Автопродления нет. Инструменты — в разделе «Тарифы».');
  else
    update public.hochu_pro_entitlements_v19 set valid_until = greatest(now(), valid_until - interval '30 days'), updated_at = now()
     where seller_id = p_user and valid_until > now() returning valid_until into v_until;
    if v_until is null then return null; end if;
    insert into public.notifications (recipient_id, title, body)
    values (p_user, 'Деньги за PRO возвращены', case when v_until > now() then 'Прежний срок сохранён: PRO действует до ' || pg_catalog.to_char(v_until at time zone 'Europe/Moscow', 'DD.MM.YYYY') || '.' else 'Доступ к PRO закончился. Бесплатные функции остаются.' end);
  end if;
  insert into public.hochu_pro_audit_v19 (seller_id, actor_id, action, days, valid_until)
  values (p_user, p_user, case when p_on then 'paid' else 'refunded' end, 30, v_until);
  return v_until;
end $function$;
revoke all on function gimmi_core.gimmi_pro_paid(uuid, boolean) from public, anon, authenticated;

-- Свой заказ на PRO: цена и условия постоянные, поэтому согласование владельца не нужно.
create or replace function gimmi_core.gimmi_pro_order(p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_id uuid; v_quote jsonb;
begin
  if not coalesce((select f.enabled from gimmi_v156_private.flags f where f.key = 'seller_pro_sale'), false) then
    raise exception 'Подключить PRO самостоятельно пока нельзя. Оставь заявку';
  end if;
  if hochu_social_private.plan(p_user) > 1 then raise exception 'У тебя тариф «Для бизнеса»: всё, что есть в PRO, в него уже входит'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hochu-tariff-' || p_user, 0));
  select o.id into v_id from hochu_guidance_private.tariff_orders o
   where o.user_id = p_user and o.items = '{"seller_pro":1}'::jsonb and o.status in ('approved', 'payment_pending') order by o.created_at desc limit 1;
  if v_id is not null then
    -- Цена постоянная: просроченное ожидание оплаты просто продлевается.
    update hochu_guidance_private.tariff_orders set expires_at = now() + interval '7 days', updated_at = now()
     where id = v_id and status = 'approved' and provider_id is null and expires_at < now() + interval '1 day';
    return jsonb_build_object('id', v_id);
  end if;
  v_id := gen_random_uuid();
  perform hochu_guidance_private.tariff_api('submit', jsonb_build_object('id', v_id, 'items', '{"seller_pro":1}'::jsonb, 'note', 'PRO для продавца: 990 ₽, 30 дней с оплаты, без автопродления.'));
  v_quote := hochu_guidance_private.tariff_quote('{"seller_pro":1}'::jsonb);
  update hochu_guidance_private.tariff_orders set status = 'approved', snapshot = v_quote, amount_minor = (v_quote->>'amount_minor')::bigint,
    terms = 'PRO для продавца на 30 дней с момента оплаты. Подключится само сразу после оплаты. Автопродления нет.',
    reviewed_at = now(), expires_at = now() + interval '7 days', updated_at = now() where id = v_id;
  insert into hochu_guidance_private.tariff_events (order_id, kind, note) values (v_id, 'reviewed', 'Цена и условия постоянные, согласование не нужно');
  return jsonb_build_object('id', v_id);
end $function$;
revoke all on function gimmi_core.gimmi_pro_order(uuid) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('public.gimmi_tariffs(text)', '  if p_action = ''cancel'' then', '  if p_action = ''pro_order'' then
    return gimmi_core.gimmi_pro_order(v_user);
  elsif p_action = ''cancel'' then');
select pg_temp.patch('public.gimmi_tariffs(text)', '''pro_price'', 990,', '''pro_price'', 990,
    ''pro_sale'', coalesce((select f.enabled from gimmi_v156_private.flags f where f.key = ''seller_pro_sale''), false),');
-- Возврат: право снимается один раз — при переходе заказа в «возвращён».
select pg_temp.patch('hochu_guidance_private.payment_sync_v35(jsonb)', ' if refund>0 and st=''succeeded'' then update', ' if refund>=o.amount_minor and st=''succeeded'' and o.fulfilled_at is not null and o.status<>''refunded'' and o.provider_test is not distinct from false
    and exists(select 1 from jsonb_array_elements(o.snapshot->''lines'') l where l->>''code''=''seller_pro'') then perform gimmi_core.gimmi_pro_paid(o.user_id,false);end if;
 if refund>0 and st=''succeeded'' then update');
select pg_temp.patch('hochu_guidance_private.payment_sync_v35(jsonb)', 'l->>''code'' is distinct from ''buyer_month'')', 'coalesce(l->>''code'','''') not in (''buyer_month'',''seller_pro''))');
select pg_temp.patch('hochu_guidance_private.payment_sync_v35(jsonb)', '''Включено автоматически после оплаты'');', '''Включено автоматически после оплаты'');
    if exists(select 1 from jsonb_array_elements(o.snapshot->''lines'') l where l->>''code''=''seller_pro'') then perform gimmi_core.gimmi_pro_paid(o.user_id,true);end if;');
-- Цена PRO постоянная: в общей форме цен владельца её нет, поменять можно только новой миграцией вместе с документами.
select pg_temp.patch('hochu_guidance_private.tariff_api(text,jsonb)', 'if not exists(select 1 from hochu_guidance_private.tariff_catalog where code=e.value->>''code'')', 'if not exists(select 1 from hochu_guidance_private.tariff_catalog where code=e.value->>''code'' and code<>''seller_pro'')');
-- Напоминание об окончании: прежнее название площадки и слово «тестовый» для купленного PRO.
select pg_temp.patch('public.hochu_pro_expiry_batch_v193(integer)', '''Тестовый доступ PRO закончился. ''', '''Доступ к PRO закончился. ''');
select pg_temp.patch('public.hochu_pro_expiry_batch_v193(integer)', '''Бесплатные функции ХОЧУ остаются доступны.''', '''Бесплатные функции ГИММИ остаются доступны.''');
select pg_temp.patch('public.hochu_pro_expiry_batch_v193(integer)', '''Автоматическая оплата не подключена.''', '''Автопродления нет.''');
