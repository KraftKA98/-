#!/bin/bash
set -euo pipefail
umask 077
root=$(dirname "$(realpath "$0")")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
[[ $# == 4 ]] || { echo 'Usage: move-compare-v164.sh SOURCE TARGET SOURCE_FILES TARGET_FILES' >&2; exit 2; }
"$root/move-manifest-v164.sh" "$1" "$3" > "$tmp/source"
"$root/move-manifest-v164.sh" "$2" "$4" > "$tmp/target"
if ! cmp -s "$tmp/source" "$tmp/target"; then
  # Only component names/hashes, never raw values or data. No logs containing secrets.
  diff -u "$tmp/source" "$tmp/target" | sed -E 's/\|[a-f0-9]{64}$/|[hash]/' >&2 || true
  echo 'FAIL: migration manifests differ; cutover prohibited' >&2
  exit 1
fi
echo 'OK: migration manifests match'
