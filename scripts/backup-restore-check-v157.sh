#!/bin/bash
# ГИММИ 157.4.0 (CL2-DB-01): пробное восстановление копии базы в чистый PostgreSQL и сверка с рабочей базой.
#   SRC_DB=<строка подключения к рабочей базе> PGHOST=… PGUSER=… scripts/backup-restore-check-v157.sh dump.sql role-settings.sql
# Новый аудит, п. 524: раньше сверялись четыре числа (таблицы и функции public и кому они доступны) — копия без единой
# записи и без правил доступа проходила. Теперь проверка падает, если:
#   1) восстановление оборвалось или дало ошибку в разделах сайта (кроме ожидаемой «уже существует»);
#   2) не совпало точно: число таблиц, таблиц с защитой строк, правил доступа, автоматических действий (триггеров),
#      функций и прав гостя и вошедшего — по всем разделам сайта;
#   3) в копии меньше людей, желаний, предложений, сделок или сообщений, чем было в рабочей базе до начала копирования.
#      Записи моложе RESTORE_FRESH_MINUTES (по умолчанию 60: вся задача копирования идёт не дольше 45 минут) не сверяются —
#      они могли появиться уже после копии. Это и есть допуск на новые записи; удалённые после копии сверке не мешают.
# «Разделы сайта» — все схемы, кроме системных и служебных схем Supabase: в проверочном PostgreSQL вместо Supabase стоят
# заглушки (supabase/tests/ci/bootstrap.sql), поэтому ошибки в служебных схемах и расширениях ожидаемы и только печатаются.
# Правила доступа и триггеры сайта на служебных таблицах (storage.objects, realtime.messages, auth.users) сверяются тоже.
# OPS-008: сверяются и настройки уровня базы; если задан ROWS_FILE (раз в неделю) — каждая строка каждой таблицы сайта.
# Итог пишется в RESTORE_NOTE (журнал копий, CONTROL → Резервные копии) и при успехе, и при провале.
set -euo pipefail
DUMP=$(realpath "${1:?укажите файл копии}")
SETTINGS=$(realpath "${2:?укажите отдельный файл настроек ролей}")
cd "$(dirname "$0")/.."
TARGET=${RESTORE_DB:-gimmi_restore_check}
FRESH=${RESTORE_FRESH_MINUTES:-60}
[[ "$FRESH" =~ ^[0-9]+$ ]] || { echo "RESTORE_FRESH_MINUTES — целое число минут"; exit 2; }
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
PROBLEMS=()
problem() { PROBLEMS+=("$1"); echo "::error::$1"; }

# Служебные схемы Supabase и расширений: в копии они есть, но в проверочной базе вместо них заглушки.
SERVICE=$(scripts/backup-rows-v164.sh --service)
# Таблицы, по которым сверяется число записей: «имя|таблица|столбец времени создания».
ROW_TABLES=('люди|auth.users|created_at' 'профили|public.profiles|created_at' 'желания|public.requests|created_at'
  'предложения|public.offers|created_at' 'сделки|public.deals|selected_at' 'сообщения|public.messages|created_at'
  'личные сообщения|public.hochu_direct_messages_v237|created_at')

# Проверочная база создаётся заново: если SRC_DB указывает на неё же, рабочая база была бы удалена, а сверка ничего не доказала.
if [ "$(scripts/db-identity-v164.sh "$SRC_DB")" = "$(scripts/db-identity-v164.sh "dbname=postgres" "$TARGET")" ]; then
  echo "::error::Источник и проверочная база — одна и та же база. Проверка остановлена, ничего не удалено."; exit 2
fi
psql -X -q -d postgres -c "drop database if exists $TARGET" -c "create database $TARGET" 2>/dev/null
psql -X -q -d "$TARGET" -f supabase/tests/ci/bootstrap.sql >/dev/null 2>&1

# 1. Восстановление. Код psql: 0 — файл выполнен до конца (ошибки отдельных команд — в журнале), иначе — обрыв.
LOG="$WORK/restore.log"
CODE=0
psql -X -q -d "$TARGET" -f "$DUMP" > "$LOG" 2>&1 || CODE=$?
[ "$CODE" -eq 0 ] || problem "восстановление оборвалось (код psql $CODE): $(tail -n 1 "$LOG" | cut -c1-200)"

# Настройки PostgREST pg_dump не сохраняет: отсутствие или подмена должны провалить проверку.
if ! psql -X -q -v ON_ERROR_STOP=1 -d "$TARGET" -f "$SETTINGS" > "$WORK/settings.log" 2>&1; then
  problem "не удалось восстановить настройки ролей"
fi
scripts/role-settings-v164.sh sql "$SRC_DB" > "$WORK/src-settings-sql"
if ! cmp -s "$WORK/src-settings-sql" "$SETTINGS"; then problem "файл настроек ролей не совпадает с источником"; fi
scripts/role-settings-v164.sh manifest "$SRC_DB" > "$WORK/src-settings"
scripts/role-settings-v164.sh manifest "$TARGET" > "$WORK/dst-settings"
if ! cmp -s "$WORK/src-settings" "$WORK/dst-settings"; then
  # Значений не печатаем: только какая настройка разошлась.
  problem "настройки ролей PostgREST или базы не совпадают: $(diff "$WORK/src-settings" "$WORK/dst-settings" | sed -nE 's/^[<>] \["([^"]*)", "([^"]*)", "([^"]*)".*/\1 \3/p' | sort -u | paste -sd, - | cut -c1-200)"
fi
# Остальные настройки могут быть секретными — в копию не кладём, но называем, чтобы при восстановлении о них не забыли.
OTHER=$(scripts/role-settings-v164.sh other "$SRC_DB")
[ -z "$OTHER" ] || echo "::warning::Настройки, которых нет в копии (восстановить руками): $(echo "$OTHER" | paste -sd, - | cut -c1-400)"

# К каждой ошибке — объект копии, на котором она случилась: ближайший заголовок pg_dump выше строки ошибки.
{ grep -E '^psql:.*:[0-9]+: (ERROR|FATAL|PANIC):' "$LOG" || true; } | sed -E 's/^psql:.*:([0-9]+): (ERROR|FATAL|PANIC): +/\1\t/' > "$WORK/errors.tsv"
awk -v errors="$WORK/errors.tsv" -v service="$SERVICE" '
  BEGIN {
    while ((getline line < errors) > 0) { tab = index(line, "\t"); at = substr(line, 1, tab - 1) + 0; was = (at in text) ? text[at] "; " : ""; text[at] = was substr(line, tab + 1) }
    gsub(/\047/, "", service); n = split(service, list, ","); for (i = 1; i <= n; i++) managed[list[i]] = 1
    schema = "-"; type = "начало файла"; name = ""
  }
  /^-- (Data for )?Name: .*; Type: .*; Schema: .*; Owner: / {
    head = $0; sub(/^-- (Data for )?Name: /, "", head)
    name = head; sub(/; Type: .*$/, "", name)
    type = head; sub(/^.*; Type: /, "", type); sub(/; Schema: .*$/, "", type)
    schema = head; sub(/^.*; Schema: /, "", schema); sub(/; Owner: .*$/, "", schema)
  }
  (NR in text) {
    kind = "site"
    if (text[NR] ~ /already exists|multiple primary keys for table/) kind = "exists"
    else if (schema in managed || schema ~ /^pg_/ || (schema == "-" && (type ~ /EXTENSION|EVENT TRIGGER|PUBLICATION|DEFAULT ACL/ || name ~ /EXTENSION|^SCHEMA / || name in managed))) kind = "service"
    print kind "\t" schema "\t" type " " name "\t" text[NR]
  }' "$DUMP" > "$WORK/classified.tsv"
count() { { grep -c "^$1	" "$WORK/classified.tsv" || true; } | head -n 1; }
E_ALL=$(wc -l < "$WORK/errors.tsv" | tr -d ' ') E_EXISTS=$(count exists) E_SERVICE=$(count service) E_SITE=$(count site)
echo "ошибок при восстановлении: $E_ALL — «уже существует» (заглушки): $E_EXISTS, в служебных схемах Supabase: $E_SERVICE, в разделах сайта: $E_SITE"
if [ "$E_SERVICE" -gt 0 ]; then echo "в служебных схемах (в проверочной базе их нет, на итог не влияют):"; grep '^service	' "$WORK/classified.tsv" | cut -f2- | cut -c1-220 | head -n 30; fi
if [ "$E_SITE" -gt 0 ]; then
  echo "в разделах сайта:"; grep '^site	' "$WORK/classified.tsv" | cut -f2- | cut -c1-300 | head -n 40
  problem "ошибок восстановления в разделах сайта: $E_SITE; первая: $(grep -m 1 '^site	' "$WORK/classified.tsv" | cut -f2- | tr '\t' ' ' | cut -c1-200)"
fi
# Ошибка, которую не удалось привязать к строке копии (например, обрыв связи), тоже считается.
E_LOOSE=$(grep -E 'ERROR|FATAL|PANIC' "$LOG" | grep -cvE '^psql:.*:[0-9]+: (ERROR|FATAL|PANIC):' || true)
[ "$E_LOOSE" -eq 0 ] || problem "ошибок восстановления вне команд копии: $E_LOOSE; первая: $(grep -E 'ERROR|FATAL|PANIC' "$LOG" | grep -vE '^psql:.*:[0-9]+: (ERROR|FATAL|PANIC):' | head -n 1 | cut -c1-200)"

# 2. Устройство базы: одни и те же запросы к рабочей и к восстановленной базе, числа должны совпасть точно.
COMMON="with app as (
    select n.oid, n.nspname from pg_namespace n where n.nspname !~ '^pg_' and n.nspname not in ($SERVICE)
  ), tab as ( -- таблицы, которые попадают в копию: не часть расширения
    select c.oid, c.relnamespace, c.relrowsecurity, c.relacl, n.nspname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and n.nspname !~ '^pg_' and n.nspname <> 'information_schema'
      and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
  ), fn as (
    select p.oid, p.pronamespace, a.nspname from pg_proc p join app a on a.oid = p.pronamespace
    where not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  ), trg as ( -- автоматические действия сайта: триггеры, которые вызывают функции сайта (в том числе на auth.users и storage.objects)
    select t.oid, tn.nspname from pg_trigger t join fn on fn.oid = t.tgfoid join pg_class c on c.oid = t.tgrelid join pg_namespace tn on tn.oid = c.relnamespace
    where not t.tgisinternal
  ), pol as (
    select p.oid, tab.nspname from pg_policy p join tab on tab.oid = p.polrelid
  )"
STRUCT_Q="$COMMON
  select name || '=' || value from (values
    (1, 'таблиц в public', (select count(*) from pg_tables where schemaname = 'public')),
    (2, 'функций в public', (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace)),
    (3, 'из них доступно гостю', (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute'))),
    (4, 'из них доступно вошедшему', (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute'))),
    (5, 'таблиц во всех разделах', (select count(*) from tab join app on app.oid = tab.relnamespace)),
    (6, 'таблиц с защитой строк', (select count(*) from tab join app on app.oid = tab.relnamespace where tab.relrowsecurity)),
    (7, 'правил доступа к строкам', (select count(*) from pol)),
    (8, 'автоматических действий', (select count(*) from trg)),
    (9, 'функций во всех разделах', (select count(*) from fn)),
    (10, 'из них доступно гостю', (select count(*) from fn where has_function_privilege('anon', fn.oid, 'execute'))),
    (11, 'из них доступно вошедшему', (select count(*) from fn where has_function_privilege('authenticated', fn.oid, 'execute'))),
    (12, 'прав гостя и вошедшего на таблицы', (select count(distinct (tab.oid, a.grantee, a.privilege_type)) from tab join app on app.oid = tab.relnamespace,
      aclexplode(tab.relacl) a join pg_roles r on r.oid = a.grantee where r.rolname in ('anon', 'authenticated'))),
    (13, 'прав гостя и вошедшего на столбцы', (select count(distinct (c.attrelid, c.attnum, a.grantee, a.privilege_type)) from pg_attribute c join tab on tab.oid = c.attrelid join app on app.oid = tab.relnamespace,
      aclexplode(c.attacl) a join pg_roles r on r.oid = a.grantee where r.rolname in ('anon', 'authenticated') and not c.attisdropped))
  ) v(n, name, value) order by n"
# По разделам — чтобы при расхождении было видно, где именно.
DETAIL_Q="$COMMON
  select s.nspname || '|таблиц ' || (select count(*) from tab where tab.nspname = s.nspname) || ', с защитой строк ' || (select count(*) from tab where tab.nspname = s.nspname and tab.relrowsecurity)
    || ', правил ' || (select count(*) from pol where pol.nspname = s.nspname) || ', триггеров ' || (select count(*) from trg where trg.nspname = s.nspname)
    || ', функций ' || (select count(*) from fn where fn.nspname = s.nspname)
  from (select nspname from app union select nspname from pol union select nspname from trg) s order by 1"
psql -X -At -v ON_ERROR_STOP=1 "$SRC_DB" -c "$STRUCT_Q" > "$WORK/src.txt"
psql -X -At -v ON_ERROR_STOP=1 -d "$TARGET" -c "$STRUCT_Q" > "$WORK/dst.txt"
echo "рабочая база:  $(paste -sd' ' "$WORK/src.txt")"
echo "восстановлено: $(paste -sd' ' "$WORK/dst.txt")"
if ! diff -q "$WORK/src.txt" "$WORK/dst.txt" >/dev/null; then
  DIFF=$(paste -d'|' "$WORK/src.txt" "$WORK/dst.txt" | awk -F'|' '$1 != $2 { split($1, a, "="); split($2, b, "="); printf "%s%s: в базе %s, в копии %s", (n++ ? "; " : ""), a[1], a[2], b[2] }')
  psql -X -At -v ON_ERROR_STOP=1 "$SRC_DB" -c "$DETAIL_Q" > "$WORK/src-detail.txt"
  psql -X -At -v ON_ERROR_STOP=1 -d "$TARGET" -c "$DETAIL_Q" > "$WORK/dst-detail.txt"
  echo "расхождения по разделам:"
  awk -F'|' 'NR == FNR { src[$1] = $2; next } { dst[$1] = $2 }
    END { for (s in src) { have = (s in dst) ? dst[s] : "раздела нет"; if (src[s] != have) print "  " s ": в базе — " src[s] "; в копии — " have }
          for (s in dst) if (!(s in src)) print "  " s ": в базе раздела нет; в копии — " dst[s] }' "$WORK/src-detail.txt" "$WORK/dst-detail.txt" | sort | head -n 80
  problem "устройство базы не совпало — $DIFF"
fi

# 3. Записи: всё, что было в рабочей базе до начала копирования, должно быть в копии.
ROWS=()
for item in "${ROW_TABLES[@]}"; do
  IFS='|' read -r label table col <<< "$item"
  OLD=$(psql -X -At -v ON_ERROR_STOP=1 "$SRC_DB" -c "select count(*) filter (where $col is null or $col < now() - interval '$FRESH minutes') || ' ' || count(*) from $table")
  HAVE=$(psql -X -At -v ON_ERROR_STOP=1 -d "$TARGET" -c "select count(*) from $table" 2>/dev/null || echo "нет таблицы")
  NEED=${OLD% *} NOW=${OLD#* }
  echo "$label ($table): в рабочей базе $NOW, из них до копирования $NEED; в копии $HAVE"
  ROWS+=("$label $HAVE")
  if ! [[ "$HAVE" =~ ^[0-9]+$ ]] || [ "$HAVE" -lt "$NEED" ]; then problem "в копии не хватает записей — $label: в базе $NEED, в копии $HAVE"; fi
done

# 4. Раз в неделю — построчно: отпечатки рабочей базы сняты в том же снимке, что и копия, поэтому допусков нет.
FULL=''
if [ -n "${ROWS_FILE:-}" ]; then
  [ -s "$ROWS_FILE" ] || problem "нет отпечатков строк рабочей базы"
  scripts/backup-rows-v164.sh "dbname=$TARGET" > "$WORK/dst-rows" || problem "не удалось прочитать строки копии"
  if cmp -s "$ROWS_FILE" "$WORK/dst-rows"; then
    FULL="; построчно сверено таблиц: $(wc -l < "$WORK/dst-rows" | tr -d ' ')"
  else
    DIFF=$(diff "$ROWS_FILE" "$WORK/dst-rows" | sed -nE 's/^[<>] ([^|]*)\|.*/\1/p' | sort -u | paste -sd, - | cut -c1-300) || true
    problem "содержимое строк не совпало: $DIFF"
  fi
fi

psql -X -q -d postgres -c "drop database if exists $TARGET"
V=(); while IFS='=' read -r _ value; do V+=("$value"); done < "$WORK/dst.txt"
SUMMARY="таблиц ${V[4]} (с защитой строк ${V[5]}), правил доступа ${V[6]}, триггеров ${V[7]}, функций ${V[8]} (гостю ${V[9]}, вошедшему ${V[10]}), прав на таблицы ${V[11]}, на столбцы ${V[12]}; записей: $(IFS=,; echo "${ROWS[*]}" | sed 's/,/, /g')$FULL"
if [ ${#PROBLEMS[@]} -gt 0 ]; then
  NOTE="НЕ совпало: $(printf '%s | ' "${PROBLEMS[@]}" | sed 's/ | $//')"
  echo "RESTORE_NOTE=$(echo "$NOTE" | tr '\n' ' ' | cut -c1-480)" >> "${GITHUB_ENV:-/dev/null}"
  echo "::error::Восстановленная копия не совпадает с рабочей базой (${#PROBLEMS[@]})"; exit 1
fi
echo "RESTORE_NOTE=$(echo "$SUMMARY" | tr '\n' ' ' | cut -c1-480)" >> "${GITHUB_ENV:-/dev/null}"
echo "копия совпадает с рабочей базой: $SUMMARY"
