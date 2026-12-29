-- Аудит 119, п. 859: своё обращение можно закрыть и открыть снова 30 раз в час — общий счётчик, как в п. 702.
-- Раньше каждое переключение писало строку в журнал обращений без предела. Сотрудников поддержки предел не касается.
set local lock_timeout = '2s';

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('hochu_service_private.api(text, jsonb)',
  '''Автор может закрыть или повторно открыть обращение'' using errcode=''42501'';end if;
',
  '''Автор может закрыть или повторно открыть обращение'' using errcode=''42501'';end if;
   if v_ticket.owner_id=v_actor then perform gimi_v126_private.limit_rate(v_actor,''ticket_toggle'',3600,30,''Слишком часто закрываешь и открываешь обращение.'');end if; -- п. 859
');
