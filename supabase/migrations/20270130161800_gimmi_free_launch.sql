-- Бесплатный запуск ГИММИ по решению владельца: не создаём новых платных заказов и рекламных кампаний.
-- Не меняем цены товаров, лимиты бесплатных публикаций, лицензии, заказы, журнал, сверку оплат и возвраты.
-- Включение только по отдельному решению и согласованной редакции документов. Отсутствие флага = выключено.
set local lock_timeout = '2s';
create or replace function pg_temp.paid_patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $patch$
declare v_def text:=pg_get_functiondef(p_fn); v_n integer;
begin
  v_n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
  if v_n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,v_n;end if;
  execute replace(v_def,p_from,p_to);
end $patch$;

do $free_launch$
begin
  insert into gimmi_v156_private.flags(key,enabled,needs_edition,description)
  values ('platform_paid_sale',false,true,'Платные услуги ГИММИ: новые тарифы, заказы и продвижение. Включать только по решению владельца после проверки документов.');
  create function gimmi_core.platform_paid_sale()
  returns boolean language sql stable security definer set search_path='' as $gate$
    select exists(select 1 from gimmi_v156_private.flags where key='platform_paid_sale' and enabled and not needs_edition)
  $gate$;
  revoke all on function gimmi_core.platform_paid_sale() from public,anon,authenticated,service_role;
  perform pg_temp.paid_patch('hochu_social_private.api(text,jsonb)'::regprocedure,$before$ if auth.uid() is null then raise exception 'Войди в аккаунт' using errcode='42501';end if;$before$,$after$ if auth.uid() is null then raise exception 'Войди в аккаунт' using errcode='42501';end if;
 -- Новые платные услуги и реклама площадки закрыты на бесплатном запуске.
 if not gimmi_core.platform_paid_sale() then
  if p_action in ('plan_request','campaign_create') then raise exception 'Платные услуги ГИММИ пока недоступны' using errcode='55000';end if;
  if p_action in ('ad_get','ad_click') then return '[]'::jsonb;end if;
 end if;$after$);
  perform pg_temp.paid_patch('hochu_guidance_private.tariff_api(text,jsonb)'::regprocedure,$before$end if;own:=public.hochu_is_owner_v11();$before$,$after$end if;own:=public.hochu_is_owner_v11();
 -- История, отмена, возврат, сверка и управление прежними заказами остаются доступны.
 if not gimmi_core.platform_paid_sale() and (p_action in ('submit','prepare') or (p_action in ('save','quote') and not own)) then raise exception 'Платные услуги ГИММИ пока недоступны' using errcode='55000';end if;$after$);
  perform pg_temp.paid_patch('gimi_buyer_private.api(text)'::regprocedure,$before$'plan_enabled',(select enabled from hochu_guidance_private.tariff_catalog where code='buyer_month')$before$,$after$'plan_enabled',(gimmi_core.platform_paid_sale() and coalesce((select enabled from hochu_guidance_private.tariff_catalog where code='buyer_month'),false))$after$);
  perform pg_temp.paid_patch('gimi_buyer_private.api(text)'::regprocedure,$before$ if p_action='order' then$before$,$after$ if p_action='order' then
 if not gimmi_core.platform_paid_sale() then raise exception 'Платные услуги ГИММИ пока недоступны' using errcode='55000';end if;$after$);
  perform pg_temp.paid_patch('gimmi_core.gimmi_pro_order(uuid)'::regprocedure,$before$  if not coalesce((select f.enabled from gimmi_v156_private.flags f where f.key = 'seller_pro_sale'), false) then$before$,$after$  if not gimmi_core.platform_paid_sale() then raise exception 'Платные услуги ГИММИ пока недоступны' using errcode='55000'; end if;
  if not coalesce((select f.enabled from gimmi_v156_private.flags f where f.key = 'seller_pro_sale'), false) then$after$);
  perform pg_temp.paid_patch('public.gimmi_tariffs(text)'::regprocedure,$before$'pro_sale', coalesce((select f.enabled from gimmi_v156_private.flags f where f.key = 'seller_pro_sale'), false)$before$,$after$'pro_sale', (gimmi_core.platform_paid_sale() and coalesce((select f.enabled from gimmi_v156_private.flags f where f.key = 'seller_pro_sale'), false))$after$);
  perform pg_temp.paid_patch('public.gimmi_tariffs(text)'::regprocedure,$before$jsonb_build_object('enabled', c.enabled, 'price_minor', c.unit_minor)$before$,$after$jsonb_build_object('enabled', (gimmi_core.platform_paid_sale() and c.enabled), 'price_minor', c.unit_minor)$after$);
  perform pg_temp.paid_patch('gimi_buyer_private.count_publication()'::regprocedure,$before$raise exception 'Лимит публикаций исчерпан. Открой «Подписка покупателя» в профиле. Желания, совместные покупки и помощь считаются вместе.' using errcode='P0001';$before$,$after$raise exception using errcode='P0001', message=case when gimmi_core.platform_paid_sale() then 'Лимит публикаций исчерпан. Открой «Подписка покупателя» в профиле. Желания, совместные покупки и помощь считаются вместе.' else 'Лимит публикаций исчерпан. Желания, совместные покупки и помощь считаются вместе.' end;$after$);
  perform pg_temp.paid_patch('public.gimmi_flags_v156()'::regprocedure,$before$where f.enabled$before$,$after$where f.enabled and (f.key<>'platform_paid_sale' or not f.needs_edition)$after$);
end $free_launch$;
