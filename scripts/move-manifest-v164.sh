#!/bin/bash
set -euo pipefail
umask 077
db=${1:?database}; files=${2:?local verified file tree}
root=$(dirname "$(realpath "$0")")
# Hash individual business rows in deterministic order; duplicate rows count.
p() { PGOPTIONS='-c timezone=UTC -c datestyle=ISO,MDY -c bytea_output=hex' psql "$db" -XAt -v ON_ERROR_STOP=1 "$@"; }
p -f "$root/move-manifest-v164.sql"
# Names via SQL identifiers; psql returns one escaped name per line.
tables=$(p -c "select format('%I.%I',n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and n.nspname !~ '^pg_' and n.nspname not in ('information_schema','vault','net') and (n.nspname,c.relname) not in (('cron','job_run_details'),('cron','job')) order by 1")
while IFS= read -r tbl; do
  [[ -n "$tbl" ]] || continue
  printf 'rows|%s|' "$tbl"
  p -c "select encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') from ONLY $tbl t order by 1" | sha256sum | cut -d' ' -f1
  printf 'count|%s|' "$tbl"
  p -c "select count(*) from ONLY $tbl"
done <<< "$tables"
if [[ $(p -c "select to_regclass('cron.job') is not null") == t ]]; then
  printf 'schedule|cron.job|'
  p -c "select encode(sha256(convert_to((to_jsonb(j)-'jobid'-'database')::text,'UTF8')),'hex') from cron.job j order by 1" | sha256sum | cut -d' ' -f1
fi
printf 'files|count|'; find "$files" -type f -printf '.' | wc -c
printf 'files|sha256|'; (cd "$files"; find . -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum -z) | sha256sum | cut -d' ' -f1
