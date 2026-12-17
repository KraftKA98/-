#!/bin/bash
# ГИММИ 157.4.0 (CL2-DB-01): пробное восстановление копии базы в чистый PostgreSQL и сверка с рабочей базой.
#   SRC_DB=<строка подключения к рабочей базе> PGHOST=… PGUSER=… scripts/backup-restore-check-v157.sh dump.sql
# Сверяется: число таблиц public, число функций public, сколько из них может вызвать гость (anon) и вошедший
# (authenticated). Число строк не сверяется: между копией и сверкой появляются новые записи. Совпадение прав доступа — главное: копия без прав открыла бы закрытые функции.
# Печатает строку-итог и завершается с ошибкой при расхождении.
set -euo pipefail
DUMP=$(realpath "${1:?укажите файл копии}")
cd "$(dirname "$0")/.."
TARGET=${RESTORE_DB:-gimmi_restore_check}
psql -X -q -d postgres -c "drop database if exists $TARGET" -c "create database $TARGET"
psql -X -q -d "$TARGET" -f supabase/tests/ci/bootstrap.sql >/dev/null 2>&1
# Ошибки ожидаемы: заглушки Supabase уже созданы, расширений pg_cron/pg_net/vault в чистом PostgreSQL нет.
LOG=$(mktemp)
psql -X -q -d "$TARGET" -f "$DUMP" > "$LOG" 2>&1 || true
Q="select (select count(*) from pg_tables where schemaname = 'public') || ' ' ||
  (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace) || ' ' ||
  (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')) || ' ' ||
  (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute'))"
SRC=$(psql -X -At "$SRC_DB" -c "$Q")
DST=$(psql -X -At -d "$TARGET" -c "$Q")
echo "рабочая база: $SRC"
echo "восстановлено: $DST   (таблицы, функции, доступны гостю, доступны вошедшему)"
echo "ошибок при восстановлении: $(grep -c ERROR "$LOG" || true)"
psql -X -q -d postgres -c "drop database if exists $TARGET"
if [ "$SRC" != "$DST" ]; then echo "::error::Восстановленная копия не совпадает с рабочей базой"; exit 1; fi
echo "RESTORE_NOTE=таблицы, функции, доступны гостю, доступны вошедшему: $DST" >> "${GITHUB_ENV:-/dev/null}"
