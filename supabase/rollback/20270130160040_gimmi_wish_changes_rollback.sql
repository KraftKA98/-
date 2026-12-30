-- Только в одной транзакции (psql -v ON_ERROR_STOP=1 -1): сторож и DDL под общими замками.
-- Если новая возможность уже записала историю или задание, структуру не удаляем.
-- Безопасный путь после использования — совместимое исправление вперёд; историю и очередь сохраняем.
set local lock_timeout = '2s';
lock table public.requests in share row exclusive mode;
lock table gimmi_market.wish_changes, gimmi_ops_v151.jobs in share row exclusive mode;
do $guard$
begin
  if exists (select 1 from gimmi_market.wish_changes)
     or exists (select 1 from gimmi_ops_v151.jobs j
       where (j.kind = 'outbox:requests' or j.kind like 'outbox:requests.%' or j.payload->>'t' = 'requests')
         and (j.payload->>'op' = 'CHANGED' or (j.payload->'steps') ? 'requests.changed')) then
    raise exception 'Откат 971 остановлен: есть история изменений желаний или задания рассылки; требуется исправление вперёд без потери данных' using errcode = '55000';
  end if;
end $guard$;
create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=replace(pg_get_functiondef(p_fn),E'\r',''); v_n int;
begin v_n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
 if v_n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,v_n; end if;
 execute replace(v_def,p_from,p_to);
end $$;
drop trigger zz_outbox_v159 on public.requests;
create trigger zz_outbox_v159 after insert on public.requests for each row execute function gimmi_outbox.capture();
select pg_temp.patch('gimmi_outbox.capture()',
 E'  if tg_table_name = \'requests\' and tg_op = \'UPDATE\' then\n    perform gimmi_outbox.wish_change_record(old,new);\n    return null;\n  end if;\n  -- Тесты и массовая загрузка',
 '  -- Тесты и массовая загрузка');
select pg_temp.patch('gimmi_outbox.steps(text,text)',
 E'\n    when \'requests:CHANGED\' then array[\'requests.changed\']','');
select pg_temp.patch('gimmi_outbox.run(jsonb)',
 E'\n        when \'requests.changed\' then perform gimmi_outbox.request_changed(r);','');
select pg_temp.patch('public.gimi_states_v121()',
 E'\n             case when o.seller_id=a then (select c.fields from gimmi_market.wish_changes c where c.offer_id=o.id and c.offer_revision=coalesce((select v.revision from gimi_v124_private.revisions v where v.offer_id=o.id),1)) end as wish_changed,','');
-- Уведомления и задания, включая уже завершённые, не удаляем. Сторож выше проверил отсутствие истории и задач.
drop function gimmi_outbox.request_changed(public.requests);
drop function gimmi_outbox.wish_change_record(public.requests,public.requests);
drop function gimmi_outbox.wish_change_live(uuid,uuid,uuid);
drop table gimmi_market.wish_changes;
