#!/bin/bash
# OPS-008: построчная сверка копии с рабочей базой. Печатает «таблица|строк|отпечаток» — без содержимого строк.
#   backup-rows-v164.sh БАЗА [СНИМОК]   — СНИМОК: номер из pg_export_snapshot(), чтобы увидеть базу ровно такой, какой её выгрузил pg_dump
#   backup-rows-v164.sh --service       — служебные схемы Supabase (в проверочной базе вместо них заглушки)
# Таблицы входа и файлов сверяются по важным столбцам: в заглушках остальных столбцов может не быть.
set -euo pipefail
SERVICE="'information_schema','extensions','auth','storage','realtime','vault','cron','net','graphql','graphql_public','pgbouncer','supabase_functions','supabase_migrations','pgsodium','pgsodium_masks','pgmq'"
[[ "${1:-}" != --service ]] || { echo "$SERVICE"; exit 0; }
db=${1:?укажите базу}; snapshot=${2:-}
[[ "$snapshot" =~ ^[0-9A-Fa-f-]*$ ]] || { echo 'Неверный номер снимка' >&2; exit 2; }
export PGOPTIONS='-c timezone=UTC -c datestyle=ISO,MDY -c intervalstyle=postgres -c bytea_output=hex -c extra_float_digits=1 -c statement_timeout=0'
{
  echo 'begin isolation level repeatable read read only;'
  [[ -z "$snapshot" ]] || echo "set transaction snapshot '$snapshot';"
  cat <<SQL
with t as (
  select format('%I.%I', n.nspname, c.relname) name, 'to_jsonb(gimmi_row)' row from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r' and n.nspname !~ '^pg_' and n.nspname not in ($SERVICE)
    and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
  union all values
    ('auth.users', 'jsonb_build_array(id, email, encrypted_password, phone, email_confirmed_at, banned_until, raw_user_meta_data)'),
    ('storage.objects', 'jsonb_build_array(bucket_id, name, metadata->''size'')')
)
select format('select %L || ''|'' || count(*) || ''|'' || encode(sha256(coalesce(string_agg(h, '''' order by h), '''')::bytea), ''hex'') from (select encode(sha256(convert_to((%s)::text, ''UTF8'')), ''hex'') h from only %s gimmi_row) x',
  name, row, name) from t order by name collate "C" \gexec
commit;
SQL
} | psql "$db" -XqAt -v ON_ERROR_STOP=1
