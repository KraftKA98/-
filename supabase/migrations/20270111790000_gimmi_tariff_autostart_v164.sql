-- ГИММИ 164.3.86 (аудит, п. 220, вариант А): подписка покупателя включается сама, как только провайдер подтвердил оплату.
-- Приём оплаты этой миграцией не включается: им управляет секрет HOCHU_BILLING_ENABLED функции hochu-payments-v35.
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
