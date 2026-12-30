#!/bin/bash
# Ограничение относится к каждой попытке скачивания и установки зависимостей браузеров.
set -euo pipefail
[[ $# -ge 1 ]] || { echo 'Укажите браузеры Playwright' >&2; exit 2; }
for attempt in 1 2; do
  if timeout --signal=TERM --kill-after=10s "${PW_INSTALL_TIMEOUT:-8m}" npx playwright install --with-deps "$@"; then exit 0; fi
  echo "Установка браузеров не прошла, попытка $attempt из 2" >&2
done
exit 1
