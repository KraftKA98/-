-- ГИММИ 164.3.68 (аудит, п. 084): журнал миграций читает только service_role; на стенде без журнала — null, с журналом — список.
begin;
do $$
begin
  if has_function_privilege('anon', 'public.gimmi_applied_migrations()', 'execute') or has_function_privilege('authenticated', 'public.gimmi_applied_migrations()', 'execute')
     or not has_function_privilege('service_role', 'public.gimmi_applied_migrations()', 'execute') then
    raise exception 'права gimmi_applied_migrations неверны';
  end if;
  if to_regclass('supabase_migrations.schema_migrations') is null then
    if public.gimmi_applied_migrations() is not null then raise exception 'без журнала должен быть null'; end if;
    create schema if not exists supabase_migrations;
    create table supabase_migrations.schema_migrations (version text primary key, name text);
  end if;
  insert into supabase_migrations.schema_migrations (version, name) values ('t2', 'b'), ('t1', 'a');
  if not (public.gimmi_applied_migrations() @> '[{"version":"t1","name":"a"},{"version":"t2","name":"b"}]'::jsonb) then
    raise exception 'список миграций неверен: %', public.gimmi_applied_migrations();
  end if;
end $$;
rollback;
\echo 'ok: журнал миграций доступен только службе'
