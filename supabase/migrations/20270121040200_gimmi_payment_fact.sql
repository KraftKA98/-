-- ГИММИ, новый аудит, п. 586: оплата и возврат записываются, даже если человека успели заблокировать.
-- Приём оплаты выключен (функция hochu-payments-v35 не развёрнута); правка готовит базу к включению.
-- Раньше, если за минуты между «Оплатить» и подтверждением от ЮKassa аккаунт ограничивали (блокировка или начатое удаление),
-- база отвергала подтверждение целиком: заказ оставался «ожидает оплаты», хотя деньги списаны. Так же терялся возврат.
-- Теперь:
--   1) факт оплаты и возврата записывается всегда, если совпали номер заказа, номер платежа, сумма, валюта и вид платежа;
--   2) ограниченному аккаунту доступ не включается: заказ остаётся «оплачен» с пометкой «Нужен разбор», событие needs_review;
--   3) владелец получает уведомление и видит такой заказ в «Тарифы: цены и заказы»; подтверждение владельца включает и PRO продавца;
--   4) при удалении аккаунта в архив (5 лет) попадает и заказ «ожидает оплаты» с номером платежа; оплата или возврат,
--      пришедшие после удаления, дописываются в архив, владельцу уходит уведомление.
-- Сверки суммы, валюты, номера платежа, вида платежа и размера возврата не менялись (их сторожит tariffs_v164_test.sql, п. 532).
-- Откат: supabase/rollback/20270121040200_gimmi_payment_fact_rollback.sql (прежние тела трёх функций).

CREATE OR REPLACE FUNCTION hochu_guidance_private.payment_sync_v35(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare o hochu_guidance_private.tariff_orders%rowtype;st text;refund bigint;pid text:=p_data->>'payment_id';v_limited boolean;v_old gimmi_v158_private.legal_archive%rowtype;v_fact jsonb;begin
 select * into o from hochu_guidance_private.tariff_orders where id=(p_data->>'order_id')::uuid for update;
 -- Новый аудит, п. 586: аккаунт удалён, а оплата или возврат по его заказу пришли позже. Заказ лежит в архиве (archive_order) —
 -- туда же дописывается факт, владельцу уходит уведомление. Сверка та же: номер платежа, сумма, валюта, вид платежа.
 if not found then
  perform pg_advisory_xact_lock(hashtextextended('gimmi-payment-archive-'||coalesce(p_data->>'order_id',''),0));
  select * into v_old from gimmi_v158_private.legal_archive a where a.kind='tariff_order' and a.record->>'id'=p_data->>'order_id' and a.record->>'event' is null order by a.id desc limit 1;
  if not found or v_old.record->>'amount_minor' is null then raise exception 'Unknown payment order';end if;
  if pid!~'^[a-f0-9-]{36}$' or (p_data->>'amount_minor')::bigint is distinct from (v_old.record->>'amount_minor')::bigint or p_data->>'currency' is distinct from 'RUB' or v_old.record->>'provider_id' is distinct from pid then raise exception 'Payment identity or amount mismatch';end if;
  if jsonb_typeof(p_data->'test') is distinct from 'boolean' or (v_old.record->>'provider_test' is not null and (v_old.record->>'provider_test')::boolean is distinct from (p_data->>'test')::boolean) then raise exception 'Payment mode mismatch';end if;
  st:=p_data->>'status';refund:=coalesce((p_data->>'refunded_minor')::bigint,0);if refund<0 or refund>(v_old.record->>'amount_minor')::bigint then raise exception 'Invalid refund amount';end if;
  if st='succeeded' and (coalesce((p_data->>'paid')::boolean,false) or refund>0) then
   v_fact:=v_old.record||jsonb_build_object('event','payment_after_deletion','status',case when refund=0 then 'paid' when refund=(v_old.record->>'amount_minor')::bigint then 'refunded' else 'partially_refunded' end,'refunded_minor',refund,'provider_test',(p_data->>'test')::boolean);
   if not exists(select 1 from gimmi_v158_private.legal_archive a where a.kind='tariff_order' and a.record->>'id'=p_data->>'order_id' and a.record->>'event'='payment_after_deletion' and a.record->>'status'=v_fact->>'status' and a.record->>'refunded_minor'=v_fact->>'refunded_minor') then
    insert into gimmi_v158_private.legal_archive(kind,subject,record,keep_until) values('tariff_order',v_old.subject,v_fact||jsonb_build_object('recorded_at',now()),now()+interval '5 years');
    if not (p_data->>'test')::boolean then perform gimmi_alerts.tell(case when refund>0 then 'Возврат по заказу удалённого аккаунта' else 'Оплата по заказу удалённого аккаунта' end,'Заказ № '||(p_data->>'order_id')||', платёж '||pid||', '||trim(to_char((v_old.record->>'amount_minor')::bigint/100.0,'FM999999999990.00'))||' ₽'||case when refund>0 then ', возвращено '||trim(to_char(refund/100.0,'FM999999999990.00'))||' ₽' else '' end||'. Аккаунт удалён до подтверждения, запись сохранена в архиве. '||case when refund>0 then 'Действий не нужно.' else 'Доступ не включён — верни деньги в кабинете ЮKassa.' end);end if;
   end if;
  end if;
  return jsonb_build_object('id',p_data->>'order_id','status','archived','confirmation_url',null,'test',(p_data->>'test')::boolean);
 end if;
 if o.amount_minor is null then raise exception 'Unknown payment order';end if;
 if pid!~'^[a-f0-9-]{36}$' or (p_data->>'amount_minor')::bigint is distinct from o.amount_minor or p_data->>'currency' is distinct from 'RUB' or (o.provider_id is not null and o.provider_id<>pid) then raise exception 'Payment identity or amount mismatch';end if;
 if o.provider_test is not null and o.provider_test is distinct from (p_data->>'test')::boolean then raise exception 'Payment mode mismatch';end if;
 -- Новый аудит, п. 586: ограничение аккаунта (блокировка модератором, начатое удаление) больше не отменяет запись.
 -- Деньги списаны или возвращены — это записывается всегда; ограниченному только не включается доступ (ниже).
 v_limited:=not exists(select 1 from auth.users where id=o.user_id) or exists(select 1 from public.hochu_suspensions where user_id=o.user_id) or hochu_workspace_private.blocked(o.user_id,o.user_id);
 if o.status not in('approved','payment_pending','paid','fulfilled','refunded','partially_refunded') then raise exception 'Order not payable';end if;
 st:=p_data->>'status';if st not in('pending','waiting_for_capture','succeeded','canceled') or jsonb_typeof(p_data->'test') is distinct from 'boolean' then raise exception 'Invalid verified status';end if;
 if p_data->>'confirmation_url' is not null and p_data->>'confirmation_url'!~'^https://([a-z0-9-]+\.)?(yoomoney\.ru|yookassa\.ru)/' then raise exception 'Unexpected provider URL';end if;
 refund:=coalesce((p_data->>'refunded_minor')::bigint,0);if refund<0 or refund>o.amount_minor then raise exception 'Invalid refund amount';end if;
 if refund>=o.amount_minor and st='succeeded' and o.fulfilled_at is not null and o.status<>'refunded' and o.provider_test is not distinct from false
    and exists(select 1 from jsonb_array_elements(o.snapshot->'lines') l where l->>'code'='seller_pro') then perform gimmi_core.gimmi_pro_paid(o.user_id,false);end if;
 if refund>0 and st='succeeded' then update hochu_guidance_private.tariff_orders set status=case when greatest(refunded_minor,refund)=amount_minor then 'refunded' else 'partially_refunded' end,refunded_minor=greatest(refunded_minor,refund),provider_id=pid,provider_test=(p_data->>'test')::boolean,updated_at=now() where id=o.id;
 elsif o.status not in('paid','fulfilled','refunded','partially_refunded') then
  if st='succeeded' and coalesce((p_data->>'paid')::boolean,false) then update hochu_guidance_private.tariff_orders set status='paid',paid_at=coalesce(paid_at,now()),provider_id=pid,provider_test=(p_data->>'test')::boolean,updated_at=now() where id=o.id;insert into hochu_guidance_private.tariff_events(order_id,kind) values(o.id,'payment_verified');
   -- п. 220, вариант А: подписка покупателя начинает действовать сразу после подтверждённой оплаты, поэтому в чеке верно «полный расчёт».
   -- Тестовый платёж доступа не даёт. Прочие инструменты подключает владелец (в чеке — «предоплата 100 %»).
   if v_limited then
    -- Оплата записана, доступ не включён: заказ остаётся «оплачен» с пометкой, владелец решает — вернуть деньги или включить доступ.
    update hochu_guidance_private.tariff_orders set fulfillment_note='Нужен разбор: оплата получена, но аккаунт ограничен — доступ не включён. Владелец площадки вернёт деньги или включит доступ.',updated_at=now() where id=o.id;
    insert into hochu_guidance_private.tariff_events(order_id,kind,note) values(o.id,'needs_review','Аккаунт ограничен в момент оплаты: доступ не включён');
    if not (p_data->>'test')::boolean then perform gimmi_alerts.tell('Оплата от ограниченного аккаунта','Заказ № '||o.id||' оплачен ('||trim(to_char(o.amount_minor/100.0,'FM999999999990.00'))||' ₽), но аккаунт ограничен: доступ не включён. Открой «Тарифы: цены и заказы» — верни деньги в кабинете ЮKassa или включи доступ.');end if;
   elsif not (p_data->>'test')::boolean and jsonb_typeof(o.snapshot->'lines')='array' and jsonb_array_length(o.snapshot->'lines')>0
      and not exists(select 1 from jsonb_array_elements(o.snapshot->'lines') l where coalesce(l->>'code','') not in ('buyer_month','seller_pro')) then
    update hochu_guidance_private.tariff_orders set status='fulfilled',fulfilled_at=now(),fulfillment_note='Подписка включена автоматически сразу после оплаты.',updated_at=now() where id=o.id;
    insert into hochu_guidance_private.tariff_events(order_id,kind,note) values(o.id,'fulfilled','Включено автоматически после оплаты');
    if exists(select 1 from jsonb_array_elements(o.snapshot->'lines') l where l->>'code'='seller_pro') then perform gimmi_core.gimmi_pro_paid(o.user_id,true);end if;
   end if;
  elsif st='canceled' then update hochu_guidance_private.tariff_orders set status='cancelled',provider_id=pid,provider_test=(p_data->>'test')::boolean,updated_at=now() where id=o.id;
  else update hochu_guidance_private.tariff_orders set status='payment_pending',provider_id=pid,provider_test=(p_data->>'test')::boolean,confirmation_url=coalesce(p_data->>'confirmation_url',confirmation_url),updated_at=now() where id=o.id;end if;
 end if;
 return (select jsonb_build_object('id',id,'status',status,'confirmation_url',confirmation_url,'test',provider_test) from hochu_guidance_private.tariff_orders where id=o.id);
end$function$;

revoke all on function hochu_guidance_private.payment_sync_v35(jsonb) from public, anon, authenticated;
grant execute on function hochu_guidance_private.payment_sync_v35(jsonb) to service_role;

CREATE OR REPLACE FUNCTION hochu_guidance_private.tariff_api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare a uuid:=auth.uid();own boolean;d hochu_guidance_private.tariff_drafts%rowtype;o hochu_guidance_private.tariff_orders%rowtype;v_id uuid;v_quote jsonb;v_items jsonb:=coalesce(p_data->'items','{}');v_note text:=btrim(coalesce(p_data->>'note',''));v_revision int;v_offset int:=greatest(0,least(coalesce((p_data->>'offset')::int,0),1000000));e record;v_terms text;begin
 if a is null or not public.hochu_account_active_v10() then raise exception 'Войди в доступный аккаунт' using errcode='42501';end if;own:=public.hochu_is_owner_v11();
 if p_action='load' then return jsonb_build_object('catalog',(select jsonb_agg(to_jsonb(c) order by sort) from hochu_guidance_private.tariff_catalog c),'draft',(select to_jsonb(x)-'user_id' from hochu_guidance_private.tariff_drafts x where user_id=a),'orders',coalesce((select jsonb_agg(x) from(select id,status,snapshot,amount_minor,currency,note,terms,provider_test,paid_at,fulfilled_at,fulfillment_note,expires_at,created_at,refunded_minor from hochu_guidance_private.tariff_orders where user_id=a order by created_at desc,id limit 20)x),'[]'),'owner',own);end if;
 if p_action in('save','submit','quote') then
  if char_length(v_note)>500 then raise exception 'Комментарий — до 500 символов';end if;v_quote:=hochu_guidance_private.tariff_quote(v_items);if p_action='quote' then return v_quote;end if;
  perform pg_advisory_xact_lock(hashtextextended('hochu-tariff-'||a,0));
  if p_action='save' then insert into hochu_guidance_private.tariff_drafts(user_id) values(a) on conflict do nothing;select * into d from hochu_guidance_private.tariff_drafts where user_id=a for update;v_revision:=(p_data->>'revision')::int;if v_revision is distinct from d.revision then raise exception 'Набор изменён на другом устройстве. Открой конструктор снова.' using errcode='40001';end if;update hochu_guidance_private.tariff_drafts set items=v_items,note=v_note,revision=revision+1,updated_at=now() where user_id=a returning * into d;return jsonb_build_object('revision',d.revision,'quote',v_quote);end if;
  if jsonb_array_length(v_quote->'lines')=0 then raise exception 'Выбери хотя бы один инструмент';end if;v_id:=(p_data->>'id')::uuid;if v_id is null then raise exception 'Не указан номер заказа';end if;select * into o from hochu_guidance_private.tariff_orders where id=v_id;if found then if o.user_id<>a then raise exception 'Заказ недоступен' using errcode='42501';end if;if o.items<>v_items or o.note<>v_note then raise exception 'Этот номер уже использован для другого набора' using errcode='40001';end if;return jsonb_build_object('id',o.id,'status',o.status);end if;
  if exists(select 1 from hochu_guidance_private.tariff_orders where user_id=a and status in('requested','approved','payment_pending')) then raise exception 'У тебя уже есть заказ на согласовании или оплате. Открой его в истории.';end if;
  if (select count(*) from hochu_guidance_private.tariff_orders where user_id=a and created_at>now()-interval '1 day')>=5 then raise exception 'До пяти заявок в сутки';end if;
  insert into hochu_guidance_private.tariff_orders(id,user_id,items,snapshot,note) values(v_id,a,v_items,v_quote,v_note);insert into hochu_guidance_private.tariff_events(order_id,kind) values(v_id,'requested');return jsonb_build_object('id',v_id,'status','requested');
 end if;
 if p_action='owner' then if not own then raise exception 'Доступ владельцу площадки' using errcode='42501';end if;return jsonb_build_object('catalog',(select jsonb_agg(to_jsonb(c) order by sort) from hochu_guidance_private.tariff_catalog c),'orders',coalesce((select jsonb_agg(x) from(select ord.*,p.display_name from hochu_guidance_private.tariff_orders ord left join public.profiles p on p.id=ord.user_id order by ord.created_at desc,ord.id offset v_offset limit 30)x),'[]'));end if;
 if p_action='prices' then
  if not own then raise exception 'Доступ владельцу площадки' using errcode='42501';end if;if jsonb_typeof(p_data->'prices') is distinct from 'array' or jsonb_array_length(p_data->'prices')<>11 or (select count(distinct x->>'code') from jsonb_array_elements(p_data->'prices')x)<>11 then raise exception 'Укажи все 11 цен';end if;
  for e in select value from jsonb_array_elements(p_data->'prices') loop if not exists(select 1 from hochu_guidance_private.tariff_catalog where code=e.value->>'code' and code<>'seller_pro') or (e.value->>'unit_minor')!~'^[0-9]{3,12}$' then raise exception 'Проверь точные цены';end if;update hochu_guidance_private.tariff_catalog set unit_minor=(e.value->>'unit_minor')::bigint,enabled=coalesce((e.value->>'enabled')::boolean,false) where code=e.value->>'code';end loop;return '{}'::jsonb;
 end if;
 v_id:=(p_data->>'id')::uuid;select * into o from hochu_guidance_private.tariff_orders where id=v_id for update;if not found or (o.user_id<>a and not own) then raise exception 'Заказ недоступен' using errcode='42501';end if;
 if p_action='get' then return jsonb_build_object('order',to_jsonb(o)-'confirmation_url','events',coalesce((select jsonb_agg(to_jsonb(ev) order by ev.created_at,ev.id) from hochu_guidance_private.tariff_events ev where ev.order_id=o.id),'[]'));end if;
 if p_action='prepare' then if o.user_id<>a or o.status not in('approved','payment_pending') or (o.status='approved' and o.provider_id is null and o.expires_at<now()) then raise exception 'Заказ пока нельзя оплатить';end if;if o.provider_id is null and o.attempt_started_at<now()-interval '23 hours' then raise exception 'Нужно проверить предыдущую попытку оплаты через поддержку';end if;update hochu_guidance_private.tariff_orders set attempt_started_at=coalesce(attempt_started_at,now()) where id=o.id returning * into o;return to_jsonb(o);end if;
 if p_action='cancel' then if o.user_id<>a or o.status<>'requested' then raise exception 'Можно отменить только заявку до согласования';end if;update hochu_guidance_private.tariff_orders set status='cancelled',updated_at=now() where id=o.id;insert into hochu_guidance_private.tariff_events(order_id,kind) values(o.id,'cancelled');return '{}'::jsonb;end if;
 if p_action='review' then
  if not own or o.status<>'requested' then raise exception 'Доступна новая заявка владельцу площадки';end if;v_terms:=btrim(coalesce(p_data->>'terms',''));if char_length(v_terms) not between 10 and 1000 then raise exception 'Укажи условия подключения или причину отказа — 10–1000 символов';end if;
  if coalesce((p_data->>'approve')::boolean,false) then v_quote:=hochu_guidance_private.tariff_quote(o.items);if not (v_quote->>'ready')::boolean then raise exception 'Сначала задай и включи точные цены выбранных инструментов';end if;update hochu_guidance_private.tariff_orders set status='approved',snapshot=v_quote,amount_minor=(v_quote->>'amount_minor')::bigint,terms=v_terms,reviewer_id=a,reviewed_at=now(),expires_at=now()+interval '7 days',updated_at=now() where id=o.id;else update hochu_guidance_private.tariff_orders set status='rejected',terms=v_terms,reviewer_id=a,reviewed_at=now(),updated_at=now() where id=o.id;end if;insert into hochu_guidance_private.tariff_events(order_id,kind,note) values(o.id,'reviewed',v_terms);return '{}'::jsonb;
 end if;
 if p_action='fulfill' then if not own or o.status<>'paid' or o.provider_test is distinct from false or char_length(v_note) not between 10 and 500 then raise exception 'Подключение подтверждает владелец после оплаты. Укажи результат.';end if;update hochu_guidance_private.tariff_orders set status='fulfilled',fulfilled_at=now(),fulfillment_note=v_note,updated_at=now() where id=o.id;insert into hochu_guidance_private.tariff_events(order_id,kind,note) values(o.id,'fulfilled',v_note);
  -- Новый аудит, п. 586: PRO продавца из заказа, который не включился сам (аккаунт был ограничен в момент оплаты), включает это подтверждение владельца.
  if exists(select 1 from jsonb_array_elements(o.snapshot->'lines') l where l->>'code'='seller_pro') then perform gimmi_core.gimmi_pro_paid(o.user_id,true);end if;
  return '{}'::jsonb;end if;
 raise exception 'Неизвестное действие';
end$function$;

revoke all on function hochu_guidance_private.tariff_api(text, jsonb) from public, anon;

CREATE OR REPLACE FUNCTION gimmi_v158_private.archive_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Новый аудит, п. 586: заказ «ожидает оплаты» с номером платежа тоже сохраняется — деньги по нему могли уже списать.
  if old.paid_at is not null or old.status in ('paid', 'fulfilled', 'refunded', 'partially_refunded')
     or (old.status = 'payment_pending' and old.provider_id is not null) then
    insert into gimmi_v158_private.legal_archive (kind, subject, record, keep_until)
    values ('tariff_order', gimmi_v158_private.subject(old.user_id),
      jsonb_build_object('id', old.id, 'status', old.status, 'amount_minor', old.amount_minor, 'currency', old.currency,
        'refunded_minor', old.refunded_minor, 'items', old.items, 'terms', old.terms, 'provider_id', old.provider_id,
        'provider_test', old.provider_test, 'pay_method', old.pay_method_v144, 'created_at', old.created_at,
        'paid_at', old.paid_at, 'fulfilled_at', old.fulfilled_at),
      now() + interval '5 years');
  end if;
  return old;
end $function$;

revoke all on function gimmi_v158_private.archive_order() from public, anon, authenticated;
