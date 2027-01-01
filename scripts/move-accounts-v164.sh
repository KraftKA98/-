#!/bin/bash
# MIG-004: учётные записи между снимком и переключением. В режиме «Идут работы» вход открыт, поэтому пароль, почта, блокировка и
# вход с кодом могут измениться уже после выгрузки.
#   move-accounts-v164.sh sum БАЗА          — одна контрольная сумма всех учётных записей (записать в журнал переезда)
#   move-accounts-v164.sh diff ИСТОЧНИК ЦЕЛЬ — сколько записей разошлось; код 1, если разошлись
#   move-accounts-v164.sh carry ИСТОЧНИК ЦЕЛЬ — довезти только разошедшиеся записи и сверить снова
# Номера аккаунтов печатаются, пароли и почта — никогда. Новых и пропавших людей не довозит: регистрация в окне закрыта,
# значит это ошибка порядка, и разбирает её человек.
set -euo pipefail
umask 077
root=$(dirname "$(realpath "$0")")
source "$root/move-lib-v164.sh"
mode=${1:?sum, diff или carry}; source_db=${2:?укажите базу}
q() { PGOPTIONS='-c timezone=UTC -c datestyle=ISO,MDY' psql "$1" -XqAt -v ON_ERROR_STOP=1 "${@:2}"; }
sums() { # id|отпечаток записи вместе со способами входа и подтверждёнными устройствами
  q "$1" -c "select u.id || '|' || encode(sha256(convert_to(jsonb_build_array(u.v, i.v, f.v)::text, 'UTF8')), 'hex') from
    (select id, $(stable_row auth.users) v from auth.users gimmi_row) u
    left join (select user_id, jsonb_agg($(stable_row auth.identities) order by id::text) v from auth.identities gimmi_row group by 1) i on i.user_id = u.id
    left join (select user_id, jsonb_agg($(stable_row auth.mfa_factors) order by id) v from auth.mfa_factors gimmi_row $(stable_where auth.mfa_factors) group by 1) f on f.user_id = u.id
    order by 1"
}
if [[ $mode == sum ]]; then
  rows=$(sums "$source_db")
  echo "учётных записей $(grep -c . <<< "$rows" || true), контрольная сумма $(sha256sum <<< "$rows" | cut -d' ' -f1)"; exit 0
fi
[[ $mode == diff || $mode == carry ]] || { echo 'Режим: sum, diff или carry' >&2; exit 2; }
target_db=${3:?укажите базу-цель}
[[ "$("$root/db-identity-v164.sh" "$source_db")" != "$("$root/db-identity-v164.sh" "$target_db")" ]] || { echo 'FAIL: источник и цель — одна и та же база' >&2; exit 2; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
check() {
  sums "$source_db" > "$tmp/source"; sums "$target_db" > "$tmp/target"
  LC_ALL=C comm -3 <(cut -d'|' -f1 "$tmp/source" | LC_ALL=C sort) <(cut -d'|' -f1 "$tmp/target" | LC_ALL=C sort) | tr -d '\t' > "$tmp/alone"
  LC_ALL=C comm -23 <(LC_ALL=C sort "$tmp/source") <(LC_ALL=C sort "$tmp/target") | cut -d'|' -f1 > "$tmp/changed"
  if [[ -s "$tmp/alone" ]]; then
    echo "FAIL: есть только в одной из баз: $(paste -sd' ' "$tmp/alone" | cut -c1-1000). Остановись и разберись, когда они появились." >&2; exit 3
  fi
}
check
if [[ ! -s "$tmp/changed" ]]; then echo "OK: учётные записи совпадают ($(wc -l < "$tmp/source" | tr -d ' '))"; exit 0; fi
echo "Разошлись учётные записи: $(wc -l < "$tmp/changed" | tr -d ' ') — $(paste -sd' ' "$tmp/changed" | cut -c1-1000)"
[[ $mode == carry ]] || exit 1
ids=$(sed "s/.*/'&'/" "$tmp/changed" | paste -sd, -)
[[ "$ids" =~ ^[0-9a-f\',-]+$ ]] || { echo 'FAIL: неверный номер аккаунта' >&2; exit 2; }
put() { # таблица, условие, столбцы…  — строки источника идут сразу в цель, на диск не пишутся
  local table=$1 where=$2 cols names sets; shift 2
  names=$(printf "'%s'," "$@"); names=${names%,}
  cols=$(q "$target_db" -c "select string_agg(quote_ident(attname), ',' order by attnum) from pg_attribute where attrelid = '$table'::regclass and attnum > 0 and not attisdropped and attgenerated = '' and attname in ($names, 'created_at', 'updated_at')")
  sets=$(tr ',' '\n' <<< "$cols" | grep -vx id | sed 's/.*/&=excluded.&/' | paste -sd, -)
  echo "create temp table carry(v jsonb) on commit drop;"
  echo "copy carry from stdin;"
  q "$source_db" -c "copy (select to_jsonb(r) from $table r where $where) to stdout"
  echo '\.'
  [[ $table == auth.users ]] || echo "delete from $table t where $where and not exists (select from carry where v->>'id' = t.id::text);"
  echo "insert into $table as t ($cols) select $(sed 's/[^,][^,]*/(r.p).&/g' <<< "$cols") from (select jsonb_populate_record(null::$table, v) p from carry) r on conflict (id) do update set $sets;"
  echo 'drop table carry;'
}
{
  echo 'begin;'
  # Письма, журнал входов и запрет записи на время работ — автоматические действия; при переносе строк они не нужны.
  echo 'set local session_replication_role = replica;'
  put auth.users "id in ($ids)" "${USER_COLS[@]}"
  put auth.identities "user_id in ($ids)" "${IDENTITY_COLS[@]}"
  put auth.mfa_factors "user_id in ($ids) and status::text = 'verified'" "${FACTOR_COLS[@]}"
  echo 'commit;'
} > >(psql "$target_db" -XqAt -v ON_ERROR_STOP=1 > /dev/null)
wait $!
check
[[ ! -s "$tmp/changed" ]] || { echo 'FAIL: после переноса записи всё ещё разные' >&2; exit 1; }
echo 'OK: записи довезены, учётные записи совпадают'
