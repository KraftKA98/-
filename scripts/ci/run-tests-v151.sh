#!/bin/bash
# ГИММИ 151 (CL-056): единый запуск обязательных проверок — локально и в GitHub Actions.
#   scripts/ci/run-tests-v151.sh unit      — модульные тесты node (без сети и базы)
#   scripts/ci/run-tests-v151.sh db        — тестовая база (снимок структуры + миграции) и SQL-тесты прав и логики
#   scripts/ci/run-tests-v151.sh browser   — сквозные браузерные тесты на изолированном стенде (локальная база, без рабочего проекта)
#   scripts/ci/run-tests-v151.sh all
# Нужны: node 22, psql и PostgreSQL на PGHOST:PGPORT (по умолчанию 127.0.0.1:54329, пользователь postgres), Playwright.
set -uo pipefail
cd "$(dirname "$0")/../.."
export PGHOST=${PGHOST:-127.0.0.1} PGPORT=${PGPORT:-54329} PGUSER=${PGUSER:-postgres}
DB=${STAND_DB:-gimi_ci} SHARD=${SHARD:-}
FAILED=()
list() { node scripts/ci/tests-manifest-v157.mjs list "$1"; }
# DEV-004: набор идёт со сдвинутыми часами (clock-stand-v164.sh) — каждый тест начинается в один и тот же момент STAND_CLOCK.
stand_clock() { [ -n "${STAND_CLOCK:-}" ] || return 0; printf '%+d\n' $((STAND_CLOCK - $(env -u LD_PRELOAD date +%s))) > "$FAKETIME_TIMESTAMP_FILE"; sleep 1.1; }
step() { local name=$1; shift; stand_clock; echo "::group::$name"; if "$@"; then echo "ok: $name"; else echo "FAIL: $name"; FAILED+=("$name"); fi; echo "::endgroup::"; }

# 164.3.92 (аудит, п. 092): собранных файлов в репозитории нет — тесты всегда идут на свежей сборке.
site() { step "сборка сайта" node build.mjs; }
unit() {
  site
  # Существующие тесты без сети и базы + все новые *_v151_test.mjs
  # ГИММИ 157 (CL2-FIX-04): списки тестов — из манифеста supabase/tests/tests.json (маска *_v15x_* ломалась на версии 160).
  step "манифест тестов" node scripts/ci/tests-manifest-v157.mjs check
  step "ожидания по времени только вниз" node scripts/ci/tests-manifest-v157.mjs waits
  for t in $(list ci_unit); do
    step "unit $t" node supabase/tests/$t
  done
}
db() {
  step "тестовая база $DB" supabase/tests/ci/make-stand.sh "$DB" || return
  # Каждый SQL-тест и каждый node-тест с базой (*_v151_dbtest.mjs) — на чистой базе, чтобы тесты не влияли друг на друга.
  for t in $(list ci_db_sql | sed 's#^#supabase/tests/#'); do
    supabase/tests/ci/make-stand.sh "$DB" >/dev/null || { FAILED+=("стенд для $(basename $t)"); continue; }
    step "sql $(basename $t)" psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$t"
  done
  for t in $(list ci_db_node); do
    supabase/tests/ci/make-stand.sh "$DB" >/dev/null || { FAILED+=("стенд для $t"); continue; }
    step "db $t" env STAND_DB="$DB" node supabase/tests/$t
  done
  # ГИММИ 156 (AUD-009): права на проверку фото (тест возвращает число непройденных проверок).
  supabase/tests/ci/make-stand.sh "$DB" >/dev/null || FAILED+=("стенд для photo_auth_v147_rls.sql")
  step "sql photo_auth_v147_rls.sql" bash -c "psql -X -q -At -F'|' -v ON_ERROR_STOP=1 -d '$DB' -f supabase/tests/photo_auth_v147_rls.sql | grep -E '^[0-9]+[|][0-9]+[|]' | { read -r line; echo \"итог: \$line\"; [[ \$line == 0'|'* ]]; }"
}
FLAKY=()
# ГИММИ 156 (AUD-023): браузерный тест, упавший один раз, запускается повторно на чистой базе.
# Прошёл со второй попытки — тест считается пройденным, но попадает в отчёт о нестабильных (flaky-tests.txt).
browser_once() { local t=$1 port=$2; shift 2
  stand_clock
  supabase/tests/ci/make-stand.sh "$DB" >/dev/null || return 1
  env STAND_DB="$DB" STAND_PORT=$port PORT=$port "$@" node supabase/tests/$t "${SHOTS_DIR:-}"; }
browser_retry() { local t=$1 port=$2; shift 2
  browser_once "$t" "$port" "$@" && return 0
  echo "повтор: $t"; browser_once "$t" "$((port+500))" "$@" || return 1
  FLAKY+=("$t"); echo "$t" >> flaky-tests.txt; }
browser() {
  # SHARD=<часть>/<всего> — только каждый N-й тест списка (в GitHub части идут одновременно); без SHARD — весь список.
  local port=8790 n=0 part=${SHARD%%/*} parts=${SHARD##*/}
  : "${part:=1}" "${parts:=1}"
  site
  : > flaky-tests.txt
  for t in $(list ci_browser); do
    port=$((port+1)) n=$((n+1))
    [ $(( (n-1) % parts + 1 )) -eq "$part" ] || continue
    # Каждый тест — на чистой базе, чтобы тесты не влияли друг на друга.
    step "browser $t" browser_retry "$t" $port
  done
  # ГИММИ 156 (AUD-009): политика безопасности содержимого в строгом режиме — вход, фото, чат, «Идём вместе».
  [ "$part" -eq "$parts" ] &&
  step "browser csp_v116_browser.cjs (CSP enforce)" browser_retry csp_v116_browser.cjs 8161 STAND_CSP=enforce
  if [ ${#FLAKY[@]} -gt 0 ]; then echo; echo "Нестабильные тесты (прошли со второй попытки):"; printf ' - %s\n' "${FLAKY[@]}"; fi
}
case "${1:-all}" in
  unit) unit ;; db) db ;; browser) browser ;;
  all) unit; db; browser ;;
  *) echo "неизвестный набор: $1"; exit 2 ;;
esac
if [ ${#FAILED[@]} -gt 0 ]; then echo; echo "Не пройдено (${#FAILED[@]}):"; printf ' - %s\n' "${FAILED[@]}"; exit 1; fi
echo "Все проверки набора «${1:-all}» пройдены"
