#!/bin/bash
set -euo pipefail
umask 077
root=$(dirname "$(realpath "$0")")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
[[ $# == 4 ]] || { echo 'Usage: move-compare-v164.sh SOURCE TARGET SOURCE_FILES TARGET_FILES' >&2; exit 2; }
# Сверка каталога с самим собой (в том числе через ссылку или вложенную папку) ничего не доказывает.
[[ -d "$3" && -d "$4" ]] || { echo 'FAIL: оба каталога файлов должны существовать' >&2; exit 2; }
source_files=$(realpath -e -- "$3")
target_files=$(realpath -e -- "$4")
if [[ "$source_files" == / || "$target_files" == / || "$source_files" -ef "$target_files" || "$target_files/" == "$source_files/"* || "$source_files/" == "$target_files/"* ]]; then
  echo 'FAIL: требуются два независимых непересекающихся дерева файлов' >&2
  exit 2
fi
# OPS-008: база, сверенная сама с собой, тоже ничего не доказывает — даже если строки подключения разные.
if [[ "$("$root/db-identity-v164.sh" "$1")" == "$("$root/db-identity-v164.sh" "$2")" ]]; then
  echo 'FAIL: источник и цель — одна и та же база' >&2
  exit 2
fi
"$root/move-manifest-v164.sh" "$1" "$source_files" > "$tmp/source"
"$root/move-manifest-v164.sh" "$2" "$target_files" > "$tmp/target"
# В итогах только количество проверенных объектов, не данные строк. DEV-007: пустой итог — ошибка, а не «сверено».
summary() { cut -d'|' -f1 "$1" | LC_ALL=C sort | uniq -c | awk '{ line = line (NR > 1 ? ", " : "") $2 "=" $1 } END { print line }'; }
for side in source target; do
  line=$(summary "$tmp/$side")
  [[ "$line" == *=* ]] || { echo 'FAIL: итог сверки пуст' >&2; exit 2; }
  if [[ $side == source ]]; then echo "Сверено (источник): $line"; else echo "Сверено (цель): $line"; fi
done
# MIG-005: часть 1 — данные и права ГИММИ (отличий быть не должно), часть 2 — служебное окружение площадки: отличия сверяются
# с подписанным списком MOVE_EXPECTED (строки «-вид|имя|отпечаток» — было, «+…» — стало). Без списка любое отличие — отказ.
# К части 1 относится всё, что нельзя уверенно назвать служебным.
part() { # номер части, файл
  awk -F'|' -v want="$1" '
    BEGIN {
      n = split("auth storage realtime cron extensions graphql graphql_public pgbouncer supabase_functions supabase_migrations pgsodium pgsodium_masks pgmq", list, " ")
      for (i = 1; i <= n; i++) service[list[i]] = 1
      n = split("anon authenticated service_role authenticator", list, " ")
      for (i = 1; i <= n; i++) ours[list[i]] = 1
    }
    {
      schema = $2; sub(/[.].*$/, "", schema); role = $2; sub(/:.*$/, "", role); part = 1
      if ($1 == "extension" || $1 == "event-trigger" || $1 == "membership" || $1 == "service-trigger") part = 2
      else if ($1 == "role") part = ($2 in ours) ? 1 : 2
      else if ($1 == "setting") part = (role in ours || $2 == "*:database:search_path") ? 1 : 2
      else if ($1 == "default-acl") { split($2, acl, ":"); if (acl[2] in service) part = 2 }
      else if ($1 == "policy" || $1 == "trigger" || $1 ~ /^publication/ || $1 == "schedule" || $1 == "files") part = 1
      else if (($1 == "rows" || $1 == "count") && $2 ~ /^(auth[.](users|identities|mfa_factors)|storage[.](buckets|objects))$/) part = 1
      else if (schema in service) part = 2
      if (part == want) print
    }' "$2"
}
differ() { # номер части → строки «-…» и «+…»
  diff <(part "$1" "$tmp/source" | LC_ALL=C sort) <(part "$1" "$tmp/target" | LC_ALL=C sort) | sed -nE 's/^< /-/p; s/^> /+/p' || true
}
hide() { sed -E 's/\|[a-f0-9]{64}$/|[hash]/; s/^(.(count)\|.*)\|[0-9]+$/\1|[число]/' "$1" >&2; }
differ 1 > "$tmp/ours"; differ 2 > "$tmp/platform"
echo "Часть 1 — данные и права ГИММИ: отличий $(wc -l < "$tmp/ours" | tr -d ' ')"
: > "$tmp/known"
if [[ -n "${MOVE_EXPECTED:-}" ]]; then
  grep -Eq '^# Подписал: .{3,}, [0-9]{4}-[0-9]{2}-[0-9]{2}$' "$MOVE_EXPECTED" || { echo 'FAIL: список ожидаемых отличий не подписан: нужна строка «# Подписал: имя, ГГГГ-ММ-ДД»' >&2; exit 2; }
  grep '^[-+]' "$MOVE_EXPECTED" | LC_ALL=C sort -u > "$tmp/known" || true
  echo "Список ожидаемых отличий: $(grep '^# Подписал: ' "$MOVE_EXPECTED" | head -n 1 | cut -c3-), строк $(wc -l < "$tmp/known" | tr -d ' '), sha256 $(sha256sum "$MOVE_EXPECTED" | cut -d' ' -f1)"
fi
LC_ALL=C sort -u "$tmp/platform" | LC_ALL=C comm -23 - "$tmp/known" > "$tmp/unexpected"
echo "Часть 2 — служебное окружение площадки: отличий $(wc -l < "$tmp/platform" | tr -d ' '), из них вне списка $(wc -l < "$tmp/unexpected" | tr -d ' ')"
# Черновик списка — для разбора на репетиции. Подпись человек ставит сам, после разбора каждой строки.
if [[ -n "${MOVE_EXPECTED_DRAFT:-}" ]]; then
  [[ ! -e "$MOVE_EXPECTED_DRAFT" ]] || { echo 'FAIL: файл черновика уже есть' >&2; exit 2; }
  { echo '# Ожидаемые отличия площадки. Разбери каждую строку и впиши имя и дату:'; echo '# Подписал: '; cat "$tmp/platform"; } > "$MOVE_EXPECTED_DRAFT"
fi
if [[ -s "$tmp/ours" || -s "$tmp/unexpected" ]]; then
  # Only component names, never raw values or data. No logs containing secrets.
  hide "$tmp/ours"; hide "$tmp/unexpected"
  echo 'FAIL: migration manifests differ; cutover prohibited' >&2
  echo 'Сверка не пройдена: отличаются перечисленные объекты. Переезд запрещён.' >&2
  exit 1
fi
if [[ -s "$tmp/platform" ]]; then echo 'OK: данные и права ГИММИ совпадают; отличия площадки — только из подписанного списка'
else echo 'OK: migration manifests match'; fi
echo 'Сверка пройдена: все объекты совпадают.'
