#!/bin/bash
# OPS-008: «паспорт» базы — кластер, время его запуска и имя базы. Одинаковый паспорт у двух строк подключения = одна и та же база.
#   db-identity-v164.sh БАЗА [ИМЯ]   — ИМЯ: паспорт другой базы на том же сервере (её может ещё не быть)
set -euo pipefail
psql "${1:?укажите базу}" -XAt -v ON_ERROR_STOP=1 -v name="${2:-}" <<'SQL'
select (select system_identifier from pg_control_system()) || '|' || extract(epoch from pg_postmaster_start_time()) || '|' || coalesce(nullif(:'name', ''), current_database());
SQL
