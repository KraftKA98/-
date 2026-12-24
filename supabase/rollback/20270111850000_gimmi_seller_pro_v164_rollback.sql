-- Откат 20270111850000_gimmi_seller_pro_v164.sql (ГИММИ 164.3.88): PRO продавца снова только по заявке.
-- Уже выданные сроки PRO и заказы не трогаются; незавершённые заказы на PRO отменяются.
CREATE OR REPLACE FUNCTION public.gimmi_tariffs(p_action text DEFAULT 'page'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_level integer;
  v_until timestamptz;
begin
  if v_user is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Войди в доступный аккаунт' using errcode = '42501';
  end if;
  if p_action = 'cancel' then
    update hochu_social_private.plan_requests set status = 'cancelled' where user_id = v_user and status = 'pending';
  elsif p_action is distinct from 'page' then
    raise exception 'Неизвестное действие';
  end if;

  v_level := hochu_social_private.plan(v_user);
  if v_level > 0 then
    -- Уровень даёт лицензия, а если её нет — прежняя выдача PRO: срок берём оттуда же, откуда уровень.
    select l.valid_until into v_until from hochu_social_private.licenses l
     where l.user_id = v_user and l.plan <> 'free' and l.valid_until > now();
    if v_until is null then
      select e.valid_until into v_until from public.hochu_pro_entitlements_v19 e where e.seller_id = v_user and e.valid_until > now();
    end if;
  end if;

  return jsonb_build_object(
    'level', v_level,
    'until', v_until,
    'pro_price', 990,
    'owner', public.hochu_is_owner_v11(),
    'history', exists (select 1 from hochu_social_private.license_events ev where ev.user_id = v_user)
            or exists (select 1 from public.hochu_pro_entitlements_v19 e where e.seller_id = v_user),
    'request', (select jsonb_build_object('plan', r.plan, 'created_at', r.created_at) from hochu_social_private.plan_requests r
                 where r.user_id = v_user and r.status = 'pending' order by r.created_at desc limit 1),
    'quota', gimi_buyer_private.quota(v_user),
    'buyer', (select jsonb_build_object('enabled', c.enabled, 'price_minor', c.unit_minor) from hochu_guidance_private.tariff_catalog c where c.code = 'buyer_month'),
    'orders', coalesce((select jsonb_agg(x order by x.created_at desc) from (
        select o.id, o.status, o.amount_minor, o.created_at, coalesce(o.provider_test, false) as test,
               (select string_agg(line ->> 'title', ' · ') from jsonb_array_elements(o.snapshot -> 'lines') line) as title
          from hochu_guidance_private.tariff_orders o where o.user_id = v_user order by o.created_at desc limit 20) x), '[]'::jsonb)
  );
end;
$function$;
CREATE OR REPLACE FUNCTION hochu_guidance_private.payment_sync_v35(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare o hochu_guidance_private.tariff_orders%rowtype;st text;refund bigint;pid text:=p_data->>'payment_id';begin
 select * into o from hochu_guidance_private.tariff_orders where id=(p_data->>'order_id')::uuid for update;if not found or o.amount_minor is null then raise exception 'Unknown payment order';end if;
 if pid!~'^[a-f0-9-]{36}$' or (p_data->>'amount_minor')::bigint is distinct from o.amount_minor or p_data->>'currency' is distinct from 'RUB' or (o.provider_id is not null and o.provider_id<>pid) then raise exception 'Payment identity or amount mismatch';end if;
 if o.provider_test is not null and o.provider_test is distinct from (p_data->>'test')::boolean then raise exception 'Payment mode mismatch';end if;
 if not exists(select 1 from auth.users where id=o.user_id) or exists(select 1 from public.hochu_suspensions where user_id=o.user_id) or hochu_workspace_private.blocked(o.user_id,o.user_id) then raise exception 'Account unavailable';end if;
 if o.status not in('approved','payment_pending','paid','fulfilled','refunded','partially_refunded') then raise exception 'Order not payable';end if;
 st:=p_data->>'status';if st not in('pending','waiting_for_capture','succeeded','canceled') or jsonb_typeof(p_data->'test') is distinct from 'boolean' then raise exception 'Invalid verified status';end if;
 if p_data->>'confirmation_url' is not null and p_data->>'confirmation_url'!~'^https://([a-z0-9-]+\.)?(yoomoney\.ru|yookassa\.ru)/' then raise exception 'Unexpected provider URL';end if;
 refund:=coalesce((p_data->>'refunded_minor')::bigint,0);if refund<0 or refund>o.amount_minor then raise exception 'Invalid refund amount';end if;
 if refund>0 and st='succeeded' then update hochu_guidance_private.tariff_orders set status=case when greatest(refunded_minor,refund)=amount_minor then 'refunded' else 'partially_refunded' end,refunded_minor=greatest(refunded_minor,refund),provider_id=pid,provider_test=(p_data->>'test')::boolean,updated_at=now() where id=o.id;
 elsif o.status not in('paid','fulfilled','refunded','partially_refunded') then
  if st='succeeded' and coalesce((p_data->>'paid')::boolean,false) then update hochu_guidance_private.tariff_orders set status='paid',paid_at=coalesce(paid_at,now()),provider_id=pid,provider_test=(p_data->>'test')::boolean,updated_at=now() where id=o.id;insert into hochu_guidance_private.tariff_events(order_id,kind) values(o.id,'payment_verified');
   -- п. 220, вариант А: подписка покупателя начинает действовать сразу после подтверждённой оплаты, поэтому в чеке верно «полный расчёт».
   -- Тестовый платёж доступа не даёт. Прочие инструменты подключает владелец (в чеке — «предоплата 100 %»).
   if not (p_data->>'test')::boolean and jsonb_typeof(o.snapshot->'lines')='array' and jsonb_array_length(o.snapshot->'lines')>0
      and not exists(select 1 from jsonb_array_elements(o.snapshot->'lines') l where l->>'code' is distinct from 'buyer_month') then
    update hochu_guidance_private.tariff_orders set status='fulfilled',fulfilled_at=now(),fulfillment_note='Подписка включена автоматически сразу после оплаты.',updated_at=now() where id=o.id;
    insert into hochu_guidance_private.tariff_events(order_id,kind,note) values(o.id,'fulfilled','Включено автоматически после оплаты');
   end if;
  elsif st='canceled' then update hochu_guidance_private.tariff_orders set status='cancelled',provider_id=pid,provider_test=(p_data->>'test')::boolean,updated_at=now() where id=o.id;
  else update hochu_guidance_private.tariff_orders set status='payment_pending',provider_id=pid,provider_test=(p_data->>'test')::boolean,confirmation_url=coalesce(p_data->>'confirmation_url',confirmation_url),updated_at=now() where id=o.id;end if;
 end if;
 return (select jsonb_build_object('id',id,'status',status,'confirmation_url',confirmation_url,'test',provider_test) from hochu_guidance_private.tariff_orders where id=o.id);
end$function$;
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
  for e in select value from jsonb_array_elements(p_data->'prices') loop if not exists(select 1 from hochu_guidance_private.tariff_catalog where code=e.value->>'code') or (e.value->>'unit_minor')!~'^[0-9]{3,12}$' then raise exception 'Проверь точные цены';end if;update hochu_guidance_private.tariff_catalog set unit_minor=(e.value->>'unit_minor')::bigint,enabled=coalesce((e.value->>'enabled')::boolean,false) where code=e.value->>'code';end loop;return '{}'::jsonb;
 end if;
 v_id:=(p_data->>'id')::uuid;select * into o from hochu_guidance_private.tariff_orders where id=v_id for update;if not found or (o.user_id<>a and not own) then raise exception 'Заказ недоступен' using errcode='42501';end if;
 if p_action='get' then return jsonb_build_object('order',to_jsonb(o)-'confirmation_url','events',coalesce((select jsonb_agg(to_jsonb(ev) order by ev.created_at,ev.id) from hochu_guidance_private.tariff_events ev where ev.order_id=o.id),'[]'));end if;
 if p_action='prepare' then if o.user_id<>a or o.status not in('approved','payment_pending') or (o.status='approved' and o.provider_id is null and o.expires_at<now()) then raise exception 'Заказ пока нельзя оплатить';end if;if o.provider_id is null and o.attempt_started_at<now()-interval '23 hours' then raise exception 'Нужно проверить предыдущую попытку оплаты через поддержку';end if;update hochu_guidance_private.tariff_orders set attempt_started_at=coalesce(attempt_started_at,now()) where id=o.id returning * into o;return to_jsonb(o);end if;
 if p_action='cancel' then if o.user_id<>a or o.status<>'requested' then raise exception 'Можно отменить только заявку до согласования';end if;update hochu_guidance_private.tariff_orders set status='cancelled',updated_at=now() where id=o.id;insert into hochu_guidance_private.tariff_events(order_id,kind) values(o.id,'cancelled');return '{}'::jsonb;end if;
 if p_action='review' then
  if not own or o.status<>'requested' then raise exception 'Доступна новая заявка владельцу площадки';end if;v_terms:=btrim(coalesce(p_data->>'terms',''));if char_length(v_terms) not between 10 and 1000 then raise exception 'Укажи условия подключения или причину отказа — 10–1000 символов';end if;
  if coalesce((p_data->>'approve')::boolean,false) then v_quote:=hochu_guidance_private.tariff_quote(o.items);if not (v_quote->>'ready')::boolean then raise exception 'Сначала задай и включи точные цены выбранных инструментов';end if;update hochu_guidance_private.tariff_orders set status='approved',snapshot=v_quote,amount_minor=(v_quote->>'amount_minor')::bigint,terms=v_terms,reviewer_id=a,reviewed_at=now(),expires_at=now()+interval '7 days',updated_at=now() where id=o.id;else update hochu_guidance_private.tariff_orders set status='rejected',terms=v_terms,reviewer_id=a,reviewed_at=now(),updated_at=now() where id=o.id;end if;insert into hochu_guidance_private.tariff_events(order_id,kind,note) values(o.id,'reviewed',v_terms);return '{}'::jsonb;
 end if;
 if p_action='fulfill' then if not own or o.status<>'paid' or o.provider_test is distinct from false or char_length(v_note) not between 10 and 500 then raise exception 'Подключение подтверждает владелец после оплаты. Укажи результат.';end if;update hochu_guidance_private.tariff_orders set status='fulfilled',fulfilled_at=now(),fulfillment_note=v_note,updated_at=now() where id=o.id;insert into hochu_guidance_private.tariff_events(order_id,kind,note) values(o.id,'fulfilled',v_note);return '{}'::jsonb;end if;
 raise exception 'Неизвестное действие';
end$function$;
CREATE OR REPLACE FUNCTION public.hochu_pro_expiry_batch_v193(p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  v_limit integer :=
    LEAST(
      GREATEST(
        COALESCE(p_limit, 100),
        1
      ),
      200
    );

  v_row record;

  v_notification_id uuid;

  v_claimed integer;

  v_sent integer := 0;

BEGIN

  -- Доступ только для service_role

  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required'
      USING ERRCODE = '42501';
  END IF;

  -- Защита от параллельных запусков

  IF NOT pg_catalog.pg_try_advisory_xact_lock(
    193,
    193
  ) THEN

    RETURN pg_catalog.jsonb_build_object(
      'busy', true,
      'sent', 0
    );

  END IF;

  -- Поиск истекающих и недавно завершённых PRO

  FOR v_row IN

    SELECT
      e.seller_id,
      e.valid_until,

      CASE
        WHEN e.valid_until > now()
          THEN 'expiring_3d'
        ELSE 'expired'
      END AS reminder_type

    FROM public.hochu_pro_entitlements_v19 e

    WHERE
      (
        e.valid_until > now()
        AND e.valid_until <= now() + interval '3 days'
      )
      OR
      (
        e.valid_until <= now()
        AND e.valid_until > now() - interval '7 days'
      )

    ORDER BY
      e.valid_until,
      e.seller_id

    LIMIT v_limit

  LOOP

    -- Не создаём повторное напоминание

    INSERT INTO public.hochu_pro_reminders_v193 (
      seller_id,
      reminder_type,
      valid_until
    )

    VALUES (
      v_row.seller_id,
      v_row.reminder_type,
      v_row.valid_until
    )

    ON CONFLICT DO NOTHING;

    GET DIAGNOSTICS v_claimed = ROW_COUNT;

    IF v_claimed = 0 THEN
      CONTINUE;
    END IF;

    -- Создаём внутреннее уведомление

    INSERT INTO public.notifications (
      recipient_id,
      title,
      body
    )

    VALUES (

      v_row.seller_id,

      CASE
        WHEN v_row.reminder_type = 'expired'
          THEN '⭐ Срок PRO завершился'
        ELSE '⏳ PRO скоро закончится'
      END,

      CASE
        WHEN v_row.reminder_type = 'expired'
        THEN
          'Тестовый доступ PRO закончился. '
          || 'Бесплатные функции ХОЧУ остаются доступны.'

        ELSE
          'До завершения PRO осталось менее 3 дней. '
          || 'Дата окончания: '
          || pg_catalog.to_char(
               v_row.valid_until AT TIME ZONE 'UTC',
               'DD.MM.YYYY HH24:MI'
             )
          || ' UTC. '
          || 'Автоматическая оплата не подключена.'
      END
    )

    RETURNING id INTO v_notification_id;

    -- Связываем уведомление с записью журнала

    UPDATE public.hochu_pro_reminders_v193

    SET notification_id = v_notification_id

    WHERE seller_id = v_row.seller_id
      AND reminder_type = v_row.reminder_type
      AND valid_until = v_row.valid_until;

    v_sent := v_sent + 1;

  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'busy', false,
    'sent', v_sent
  );

END;

$function$;
update hochu_guidance_private.tariff_orders set status = 'cancelled', updated_at = now() where items ? 'seller_pro' and status in ('requested', 'approved');
drop function if exists gimmi_core.gimmi_pro_order(uuid);
drop function if exists gimmi_core.gimmi_pro_paid(uuid, boolean);
delete from hochu_guidance_private.tariff_catalog where code = 'seller_pro';
delete from gimmi_v156_private.flags where key = 'seller_pro_sale';
