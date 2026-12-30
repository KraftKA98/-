-- Откат только пока пользователи ещё не создали планы. После этого выключаем флаг и сохраняем планы.
set local lock_timeout = '2s';
lock table gimmi_purchaseplans.plans,gimmi_purchaseplans.items in share row exclusive mode;
do $guard$
begin
  if exists(select 1 from gimmi_purchaseplans.plans) then
    raise exception 'Откат 1000 остановлен: есть планы покупок; выключи флаг, не удаляя данные' using errcode='55000';
  end if;
end $guard$;
-- Убираем лишь собственную строку, сохраняя поля других модулей (включая 997).
do $export$
declare
  body text:=pg_get_functiondef('public.gimi_data_export_v144()'::regprocedure);
  fragment constant text:=$f$    'Планы покупок', coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'название',p.title,'бюджет',p.total_budget,'создан',p.created_at,'желания',coalesce((select jsonb_agg(i.request_id order by i.request_id) from gimmi_purchaseplans.items i join public.requests prq on prq.id=i.request_id and prq.buyer_id=v where i.plan_id=p.id),'[]'::jsonb)) order by p.created_at,p.id) from gimmi_purchaseplans.plans p where p.owner_id=v),'[]'::jsonb),
$f$;
begin
  if (length(body)-length(replace(body,fragment,'')))/length(fragment)<>1 then
    raise exception 'Неожиданная форма отката экспорта данных (1000)';
  end if;
  execute replace(body,fragment,'');
end $export$;
drop function public.gimmi_purchase_plan(text,jsonb);
drop function gimmi_purchaseplans.detail(uuid,uuid);
drop function gimmi_purchaseplans.best_price(public.requests);
drop table gimmi_purchaseplans.items;
drop table gimmi_purchaseplans.plans;
drop schema gimmi_purchaseplans;
delete from gimmi_v156_private.flags where key='purchase_plan';
delete from gimmi_core.modules where schema_name='gimmi_purchaseplans';
