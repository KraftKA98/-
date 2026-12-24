-- Откат 20270111900000: уведомления в Telegram. Привязки удаляются, уведомления на устройство работают как раньше.
do $patch$
declare v text; f regprocedure;
begin
  foreach f in array array['gimmi_push.route(uuid,text,text,text,boolean,boolean)'::regprocedure, 'gimmi_push.flush()'::regprocedure] loop
    execute replace(replace(pg_get_functiondef(f), 'gimmi_push.deliver(', 'gimi_private.push_dispatch_v67('),
      ')
    and not exists (select 1 from gimmi_messenger.links l where l.user_id = p_user) then return; end if;', ') then return; end if;');
  end loop;
end $patch$;
drop function if exists gimmi_push.deliver(uuid, text, text, text);
delete from gimmi_ops_v151.tasks where name = 'gimmi-messenger-notify';
drop function if exists public.gimmi_messenger(text, text), public.gimmi_messenger_hook(text, text, jsonb);
drop schema if exists gimmi_messenger cascade;
delete from gimmi_core.modules where schema_name = 'gimmi_messenger';
delete from gimmi_v156_private.flag_log where key = 'messenger_notify';
delete from gimmi_v156_private.flags where key = 'messenger_notify';
