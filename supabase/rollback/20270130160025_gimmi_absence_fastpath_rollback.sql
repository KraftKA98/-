set local lock_timeout = '2s';
do $$ declare v text:=pg_get_functiondef('public.gimmi_seller_absence(text,jsonb)'::regprocedure);begin
 if position('if exists(select 1 from gimmi_absence.warned x where x.period_id=p.id) then perform gimmi_absence.notify_return(p.id,a);end if;' in v)=0 then raise exception 'Не найден быстрый путь';end if;
 execute replace(v,'if exists(select 1 from gimmi_absence.warned x where x.period_id=p.id) then perform gimmi_absence.notify_return(p.id,a);end if;','perform gimmi_absence.notify_return(p.id,a);');
end $$;
alter function public.gimmi_seller_absence(text,jsonb) reset jit;
alter function gimmi_absence.notify_return(uuid,uuid) reset jit;
alter function gimmi_absence.count_wishes(uuid,timestamptz,timestamptz) reset jit;
alter function gimmi_absence.finish_due(uuid) reset jit;
