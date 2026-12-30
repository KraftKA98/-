-- Откат только пустого модуля; рабочие данные клиента не удалять. После использования — выключить флаг.
set local lock_timeout='2s';
do $$ begin
 if exists(select from gimmi_decision.appointments) then
   raise exception 'День решения уже использовали. Выключи decision_day без удаления данных' using errcode='55000';
 end if;
end $$;
do $$
declare def text:=pg_get_functiondef('public.gimi_data_export_v144()'::regprocedure);
 old text:=$old$    'Мои дни решения', coalesce((select jsonb_agg(jsonb_build_object('желание', x.request_id, 'срок', x.due_at, 'пояс', x.zone,
        'переносы', x.moves, 'активно', x.active, 'назначено', x.assigned_at) order by x.assigned_at)
      from gimmi_decision.appointments x join public.requests req_export on req_export.id=x.request_id where req_export.buyer_id=v), '[]'::jsonb),
$old$;
begin
 if (length(def)-length(replace(def,old,'')))/length(old)<>1 then raise exception 'Не найдена точка выгрузки дня решения'; end if;
 execute replace(def,old,'');
end $$;
delete from gimmi_ops_v151.tasks where name='gimmi-decision-remind';
drop function public.gimmi_decision(text,jsonb);
drop schema gimmi_decision cascade;
delete from gimmi_core.modules where schema_name='gimmi_decision';
delete from gimmi_v156_private.flags where key='decision_day';
