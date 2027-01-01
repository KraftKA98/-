#!/bin/bash
# OPS-001: проверка настроек копирования понятными словами: чего не хватает, где это взять и куда вставить.
# Значений не печатает. Сводка видна на странице запуска (GitHub → Actions → запуск).
set -euo pipefail
out=${GITHUB_STEP_SUMMARY:-/dev/null}
missing=''; files=''; second=''
need() { # имя, значение, где взять, в какой список
  [ -z "$2" ] || return 0
  printf -v "$4" '%s %s' "${!4}" "$1"
  echo "- **$1** — $3" >> "$tmp"
}
tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT
need SUPABASE_DB_URL "${DB:-}" 'Supabase → кнопка Connect вверху → Session pooler → скопировать строку и заменить [YOUR-PASSWORD] на пароль базы' missing
need BACKUP_PASSPHRASE "${PASS:-}" 'придумать пароль от 20 знаков и сохранить отдельно: без него копию не открыть' missing
need SUPABASE_S3_KEY_ID "${KEY:-}" 'Supabase → Storage → S3 (Configuration) → New access key → Access key ID' files
need SUPABASE_S3_SECRET "${SECRET:-}" 'там же, второе значение; показывается один раз' files
if [ "${SECOND:-}" = 1 ]; then
  need BACKUP_SECOND_ENDPOINT "${SECOND_ENDPOINT:-}" 'адрес второго склада из его кабинета (раздел Variables)' second
  need BACKUP_SECOND_BUCKET "${SECOND_BUCKET:-}" 'имя закрытого раздела на втором складе (раздел Variables)' second
  need BACKUP_SECOND_KEY_ID "${SECOND_KEY:-}" 'ключ второго склада' second
  need BACKUP_SECOND_SECRET "${SECOND_SECRET:-}" 'секрет этого ключа' second
fi
if [ -s "$tmp" ]; then
  { echo '### Чего не хватает для резервной копии'; cat "$tmp"; echo; echo 'Куда вставить: этот репозиторий → Settings → Secrets and variables → Actions → New repository secret. Имя — буква в букву. В чат и в задачи значения не пиши.'; } >> "$out"
fi
if [ -n "$missing" ]; then
  echo "::error::Не заданы:$missing. Настрой Settings → Secrets and variables → Actions — резервная копия НЕ сделана. Где взять — в сводке запуска."; exit 1
fi
bad() { echo "::error::$1"; echo "$1" >> "$out"; exit 1; }
case "$DB" in
  *'[YOUR-PASSWORD]'*) bad 'SUPABASE_DB_URL: вместо [YOUR-PASSWORD] нужно вписать пароль базы (вместе со скобками).' ;;
  *@db.*.supabase.co*) bad 'SUPABASE_DB_URL: это прямой адрес (Direct connection), с GitHub он не открывается. Скопируй строку из раздела Session pooler.' ;;
  *:6543/*) bad 'SUPABASE_DB_URL: это Transaction pooler (порт 6543), копию через него не снять. Скопируй строку из раздела Session pooler (порт 5432).' ;;
esac
[ ${#PASS} -ge 20 ] || bad 'BACKUP_PASSPHRASE короче 20 символов — копия не будет зашифрована надёжно.'
[ -z "$files" ] || echo "::warning::Не заданы:$files. База скопируется, файлы — нет, и запуск будет красным."
[ -z "$second" ] || echo "::warning::Не заданы:$second. Второй склад не получит копию, и запуск будет красным."
