-- ГИММИ 164.3.70 (аудит, п. 238): данные страницы «Тарифы» одним запросом — уровень доступа и срок, ожидающая заявка
-- на PRO или бизнес, лимит публикаций и заказы человека. Раньше страница собиралась бы из четырёх разных функций,
-- а ожидающую заявку человек не видел вовсе (узнавал о ней из ошибки при второй отправке).
-- Действие cancel отзывает свою ожидающую заявку. Денег функция не касается.
-- Откат: supabase/rollback/20270111630000_gimmi_tariffs_v164_rollback.sql
create or replace function public.gimmi_tariffs(p_action text default 'page')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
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

comment on function public.gimmi_tariffs(text) is 'ГИММИ 164.3.70: страница «Тарифы» — уровень, срок, заявка, лимит публикаций и заказы человека; cancel — отозвать свою заявку';
revoke all on function public.gimmi_tariffs(text) from public, anon;
grant execute on function public.gimmi_tariffs(text) to authenticated;
