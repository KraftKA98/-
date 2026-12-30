#!/bin/bash
# ГИММИ 151 (CL-056): тестовая база = заглушки Supabase + снимок структуры рабочей базы + новые миграции (после снимка).
# Без пользовательских данных. Используется CI и локальным стендом supabase/tests/stand.cjs.
#   PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres supabase/tests/ci/make-stand.sh gimi_full
set -euo pipefail
cd "$(dirname "$0")/../../.."
DB=${1:-gimi_full}
P="psql -X -q -v ON_ERROR_STOP=1"
# 164.3.94: база собирается один раз на набор исходников, для каждого следующего теста — чистая копия готовой.
# Раньше каждый из ~105 тестов заново проигрывал все миграции: набор db в CI вышел за 20 минут. Имя образца — отпечаток
# снимка, миграций и этого файла: изменился хоть один — собирается новый. Сборка без образца: STAND_FRESH=1.
if [ -z "${STAND_FRESH:-}" ]; then
  KEY=$(cat supabase/tests/ci/make-stand.sh supabase/tests/ci/bootstrap.sql supabase/schema/baseline-v150.1.sql supabase/tests/ci/reference-data.sql supabase/tests/ci/stand-tools.sql supabase/migrations/*.sql | md5sum | cut -c1-16)
  TPL=stand_tpl_$KEY
  exec 9>"${TMPDIR:-/tmp}/$TPL.lock"; flock 9   # две дорожки сразу не собирают один и тот же образец
  if [ -z "$(psql -X -At -d postgres -c "select 1 from pg_database where datname = '$TPL'")" ]; then
    STAND_FRESH=1 "$0" "${TPL}_new" >/dev/null 9>&-
    psql -X -q -d postgres -c "alter database ${TPL}_new rename to $TPL"
  fi
  flock -u 9
  psql -X -q -d postgres -c "drop database if exists $DB" -c "create database $DB template $TPL"
  # Копия не переносит настройки уровня базы (search_path и настройки ролей в этой базе) — повторяем их.
  psql -X -At -d postgres -c "
    select case when s.setrole = 0 then format('alter database %I set %I = ', '$DB', split_part(c, '=', 1))
                else format('alter role %I in database %I set %I = ', r.rolname, '$DB', split_part(c, '=', 1)) end
        || case when split_part(c, '=', 1) = 'search_path' then substr(c, strpos(c, '=') + 1) else quote_literal(substr(c, strpos(c, '=') + 1)) end || ';'
    from pg_db_role_setting s join pg_database d on d.oid = s.setdatabase left join pg_roles r on r.oid = s.setrole, unnest(s.setconfig) c
    where d.datname = '$TPL'" | $P -d postgres
  echo "стенд $DB готов (копия $TPL)"
  exit 0
fi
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
  # This stand represents the already-published site; the real migration only stages the edition.
  if [[ "$f" == *_gimmi_final_document_revisions.sql ]]; then $P -d "$DB" -c "select gimmi_v157_private.publish_final_document_revisions()" >/dev/null; fi
done
if [[ $PURE_DONE == 0 ]]; then pure; fi
# Аудит 164.3.117, п. 780: прямой выбор продавца на сайте закрыт (путь один — через сводку). Тестам, которым нужна просто готовая
# сделка, — короткий путь под своим именем; в рабочей базе этой функции нет.
$P -d $DB -f supabase/tests/ci/stand-tools.sql >/dev/null
echo "стенд $DB готов"
