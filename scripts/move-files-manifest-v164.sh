#!/bin/bash
# Манифест путей и содержимого локального дерева объекта. Не печатаем сами имена/данные.
set -euo pipefail
umask 077
files=${1:?укажите каталог файлов}
[[ -d "$files" ]] || { echo 'FAIL: каталог файлов недоступен' >&2; exit 2; }
# Не пропускаем символические ссылки и другие объекты, которые find -type f не учитывает.
if ! other=$(find "$files" ! -type d ! -type f -printf '.' -quit); then
  echo 'FAIL: не удалось прочитать дерево файлов' >&2; exit 2
fi
[[ -z "$other" ]] || { echo 'FAIL: в дереве файлов есть объект, не являющийся обычным файлом или каталогом' >&2; exit 2; }
printf 'files|count|'; find "$files" -type f -printf '.' | wc -c
printf 'files|sha256|'; (cd "$files"; find . -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum -z) | sha256sum | cut -d' ' -f1
