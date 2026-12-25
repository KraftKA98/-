-- ГИММИ (новый аудит, пп. 567, 587): ВКЛЮЧЕНИЕ проверки входа для каждого запроса. Применять отдельно и последней.
-- До этой миграции функции из 20270121050100 отвечают «можно» и ничего не меняют.
-- Что включается:
--   1) переключатель auth_gate — его читают gimmi_access.state() и правила RLS gimmi_access_gate (файлы, живые обновления);
--   2) настройка PostgREST pgrst.db_pre_request: gimmi_access.pre_request() выполняется перед каждым запросом к данным.
-- Перед применением: select gimmi_access.selfcheck() — reads_sessions и reads_factors должны быть true.
-- Выложенный сайт продолжает работать: окно «Подтверди вход» обращается к Supabase Auth, а не к данным.
--
-- ОТКАТ ОДНОЙ КОМАНДОЙ (действует сразу, данные не трогает):
--   psql "$DATABASE_URL" -f supabase/rollback/20270121050300_gimmi_access_on_rollback.sql
-- или в редакторе SQL панели Supabase (три строки):
--   alter role authenticator reset pgrst.db_pre_request;
--   notify pgrst, 'reload config';
--   update gimmi_v156_private.flags set enabled = false where key = 'auth_gate';
-- (переключатель один выключает и функцию, и правила RLS; подробности — docs/access-gate.md)
-- Быстрый выключатель без SQL: CONTROL → «Переключатели» → auth_gate (проверка остаётся подключённой, но всех пропускает).
do $do$
begin
  if pg_catalog.to_regprocedure('gimmi_access.pre_request()') is null then
    raise exception 'Нет функции gimmi_access.pre_request(): сначала примени 20270121050100_gimmi_access.sql';
  end if;
  if not has_function_privilege('anon', 'gimmi_access.pre_request()', 'execute')
     or not has_function_privilege('authenticated', 'gimmi_access.pre_request()', 'execute')
     or not has_function_privilege('service_role', 'gimmi_access.pre_request()', 'execute')
     or not has_schema_privilege('anon', 'gimmi_access', 'usage') then
    raise exception 'У ролей API нет права вызвать gimmi_access.pre_request(): включать нельзя — гость получил бы отказ на любой запрос';
  end if;
end $do$;

update gimmi_v156_private.flags set enabled = true, updated_at = now() where key = 'auth_gate';
insert into gimmi_v156_private.flag_log (key, enabled, note) values ('auth_gate', true, 'миграция 20270121050300: проверка каждого запроса включена');

-- Куда записать настройку. В рабочем проекте Supabase база одна и называется postgres — там задаём настройку роли,
-- как в документации Supabase. На стенде в одном кластере много тестовых баз — там только для этой базы
-- (PostgREST читает и такие настройки: они важнее общих для роли). Если выбранный способ не принят — другой.
do $do$
declare
  v_db constant text := pg_catalog.format('alter role authenticator in database %I set pgrst.db_pre_request = %L',
    pg_catalog.current_database(), 'gimmi_access.pre_request');
  v_role constant text := 'alter role authenticator set pgrst.db_pre_request = ''gimmi_access.pre_request''';
  v_first text; v_second text;
begin
  if pg_catalog.current_database() = 'postgres' then v_first := v_role; v_second := v_db; else v_first := v_db; v_second := v_role; end if;
  begin
    execute v_first;
  exception when others then
    raise notice 'gimmi_access: настройка не принята (%), пробуем второй способ', sqlerrm;
    execute v_second;
  end;
end $do$;
notify pgrst, 'reload config';
--   update gimmi_v156_private.flags set enabled = false where key = 'auth_gate';
-- Быстрый выключатель без SQL: CONTROL → «Переключатели» → auth_gate (проверка остаётся подключённой, но всех пропускает).
do $do$
begin
  if pg_catalog.to_regprocedure('gimmi_access.pre_request()') is null then
    raise exception 'Нет функции gimmi_access.pre_request(): сначала примени 20270121050100_gimmi_access.sql';
  end if;
  if not has_function_privilege('anon', 'gimmi_access.pre_request()', 'execute')
     or not has_function_privilege('authenticated', 'gimmi_access.pre_request()', 'execute')
     or not has_function_privilege('service_role', 'gimmi_access.pre_request()', 'execute')
     or not has_schema_privilege('anon', 'gimmi_access', 'usage') then
    raise exception 'У ролей API нет права вызвать gimmi_access.pre_request(): включать нельзя — гость получил бы отказ на любой запрос';
  end if;
end $do$;

update gimmi_v156_private.flags set enabled = true, updated_at = now() where key = 'auth_gate';
insert into gimmi_v156_private.flag_log (key, enabled, note) values ('auth_gate', true, 'миграция 20270121050300: проверка каждого запроса включена');

-- Настройка — на роль в этой базе (PostgREST читает и такие настройки, они важнее общих для роли). Если база не даёт
-- задать её на уровне базы — на роль целиком, как в документации Supabase.
do $do$
begin
  execute pg_catalog.format('alter role authenticator in database %I set pgrst.db_pre_request = %L',
    pg_catalog.current_database(), 'gimmi_access.pre_request');
exception when others then
  raise notice 'gimmi_access: настройка на уровне базы не принята (%), задаём на роль', sqlerrm;
  alter role authenticator set pgrst.db_pre_request = 'gimmi_access.pre_request';
end $do$;
notify pgrst, 'reload config';
