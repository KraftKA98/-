#!/bin/bash
# OPS-005: второй склад копий (любое закрытое S3-хранилище). Кладём уже зашифрованные файлы, скачиваем обратно и сверяем суммы.
#   SECOND_ENDPOINT=… SECOND_BUCKET=… SECOND_KEY=… SECOND_SECRET=… scripts/backup-second-v164.sh файл.gpg…
# Ничего не удаляет: срок хранения задаётся в кабинете склада. Незашифрованный файл не отправит.
set -euo pipefail
for name in SECOND_ENDPOINT SECOND_BUCKET SECOND_KEY SECOND_SECRET; do
  [ -n "${!name:-}" ] || { echo "::error::Второй склад включён, но не задано: $name. Копия на второй склад НЕ отправлена."; exit 1; }
done
[[ "$SECOND_ENDPOINT" == https://* ]] || { echo '::error::Адрес второго склада должен начинаться с https://'; exit 1; }
[[ "$SECOND_BUCKET" =~ ^[a-z0-9][a-z0-9.-]{2,62}$ ]] || { echo '::error::Неверное имя раздела второго склада'; exit 1; }
[ $# -gt 0 ] || { echo '::error::Нет файлов для второго склада'; exit 1; }
for f in "$@"; do [[ "$f" == *.gpg && -s "$f" ]] || { echo "::error::Не зашифрованный или пустой файл: $f"; exit 1; }; done
command -v rclone >/dev/null || sudo apt-get install -y -qq rclone
export RCLONE_CONFIG_SECOND_TYPE=s3 RCLONE_CONFIG_SECOND_PROVIDER=Other RCLONE_CONFIG_SECOND_ENDPOINT="$SECOND_ENDPOINT"
export RCLONE_CONFIG_SECOND_ACCESS_KEY_ID="$SECOND_KEY" RCLONE_CONFIG_SECOND_SECRET_ACCESS_KEY="$SECOND_SECRET"
[ -z "${SECOND_REGION:-}" ] || export RCLONE_CONFIG_SECOND_REGION="$SECOND_REGION"
back=$(mktemp -d); trap 'rm -rf "$back"' EXIT
dir="second:$SECOND_BUCKET/gimmi/$(date -u +%Y-%m-%d)-${GITHUB_RUN_ID:-local}"
for f in "$@"; do
  name=$(basename "$f")
  rclone copyto "$f" "$dir/$name" --s3-no-check-bucket
  rclone copyto "$dir/$name" "$back/$name"
  [ "$(sha256sum < "$f")" = "$(sha256sum < "$back/$name")" ] || { echo "::error::На втором складе другая сумма: $name"; exit 1; }
  echo "$name  $(sha256sum "$f" | cut -d' ' -f1)"
done
echo "Второй склад: сверено файлов — $#" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
