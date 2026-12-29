-- Откат 20270130110500_gimmi_ticket_answered.sql: об ответе человека сотруднику не сообщают. Отправленные уведомления остаются.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;

select pg_temp.back('hochu_service_private.api(text, jsonb)',
  '''Открой поддержку в профиле, чтобы прочитать ответ.'');end if;
   if v_ticket.owner_id=v_actor then perform gimmi_market.ticket_answered(v_ticket.id);end if; -- п. 845
  else
',
  '''Открой поддержку в профиле, чтобы прочитать ответ.'');end if;
  else
');

select pg_temp.back('hochu_service_private.api(text, jsonb)',
  '  if v_ticket.owner_id<>v_actor then update public.notifications set read_at=now() where recipient_id=v_actor and read_at is null and title=''Поддержка · ответили по №''||v_ticket.number;end if; -- п. 845
  if p_action=''ticket_get'' then return jsonb_build_object(''ticket''',
  '  if p_action=''ticket_get'' then return jsonb_build_object(''ticket''');

drop function if exists gimmi_market.ticket_answered(uuid);
