#!/bin/bash
# Манифест базы и файлов: «вид|имя|отпечаток», без данных. Подробности и разделение на части — docs/move.md.
set -euo pipefail
umask 077
db=${1:?database}; files=${2:?local verified file tree}
root=$(dirname "$(realpath "$0")")
source "$root/move-lib-v164.sh"
# Hash individual business rows in deterministic order; duplicate rows count.
p() { PGOPTIONS='-c timezone=UTC -c datestyle=ISO,MDY -c bytea_output=hex' psql "$db" -XAt -v ON_ERROR_STOP=1 "$@"; }
p -f "$root/move-manifest-v164.sql"
# Names via SQL identifiers; psql returns one escaped name per line.
tables=$(p -c "select format('%I.%I',n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and n.nspname !~ '^pg_' and n.nspname not in ('information_schema','vault','net') and (n.nspname,c.relname) not in (('cron','job_run_details'),('cron','job')) order by 1")
# Все таблицы — одним соединением и в одном снимке: по отдельному psql на таблицу сверка шла минуты.
{
  echo 'begin isolation level repeatable read read only;'
  while IFS= read -r tbl; do
    [[ -n "$tbl" ]] || continue
    ! is_live "$tbl" || continue
    label=${tbl//\'/\'\'}
    echo "with h as materialized (select encode(sha256(convert_to(($(stable_row "$tbl"))::text,'UTF8')),'hex') x from ONLY $tbl gimmi_row $(stable_where "$tbl"))
      select 'rows|$label|' || encode(sha256(coalesce(string_agg(x, '' order by x), '')::bytea),'hex') from h union all select 'count|$label|' || count(*) from h;"
  done <<< "$tables"
  echo 'commit;'
} | p -q
if [[ $(p -c "select to_regclass('cron.job') is not null") == t ]]; then
  printf 'schedule|cron.job|'
  p -c "select encode(sha256(convert_to((to_jsonb(j)-'jobid'-'database'-'nodename'-'nodeport')::text,'UTF8')),'hex') from cron.job j order by 1" | sha256sum | cut -d' ' -f1
fi
"$root/move-files-manifest-v164.sh" "$files"
