-- Откат Гимми 131: возвращает в функциях базы прежнее название «Гими». Данные не затрагиваются.

do $do$
declare
  r record;
begin
  for r in
    select p.oid, pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace s on s.oid = p.pronamespace
    where p.prokind in ('f', 'p')
      and s.nspname not in ('pg_catalog', 'information_schema', 'auth', 'storage', 'realtime', 'extensions',
                            'graphql', 'graphql_public', 'vault', 'pgsodium', 'net', 'cron', 'supabase_functions')
      and s.nspname not like 'pg\_%'
      and p.prosrc ~ '(?<![А-Яа-яЁё])Гимми(?![А-Яа-яЁё])'
  loop
    execute regexp_replace(r.def, '(?<![А-Яа-яЁё])Гимми(?![А-Яа-яЁё])', 'Гими', 'g');
  end loop;
end
$do$;
