-- Откат 20270121050300: выключить проверку входа для каждого запроса. Действует сразу, данные не трогает.
-- После отката второй код и «Выйти» снова проверяет только сайт (как до включения).
do $do$
begin
  execute pg_catalog.format('alter role authenticator in database %I reset pgrst.db_pre_request', pg_catalog.current_database());
exception when others then
  raise notice 'gimmi_access: настройки на уровне базы нет (%)', sqlerrm;
end $do$;
do $do$
begin
  -- Общую для роли настройку снимаем, только если это наша функция: чужую не трогаем.
  if exists (select 1 from pg_catalog.pg_db_role_setting s, pg_catalog.unnest(s.setconfig) c
             where s.setdatabase = 0 and s.setrole = (select r.oid from pg_catalog.pg_roles r where r.rolname = 'authenticator')
               and c = 'pgrst.db_pre_request=gimmi_access.pre_request') then
    alter role authenticator reset pgrst.db_pre_request;
  end if;
end $do$;
notify pgrst, 'reload config';
update gimmi_v156_private.flags set enabled = false, updated_at = now() where key = 'auth_gate';
insert into gimmi_v156_private.flag_log (key, enabled, note)
select 'auth_gate', false, 'откат 20270121050300: проверка каждого запроса выключена'
where exists (select 1 from gimmi_v156_private.flags where key = 'auth_gate');
