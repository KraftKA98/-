-- Бесплатный запуск: по умолчанию ничего не продаём даже прямым RPC. Заказы, лицензии и бесплатные лимиты остаются.
begin;
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); old_id uuid:=gen_random_uuid(); alien_id uuid:=gen_random_uuid();
  new_id uuid:=gen_random_uuid(); j jsonb; x text; msg text; before_orders integer; before_plans integer; before_campaigns integer; before_views integer;
begin
  if gimmi_core.platform_paid_sale() or not exists(select 1 from gimmi_v156_private.flags where key='platform_paid_sale' and not enabled and needs_edition) then
    raise exception 'FAIL бесплатный режим выключен после миграции';end if;
  if has_function_privilege('authenticated','gimmi_core.platform_paid_sale()','execute') then raise exception 'FAIL новый внутренний помощник доступен клиенту';end if;
  -- Прежний самостоятельный тариф включён: общий выключатель всё равно обязан закрыть его.
  update gimmi_v156_private.flags set enabled=true where key='seller_pro_sale';
  insert into auth.users(id,email,created_at) values(a,'free-a-'||a||'@example.test',now()),(b,'free-b-'||b||'@example.test',now());
  insert into public.profiles(id,display_name,city) values(a,'Продавец','Екатеринбург'),(b,'Другой','Екатеринбург') on conflict(id) do nothing;
  insert into public.hochu_pro_entitlements_v19(seller_id,valid_until) values(a,now()+interval '10 days');
  insert into hochu_guidance_private.tariff_orders(id,user_id,items,snapshot,note) values
    (old_id,a,'{"buyer_month":1}','{"lines":[{"code":"buyer_month","title":"Подписка покупателя","qty":1}]}','Прежний заказ'),
    (alien_id,b,'{"buyer_month":1}','{"lines":[{"code":"buyer_month","title":"Подписка покупателя","qty":1}]}','Чужой заказ');
  select count(*) into before_orders from hochu_guidance_private.tariff_orders;
  select count(*) into before_plans from hochu_social_private.plan_requests;
  select count(*) into before_campaigns from hochu_social_private.campaigns;
  select count(*) into before_views from hochu_social_private.ad_views;
  perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated','aal','aal2')::text,true);
  execute 'set local role authenticated';
  j:=public.gimi_buyer_v58('quota');
  if (j->>'plan_enabled')::boolean or j->>'plan' <> 'free' or (j->>'limit')::int<1 then raise exception 'FAIL бесплатный лимит или кнопка подписки: %',j;end if;
  j:=public.gimmi_tariffs('page');
  if (j->>'pro_sale')::boolean or (j->'buyer'->>'enabled')::boolean or (j->>'level')::integer<>1 or not (j->>'history')::boolean or jsonb_array_length(j->'orders')<>1
    or j->'orders'->0->>'id'<>old_id::text then raise exception 'FAIL прежняя лицензия, история или выключатель: %',j;end if;
  if 'platform_paid_sale'=any(public.gimmi_flags_v156()) then raise exception 'FAIL клиенту сообщено, что продажа включена';end if;
  foreach x in array array[
    'select public.gimi_buyer_v58(''order'')',
    'select public.gimmi_tariffs(''pro_order'')',
    'select public.hochu_social_v27(''plan_request'',''{"plan":"pro","note":"хочу PRO"}'')',
    'select public.hochu_social_v27(''campaign_create'',''{}'')',
    'select public.hochu_tariff_v35(''save'',''{"items":{"buyer_month":1},"revision":0}'')',
    format('select public.hochu_tariff_v35(''submit'',%L::jsonb)',jsonb_build_object('id',new_id,'items',jsonb_build_object('buyer_month',1),'note','')),
    format('select public.hochu_tariff_v35(''prepare'',%L::jsonb)',jsonb_build_object('id',old_id)),
    'select gimi_buyer_private.api(''order'')',
    'select hochu_social_private.api(''plan_request'',''{"plan":"pro"}'')',
    'select hochu_guidance_private.tariff_api(''submit'',''{}'')'
  ] loop
    begin execute x;raise exception 'FAIL платный вызов прошёл: %',x;
    exception when sqlstate '55000' then
      get stacked diagnostics msg=message_text;
      if msg<>'Платные услуги ГИММИ пока недоступны' then raise exception 'FAIL неверная причина отказа: %',msg;end if;
    end;
  end loop;
  if public.hochu_social_v27('ad_get','{}')<>'[]'::jsonb or public.hochu_social_v27('ad_click','{}')<>'[]'::jsonb then raise exception 'FAIL реклама возвращена';end if;
  if public.hochu_tariff_v35('get',jsonb_build_object('id',old_id))->'order'->>'status'<>'requested' then raise exception 'FAIL свой прежний заказ недоступен';end if;
  perform public.hochu_tariff_v35('cancel',jsonb_build_object('id',old_id));
  execute 'reset role';
  if (select count(*) from hochu_guidance_private.tariff_orders)<>before_orders or (select count(*) from hochu_social_private.plan_requests)<>before_plans
    or (select count(*) from hochu_social_private.campaigns)<>before_campaigns or (select count(*) from hochu_social_private.ad_views)<>before_views
    or (select status from hochu_guidance_private.tariff_orders where id=old_id)<>'cancelled' or (select status from hochu_guidance_private.tariff_orders where id=alien_id)<>'requested'
    or (select valid_until from public.hochu_pro_entitlements_v19 where seller_id=a) is distinct from now()+interval '10 days' then
    raise exception 'FAIL история, лицензия или рекламные данные изменены';end if;
  -- Требуемая редакция не согласована; даже ошибочно включённый флаг не открывает продажу.
  update gimmi_v156_private.flags set enabled=true where key='platform_paid_sale';
  if gimmi_core.platform_paid_sale() or 'platform_paid_sale'=any(public.gimmi_flags_v156()) then raise exception 'FAIL флаг включился без редакции';end if;
  -- При отсутствии флага также закрыто.
  delete from gimmi_v156_private.flags where key='platform_paid_sale';
  if gimmi_core.platform_paid_sale() or 'platform_paid_sale'=any(public.gimmi_flags_v156()) then raise exception 'FAIL отсутствующий флаг открыл продажу';end if;
  execute 'set local role authenticated';
  begin perform public.gimi_buyer_v58('order');raise exception 'FAIL отсутствующий флаг пропустил заказ';exception when sqlstate '55000' then null;end;
  execute 'reset role';
  raise notice 'ok free_launch_v164: выключено, прямые RPC закрыты, права и история сохранены';
end $test$;
rollback;
