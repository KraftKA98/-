-- ГИММИ 164.3.41 (аудит, п. 112): отпечаток схемы базы — для сверки рабочей базы со стендом, собранным из миграций репозитория.
-- Запуск: на стенде — psql -d <база> -At -f scripts/db-fingerprint-v164.sql; на рабочей базе — тот же текст в SQL-редакторе (только чтение).
-- Совпадение строк означает: те же столбцы (тип, значение по умолчанию, NULL), политики RLS, триггеры, тексты функций
-- (без комментариев и пробелов) и права ролей приложения на функции. Данные пользователей не читаются.
with o as (
  select 'fn' t, n.nspname s, p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' k,
         md5(regexp_replace(regexp_replace(pg_get_functiondef(p.oid), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) h
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where p.prokind in ('f', 'p') and (n.nspname = 'public' or n.nspname ~ '^(gimi|gimmi|hochu)')
  union all
  select 'acl', n.nspname, p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
         coalesce((select string_agg(x::text, ',' order by x::text) from unnest(p.proacl) x where x::text ~ '^(anon|authenticated|service_role|postgres)?='), '')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where p.prokind in ('f', 'p') and (n.nspname = 'public' or n.nspname ~ '^(gimi|gimmi|hochu)')
  union all
  select 'col', c.table_schema, c.table_name || '.' || c.column_name, md5(c.data_type || coalesce(c.column_default, '') || c.is_nullable)
    from information_schema.columns c
   where (c.table_schema = 'public' or c.table_schema ~ '^(gimi|gimmi|hochu)') and c.table_name in (select tablename from pg_tables where schemaname = c.table_schema)
  union all
  select 'pol', schemaname, tablename || '.' || policyname, md5(coalesce(qual, '') || coalesce(with_check, '') || cmd || roles::text)
    from pg_policies where schemaname = 'public' or schemaname ~ '^(gimi|gimmi|hochu)'
  union all
  select 'trg', n.nspname, c.relname || '.' || t.tgname, md5(pg_get_triggerdef(t.oid))
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
   where not t.tgisinternal and (n.nspname = 'public' or n.nspname ~ '^(gimi|gimmi|hochu)')
)
select t, count(*) n, md5(string_agg(s || '.' || k || '=' || h, '|' order by s, k)) h from o group by t order by t;
