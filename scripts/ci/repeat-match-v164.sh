#!/bin/bash
# П. 975: один независимый повтор ONLY=3 на настоящем браузере Playwright.
# В CI матрица из десяти отдельных runner, каждый с новым PostgreSQL 17.
# Никаких повторов при ошибке: даже таймаут — ненулевой результат, лог сохраняется.
set -uo pipefail
cd "$(dirname "$0")/../.."
n=${1:-}
[[ $n =~ ^([1-9]|10)$ ]] || { echo 'Укажите номер повтора от 1 до 10' >&2; exit 2; }
export PGHOST=${PGHOST:-127.0.0.1} PGPORT=54329 PGUSER=postgres
[[ "$PGHOST" = 127.0.0.1 || "$PGHOST" = localhost ]] || { echo 'Допустим только локальный PostgreSQL стенда' >&2; exit 2; }
# Не наследуем локальные подмены браузера. Берём установленный CI Chromium Playwright.
unset NODE_OPTIONS NODE_PATH MODE ONLY STAND_DB
out="audit975-results"
mkdir -p "$out" || exit 1
log="$out/repeat-$n.log"
result="$out/repeat-$n.tsv"
db="gimi_975_repeat_$n"
started=$(date -u +%FT%TZ)
stage=chromium
rc=0
{
  echo "Повтор $n из 10: независимый стенд PostgreSQL 17 и штатный Chromium Playwright"
  if node -e 'const fs=require("node:fs"), {chromium}=require("playwright"); if(!fs.existsSync(chromium.executablePath()))process.exit(1); console.log("Chromium:", chromium.executablePath())'; then
    stage=build
    if node build.mjs; then
      stage=stand
      if STAND_FRESH=1 supabase/tests/ci/make-stand.sh "$db"; then
        stage=feature
        # ONLY=3 — ровно существующий сценарий объединения похожих желаний,
        # режим телефона, как в CI. Никаких изменений таймаутов и проверок внутри теста.
        if timeout --signal=TERM --kill-after=10s 12m env STAND_DB="$db" PORT="$((18100+n))" ONLY=3 \
          STAND_SUPABASE_JS="$PWD/vendor/supabase-js-2.119.2.js" node supabase/tests/features_v117_browser.cjs; then
          rc=0
        else
          rc=$?
        fi
      else
        rc=$?
      fi
    else
      rc=$?
    fi
  else
    rc=$?
  fi
  printf 'Повтор %s: этап=%s код=%s\n' "$n" "$stage" "$rc"
  printf 'repeat\tstage\texit\tstart_utc\tfinish_utc\n%s\t%s\t%s\t%s\t%s\n' "$n" "$stage" "$rc" "$started" "$(date -u +%FT%TZ)" > "$result"
  exit "$rc"
} 2>&1 | tee "$log"
codes=("${PIPESTATUS[@]}")
rc=${codes[0]}
# Успех без итоговой строки/целевой проверки или без сохранённого лога не считается прогоном.
if (( codes[1] != 0 )) || { (( rc == 0 )) && { ! grep -Eq '^Итого: [1-9][0-9]* пройдено, 0 не пройдено$' "$log" || ! grep -Fq 'после заполнения желания показаны подходящая группа и похожее желание' "$log"; }; }; then
  rc=1
  printf 'repeat\tstage\texit\tstart_utc\tfinish_utc\n%s\treport\t%s\t%s\t%s\n' "$n" "$rc" "$started" "$(date -u +%FT%TZ)" > "$result"
  echo 'Нет достоверного полного отчёта повтора' >&2
fi
exit "$rc"
