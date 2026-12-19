#!/bin/bash
# ГИММИ 151 (CL-056): тестовая база = заглушки Supabase + снимок структуры рабочей базы + новые миграции (после снимка).
# Без пользовательских данных. Используется CI и локальным стендом supabase/tests/stand.cjs.
#   PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres supabase/tests/ci/make-stand.sh gimi_full
set -euo pipefail
cd "$(dirname "$0")/../../.."
DB=${1:-gimi_full}
P="psql -X -q -v ON_ERROR_STOP=1"
psql -X -q -d postgres -c "drop database if exists $DB" -c "create database $DB template template0 encoding 'UTF8' lc_collate 'C.UTF-8' lc_ctype 'C.UTF-8'"
psql -X -q -d postgres -c "alter database $DB set search_path = \"\$user\", public, extensions"
$P -d $DB -f supabase/tests/ci/bootstrap.sql >/dev/null
# Снимок снят с PostgreSQL 17: привилегия MAINTAIN и расширения Supabase на чистом PostgreSQL дают ожидаемые ошибки.
# На PostgreSQL < 17 привилегии MAINTAIN нет: убираем её из GRANT, иначе весь GRANT не выполнится.
PGV=$(psql -X -At -d postgres -c "show server_version_num")
base() { if (( PGV < 170000 )); then sed -E 's/, MAINTAIN//g; s/MAINTAIN, //g' supabase/schema/baseline-v150.1.sql; else cat supabase/schema/baseline-v150.1.sql; fi; }
ERR=$(base | psql -X -q -d $DB 2>&1 | grep ERROR | grep -vE 'privilege type "maintain"|extension "(supabase_vault|pg_net|pg_cron|pg_stat_statements)"|pg_stat_statements' || true)
if [ -n "$ERR" ]; then echo "ошибки при загрузке снимка:"; echo "$ERR" | head -20; exit 1; fi
$P -d $DB -f supabase/tests/ci/reference-data.sql >/dev/null
# Миграции новее снимка (имя файла > последней миграции в снимке)
# pure_v153 (лента 153) нет в снимке, а нужные ей функции появляются в более поздних миграциях — её ставим
# после них, но до 20270111300000_gimmi_catalog_counts_v158 (AUDIT-071), которая снова меняет ленту.
pure() { for p in supabase/migrations/*_pure_v153.sql; do $P -1 -d "$DB" -f "$p" >/dev/null; done; PURE_DONE=1; }
PURE_DONE=0
for f in $(ls supabase/migrations/*.sql | sort); do
  v=$(basename $f | cut -d_ -f1)
  if [[ "$f" == *_pure_v153.sql ]]; then continue; fi
  if [[ $PURE_DONE == 0 && ! "$v" < "20270111300000" ]]; then pure; fi
  if [[ "$v" > "20270106121000" ]]; then echo "миграция $(basename $f)"; $P -d $DB -f "$f" >/dev/null; fi
done
if [[ $PURE_DONE == 0 ]]; then pure; fi
echo "стенд $DB готов"
