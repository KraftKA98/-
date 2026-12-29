-- Откат 20270130110600_gimmi_ticket_toggle_limit.sql: предела на переключение обращения нет.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;

select pg_temp.back('hochu_service_private.api(text, jsonb)',
  '''Автор может закрыть или повторно открыть обращение'' using errcode=''42501'';end if;
   if v_ticket.owner_id=v_actor then perform gimi_v126_private.limit_rate(v_actor,''ticket_toggle'',3600,30,''Слишком часто закрываешь и открываешь обращение.'');end if; -- п. 859
',
  '''Автор может закрыть или повторно открыть обращение'' using errcode=''42501'';end if;
');
