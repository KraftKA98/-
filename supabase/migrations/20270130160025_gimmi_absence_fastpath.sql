-- Аудит 958: не планировать лишнюю рассылку без предупреждённых сделок; не компилировать JIT для коротких запросов возврата.
set local lock_timeout = '2s';
alter function public.gimmi_seller_absence(text,jsonb) set jit to off;
alter function gimmi_absence.notify_return(uuid,uuid) set jit to off;
alter function gimmi_absence.count_wishes(uuid,timestamptz,timestamptz) set jit to off;
alter function gimmi_absence.finish_due(uuid) set jit to off;
do $$ declare v text:=pg_get_functiondef('public.gimmi_seller_absence(text,jsonb)'::regprocedure);begin
 if position('perform gimmi_absence.notify_return(p.id,a);' in v)=0 then raise exception 'Не найдено уведомление о возврате';end if;
 execute replace(v,'perform gimmi_absence.notify_return(p.id,a);','if exists(select 1 from gimmi_absence.warned x where x.period_id=p.id) then perform gimmi_absence.notify_return(p.id,a);end if;');
end $$;
