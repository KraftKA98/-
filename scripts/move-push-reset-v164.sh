#!/bin/bash
# MIG-003: подписки на уведомления привязаны к прежнему адресу сайта и на новом не работают. После сверки удалить их на ЦЕЛИ.
# На источнике не трогаем: это путь отката. Пара ключей отправителя (VAPID) остаётся — решение записано в docs/move.md.
#   move-push-reset-v164.sh ИСТОЧНИК ЦЕЛЬ
set -euo pipefail
root=$(dirname "$(realpath "$0")"); source_db=${1:?источник}; target_db=${2:?цель}
[[ "$("$root/db-identity-v164.sh" "$source_db")" != "$("$root/db-identity-v164.sh" "$target_db")" ]] || { echo 'FAIL: источник и цель — одна и та же база' >&2; exit 2; }
site() { psql "$1" -XqAt -v ON_ERROR_STOP=1 -c 'select gimmi_runtime.site_url()'; }
[[ "$(site "$source_db")" != "$(site "$target_db")" ]] || { echo 'FAIL: на цели записан прежний адрес сайта. Сначала задай новый (docs/runtime-addresses.md)' >&2; exit 2; }
psql "$target_db" -XqAt -v ON_ERROR_STOP=1 <<'SQL'
begin;
-- Запись на время работ закрыта триггерами; эта правка — часть переезда.
set local session_replication_role = replica;
with gone as (delete from gimi_private.push_subscriptions_v67 returning 1) select 'Удалено подписок прежнего адреса: ' || count(*) from gone;
commit;
SQL
