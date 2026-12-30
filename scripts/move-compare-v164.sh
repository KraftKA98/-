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
"$root/move-manifest-v164.sh" "$1" "$source_files" > "$tmp/source"
"$root/move-manifest-v164.sh" "$2" "$target_files" > "$tmp/target"
# В итогах только количество проверенных объектов, не данные строк.
summary() { awk -F'|' '{count[$1]++} END {for (k in count) print k "=" count[k]}' "$1" | sort | awk '{printf "%s%s", NR>1?", ":"",$0} END {print ""}'; }
printf 'Сверено (источник): %s\n' "$(summary "$tmp/source")"
printf 'Сверено (цель): %s\n' "$(summary "$tmp/target")"
if ! cmp -s "$tmp/source" "$tmp/target"; then
  # Only component names/hashes, never raw values or data. No logs containing secrets.
  diff -u "$tmp/source" "$tmp/target" | sed -E 's/\|[a-f0-9]{64}$/|[hash]/' >&2 || true
  echo 'FAIL: migration manifests differ; cutover prohibited' >&2
  echo 'Сверка не пройдена: отличаются перечисленные объекты. Переезд запрещён.' >&2
  exit 1
fi
echo 'OK: migration manifests match'
echo 'Сверка пройдена: все объекты совпадают.'
