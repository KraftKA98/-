-- Откат 20270121050100: общая проверка входа. Сначала откати 20270121050300 (включение) и 20270121050200 (события).
-- После отката второй код и «Выйти» снова проверяет только сайт; данные не теряются.
do $do$
declare t text;
begin
  foreach t in array array['public.messages', 'public.offers', 'public.notifications', 'public.deals', 'public.requests',
                           'public.hochu_direct_messages_v237', 'public.hochu_direct_chats_v237', 'storage.objects'] loop
    if pg_catalog.to_regclass(t) is not null then
      execute pg_catalog.format('drop policy if exists gimmi_access_gate on %s', t);
    end if;
  end loop;
end $do$;
drop function if exists gimmi_access.selfcheck(), gimmi_access.pre_request(), gimmi_access.allowed(), gimmi_access.state();
drop schema if exists gimmi_access;
delete from gimmi_core.modules where schema_name = 'gimmi_access';
delete from gimmi_v156_private.flag_log where key = 'auth_gate';
delete from gimmi_v156_private.flags where key = 'auth_gate';
