#!/bin/bash
# Пишет только обобщённый результат. Не выводит секреты, адрес базы, данные и содержимое архивов.
# Вызывается только разрешённым workflow GitHub, локальная проверка использует заглушку gh.
set -euo pipefail
mode=${1:?fail or success}; repo=${GITHUB_REPOSITORY:?repository}
title='ГИММИ: проверь резервное копирование'
# Не полагаемся на поисковый индекс GitHub: читаем открытые задачи, включая только точное название.
numbers=$(gh issue list -R "$repo" --state open --limit 1000 --json number,title |
  jq -r --arg title "$title" '.[] | select(.title==$title) | .number')
if [[ "$mode" == fail ]]; then
  run="${GITHUB_SERVER_URL:?}/$repo/actions/runs/${GITHUB_RUN_ID:?}"
  # В публичной задаче не раскрываем состояние конкретных секретов. Их недостающие имена
  # отдельно видны в диагностике запуска (значения нигде не выводятся).
  body="Запуск резервного копирования требует внимания. Владелец: проверь Settings → Secrets and variables → Actions: SUPABASE_DB_URL (подключение базы), BACKUP_PASSPHRASE (пароль шифрования), SUPABASE_S3_KEY_ID и SUPABASE_S3_SECRET (файлы). Не вставляй значения в задачу или чат. Подробность о шаге — в запуске: $run. После полной успешной копии и проверки задача закроется автоматически."
  n=$(printf '%s\n' "$numbers" | head -1)
  if [[ -n "$n" ]]; then gh issue comment "$n" -R "$repo" -b "$body"
  else gh issue create -R "$repo" -t "$title" -b "$body"; fi
elif [[ "$mode" == success ]]; then
  while IFS= read -r n; do
    [[ -n "$n" ]] || continue
    gh issue close "$n" -R "$repo" -c 'Полная копия базы и файлов и пробное восстановление выполнены успешно.'
  done <<< "$numbers"
else
  echo 'Укажите fail или success' >&2; exit 2
fi
