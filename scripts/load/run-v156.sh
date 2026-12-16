#!/bin/bash
# ГИММИ 156 (AUD-033): нагрузочная проверка ТОЛЬКО на локальном стенде. Рабочая база не используется.
#   PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres scripts/load/run-v156.sh [секунд на прогон, по умолчанию 15]
set -euo pipefail
cd "$(dirname "$0")/../.."
export PGHOST=${PGHOST:-127.0.0.1} PGPORT=${PGPORT:-54329} PGUSER=${PGUSER:-postgres}
case "$PGHOST" in 127.0.0.1|localhost|/*) ;; *) echo "только локальная база"; exit 2 ;; esac
DB=load156 T=${1:-15}
supabase/tests/ci/make-stand.sh $DB >/dev/null
psql -X -q -v ON_ERROR_STOP=1 -d $DB -f scripts/load/seed-v156.sql
for f in catalog-anon search-anon map-anon offer-write; do
  for c in 1 10 25; do
    r=$(pgbench -n -d $DB -f scripts/load/$f.sql -T "$T" -c $c -j $c 2>&1 | grep -E "^tps|latency average|failed trans" | tr '\n' ' ')
    echo "$f c=$c $r"
  done
done
