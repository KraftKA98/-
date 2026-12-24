-- Откат п. 265: уведомления снова уходят сразу, отложенные записи удаляются.
do $do$
declare def text;
  new_line constant text := $s$perform gimi_private.push_dispatch_v67(new.recipient_id, v_title, v_body, new.id::text);$s$;
  old_line constant text := $s$perform gimmi_push.route(new.recipient_id, v_title, v_body, new.id::text, new.offer_id is not null and new.title = 'Новое сообщение' and exists (select 1 from public.deals d where d.offer_id = new.offer_id and d.status = 'selected'), new.title = 'Подходящая заявка');$s$;
begin
  select pg_get_functiondef('gimi_private.push_on_notification_v67'::regproc) into def;
  if position(old_line in def) > 0 then execute replace(def, old_line, new_line); end if;
end $do$;
delete from gimmi_ops_v151.tasks where name = 'push_flush_v164';
drop function if exists public.gimmi_push_prefs(text, boolean);
drop schema if exists gimmi_push cascade;
delete from gimmi_core.modules where schema_name = 'gimmi_push';
