-- Аудит, п. 121: в журнал диспетчера пишутся только полезные запуски задач —
-- ошибки, медленные (от 1 секунды) и те, что вернули ненулевой результат.
-- Холостые запуски по-прежнему видны в самой задаче: счётчик runs, время и статус последнего запуска.
do $do$
declare def text;
  old_line constant text := $s$  insert into gimmi_ops_v151.log (kind, name, status, duration_ms, result, error)
  values ('task', p_name, v_status, v_ms, left(v_res, 200), v_err);$s$;
  new_line constant text := $s$  if v_status <> 'ok' or v_ms >= 1000 or coalesce(v_res, '') ~ '[1-9]' then
    insert into gimmi_ops_v151.log (kind, name, status, duration_ms, result, error)
    values ('task', p_name, v_status, v_ms, left(v_res, 200), v_err);
  end if;$s$;
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'gimmi_ops_v151' and p.proname = 'run_task';
  if position(new_line in def) > 0 then return; end if;  -- уже применено
  if position(old_line in def) = 0 then raise exception 'v164 п. 121: строка журнала в run_task не найдена'; end if;
  execute replace(def, old_line, new_line);
end $do$;
