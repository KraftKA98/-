#!/bin/bash
# MIG-010: запасной способ снять режим «Идут работы», если войти владельцем на новом сайте не получается.
#   move-unlock-v164.sh БАЗА 'Первая подпись' 'Вторая подпись'
# Это точка невозврата: первая же запись на новом сервере делает простой откат невозможным. Поэтому решают двое — владелец и
# проверяющий, — а строка итога идёт в журнал переезда. Выполняется та же функция, что и по кнопке в CONTROL: она включает
# фоновые задачи и оставляет запись закрытой, если какую-то задачу включить не удалось.
set -euo pipefail
db=${1:?база}; first=${2:?первая подпись}; second=${3:?вторая подпись}
plain() { sed -E 's/[[:space:]]+/ /g; s/^ | $//g' <<< "$1" | sed 's/.*/\L&/'; }
[[ "$(plain "$first")" != "$(plain "$second")" && ${#first} -ge 3 && ${#second} -ge 3 ]] || { echo 'FAIL: нужны подписи двух разных людей' >&2; exit 2; }
owner=$(psql "$db" -XqAt -v ON_ERROR_STOP=1 -c 'select user_id from public.hochu_owners o join auth.users u on u.id = o.user_id order by 1 limit 1')
[[ "$owner" =~ ^[0-9a-f-]{36}$ ]] || { echo 'FAIL: в базе нет владельца — режим работ не снят' >&2; exit 2; }
result=$(psql "$db" -XqAt -v ON_ERROR_STOP=1 -v owner="$owner" <<'SQL'
begin;
select set_config('request.jwt.claims', json_build_object('sub', :'owner', 'role', 'authenticated', 'aal', 'aal2')::text, true) is null;
select public.gimmi_maintenance_admin(false, null);
commit;
SQL
)
grep -q '"enabled": false' <<< "$result" || { echo "FAIL: режим работ остался включён: $(tail -n 1 <<< "$result")" >&2; exit 1; }
echo "$(date -u '+%Y-%m-%d %H:%M UTC') режим работ снят командой; подписи: $first, $second; база $(psql "$db" -XqAt -c 'select current_database()')"
