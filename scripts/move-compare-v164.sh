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
if ! cmp -s "$tmp/source" "$tmp/target"; then
  # Only component names/hashes, never raw values or data. No logs containing secrets.
  diff -u "$tmp/source" "$tmp/target" | sed -E 's/\|[a-f0-9]{64}$/|[hash]/' >&2 || true
  echo 'FAIL: migration manifests differ; cutover prohibited' >&2
  echo 'Сверка не пройдена: отличаются перечисленные объекты. Переезд запрещён.' >&2
  exit 1
fi
echo 'OK: migration manifests match'
echo 'Сверка пройдена: все объекты совпадают.'
