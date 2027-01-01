#!/bin/bash
# ГИММИ (DEV-004): проверки с часами, сдвинутыми на заданный момент по Екатеринбургу. База, node и браузер видят одно «сейчас».
#   scripts/ci/clock-stand-v164.sh "12-31 23:30" scripts/ci/run-tests-v151.sh db
#   scripts/ci/clock-stand-v164.sh "2028-01-19 12:00" node supabase/tests/<тест>
# Момент без года — ближайший будущий. run-tests-v151.sh перед каждым тестом возвращает часы на этот момент
# (stand_clock ниже), поэтому все тесты начинаются в одно и то же время, сколько бы ни шёл весь набор.
# Системные часы машины не трогаем: сдвиг даёт libfaketime (пакет faketime), сервер PostgreSQL — свой, временный.
# Нужны: faketime и серверные программы PostgreSQL (initdb, pg_ctl).
set -euo pipefail
cd "$(dirname "$0")/../.."
MOMENT=${1:?нужен момент: \"ММ-ДД ЧЧ:ММ\" или \"ГГГГ-ММ-ДД ЧЧ:ММ\" по Екатеринбургу}; shift
LIB=$(ls /usr/lib/*/faketime/libfaketime.so.1 2>/dev/null | head -1)
[ -n "$LIB" ] || { echo "нет libfaketime: установи пакет faketime"; exit 2; }
BIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}
at() { TZ=Asia/Yekaterinburg date -d "$1" +%s; }
if [[ "$MOMENT" =~ ^[0-9]{4}- ]]; then STAND_CLOCK=$(at "$MOMENT"); else
  Y=$(TZ=Asia/Yekaterinburg date +%Y); STAND_CLOCK=$(at "$Y-$MOMENT"); [ "$STAND_CLOCK" -gt "$(date +%s)" ] || STAND_CLOCK=$(at "$((Y+1))-$MOMENT")
fi
DIR=$(mktemp -d /tmp/gimmi-clock.XXXXXX); chmod 755 "$DIR"
printf '%+d\n' $((STAND_CLOCK - $(date +%s))) > "$DIR/offset"; chmod 644 "$DIR/offset"
export STAND_CLOCK PGHOST=127.0.0.1 PGPORT=${PGPORT:-54329} PGUSER=postgres TMPDIR="$DIR"
# Сервер базы не запускается от root: на своей машине — от пользователя postgres, в GitHub — от обычного пользователя.
as() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$1"; else bash -c "$1"; fi; }
mkdir "$DIR/db"; [ "$(id -u)" = 0 ] && chown postgres "$DIR/db"
FAKE="LD_PRELOAD=$LIB FAKETIME_TIMESTAMP_FILE=$DIR/offset FAKETIME_CACHE_DURATION=1 FAKETIME_DONT_FAKE_MONOTONIC=1 FAKETIME_DISABLE_SHM=1"
stop() { as "$BIN/pg_ctl -D $DIR/db/pg stop -m immediate >/dev/null 2>&1" || true; rm -rf "$DIR"; }
trap stop EXIT
as "cd $DIR/db && $BIN/initdb -D pg -U postgres -A trust >/dev/null && $FAKE $BIN/pg_ctl -D pg -l log -w -o '-p $PGPORT -c listen_addresses=127.0.0.1 -c unix_socket_directories=$DIR/db -c fsync=off -c max_connections=200 -c wal_level=logical' start >/dev/null" || { cat "$DIR/db/log"; exit 1; }
echo "часы проверок: $(TZ=Asia/Yekaterinburg date -d "@$STAND_CLOCK" '+%Y-%m-%d %H:%M') по Екатеринбургу; в базе $(psql -X -Atd postgres -c "select now() at time zone 'Asia/Yekaterinburg'")"
# Браузер идёт по настоящим часам, а Date в страницах сдвигает clock-browser.cjs.
env $FAKE NODE_OPTIONS="${NODE_OPTIONS:-} --require $(pwd)/supabase/tests/ci/clock-browser.cjs" "$@"
