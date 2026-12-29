#!/usr/bin/env bash
# Run from a trusted backup runner with .pgpass, rclone and an offline recovery key.
set -euo pipefail
umask 077
: "${PGDATABASE:?}" "${GIMMI_RECIPIENT:?}" "${GIMMI_STORAGE:?}" "${GIMMI_VAULT:?}" "${GIMMI_HISTORY:?}"
[[ $GIMMI_STORAGE != "$GIMMI_VAULT" && $GIMMI_RECIPIENT =~ ^[0-9A-Fa-f]{40}$ ]]
exec 8>"$GIMMI_HISTORY.lock"
flock -n 8 || exit 75
name=gimmi-$(date -u +%Y%m%dT%H%M%SZ)
trap 'echo "$name FAILED" >> "$GIMMI_HISTORY"; echo "GIMMI backup failed" >&2' ERR
# Only encrypted traffic is written to the target. No data files in the checkout.
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
seal() { gpg --batch --trust-model always --recipient "$GIMMI_RECIPIENT" --output "$tmp/$1.gpg" --encrypt; }
pg_dump --no-password -Fc --exclude-schema=vault --exclude-schema=net | seal postgres.dump
pg_dumpall --no-password --roles-only --no-role-passwords | seal roles.sql
"$(dirname "$0")/role-settings-v164.sh" sql "$PGDATABASE" | seal role-settings.sql
git archive HEAD | seal source.tar
rclone lsjson -R --files-only "$GIMMI_STORAGE" | seal objects.json
# "crypt" remote encrypts file contents and names using an independent key.
[[ "$GIMMI_VAULT" == gimmi-crypt:* && "$(rclone config show gimmi-crypt | awk '/^type = /{print $3;exit}')" == crypt ]]
rclone copy "$GIMMI_STORAGE" "$GIMMI_VAULT/$name/files" --immutable
rclone check "$GIMMI_STORAGE" "$GIMMI_VAULT/$name/files" --download
(cd "$tmp"; sha256sum *.gpg > SHA256SUMS)
rclone copy "$tmp" "$GIMMI_VAULT/$name/meta" --immutable
rclone check "$tmp" "$GIMMI_VAULT/$name/meta" --download
echo "$name VERIFIED" >> "$GIMMI_HISTORY"
