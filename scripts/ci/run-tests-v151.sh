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
DB=${STAND_DB:-gimi_ci}
FAILED=()
step() { local name=$1; shift; echo "::group::$name"; if "$@"; then echo "ok: $name"; else echo "FAIL: $name"; FAILED+=("$name"); fi; echo "::endgroup::"; }

unit() {
  # Существующие тесты без сети и базы + все новые *_v151_test.mjs
  for t in alice_v146_test.mjs corp_v145_test.mjs money_v121_test.mjs payments_v144_test.mjs photo_auth_v147_client_test.mjs \
           photo_auth_v147_test.mjs push_v138_test.mjs shops_v148_test.mjs sms_hook_v114_test.mjs \
           security_v133_edge.mjs security_v133_client.cjs security_v133_db.cjs $(cd supabase/tests && ls *_v15[1-9]_test.mjs 2>/dev/null); do
    step "unit $t" node supabase/tests/$t
  done
}
db() {
  step "тестовая база $DB" supabase/tests/ci/make-stand.sh "$DB" || return
  # Каждый SQL-тест и каждый node-тест с базой (*_v151_dbtest.mjs) — на чистой базе, чтобы тесты не влияли друг на друга.
  for t in $(ls supabase/tests/*_v15[1-9]_test.sql 2>/dev/null); do
    supabase/tests/ci/make-stand.sh "$DB" >/dev/null || { FAILED+=("стенд для $(basename $t)"); continue; }
    step "sql $(basename $t)" psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$t"
  done
  for t in roles_v116_test.mjs $(cd supabase/tests && ls *_v15[1-9]_dbtest.mjs 2>/dev/null); do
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
  supabase/tests/ci/make-stand.sh "$DB" >/dev/null || return 1
  env STAND_DB="$DB" STAND_PORT=$port PORT=$port "$@" node supabase/tests/$t "${SHOTS_DIR:-}"; }
browser_retry() { local t=$1 port=$2; shift 2
  browser_once "$t" "$port" "$@" && return 0
  echo "повтор: $t"; browser_once "$t" "$((port+500))" "$@" || return 1
  FLAKY+=("$t"); echo "$t" >> flaky-tests.txt; }
browser() {
  local port=8790
  : > flaky-tests.txt
  for t in core_v151_browser.cjs $(cd supabase/tests && ls *_v15[1-9]_browser.cjs 2>/dev/null | grep -v '^core_v151'); do
    port=$((port+1))
    # Каждый тест — на чистой базе, чтобы тесты не влияли друг на друга.
    step "browser $t" browser_retry "$t" $port
  done
  # ГИММИ 156 (AUD-009): политика безопасности содержимого в строгом режиме — вход, фото, чат, «Идём вместе».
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
