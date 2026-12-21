-- Откат п. 121: в журнал снова пишется каждый запуск задачи.
do $do$
declare def text;
  new_line constant text := $s$  insert into gimmi_ops_v151.log (kind, name, status, duration_ms, result, error)
  values ('task', p_name, v_status, v_ms, left(v_res, 200), v_err);$s$;
  old_line constant text := $s$  if v_status <> 'ok' or v_ms >= 1000 or coalesce(v_res, '') ~ '[1-9]' then
    insert into gimmi_ops_v151.log (kind, name, status, duration_ms, result, error)
    values ('task', p_name, v_status, v_ms, left(v_res, 200), v_err);
  end if;$s$;
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'gimmi_ops_v151' and p.proname = 'run_task';
  if position(old_line in def) > 0 then execute replace(def, old_line, new_line); end if;
end $do$;
