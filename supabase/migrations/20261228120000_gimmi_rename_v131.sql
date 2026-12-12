-- Гимми 131 — новое название сервиса: «Гими» → «Гимми» в текстах, которые формирует база
-- (заголовки уведомлений «Идеи для Гимми · …», «Пользователь Гимми», заголовок web-push по умолчанию и т. п.).
-- Каждая функция приложения, в тексте которой встречается слово «Гими», пересоздаётся тем же определением
-- (pg_get_functiondef), где заменено только это слово. Права, владелец и SECURITY DEFINER сохраняются.
-- Не меняется: номер обращения в поддержку «Гими-00000» (это идентификатор, его формат прежний),
-- адрес гими.рф и уже отправленные уведомления (сайт понимает оба варианта заголовка).
-- Откат: supabase/rollback/20261228120000_gimmi_rename_v131_rollback.sql

do $do$
declare
  r record;
  n int := 0;
begin
  for r in
    select p.oid, pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace s on s.oid = p.pronamespace
    where p.prokind in ('f', 'p')
      and s.nspname not in ('pg_catalog', 'information_schema', 'auth', 'storage', 'realtime', 'extensions',
                            'graphql', 'graphql_public', 'vault', 'pgsodium', 'net', 'cron', 'supabase_functions')
      and s.nspname not like 'pg\_%'
      and p.prosrc ~ '(?<![А-Яа-яЁё])Гими(?![-А-Яа-яЁё])'
  loop
    execute regexp_replace(r.def, '(?<![А-Яа-яЁё])Гими(?![-А-Яа-яЁё])', 'Гимми', 'g');
    n := n + 1;
  end loop;
  raise notice 'Гимми 131: обновлено функций: %', n;
end
$do$;
