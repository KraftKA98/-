#!/bin/bash
# Two disposable PG17 rehearsals. Requires PostgreSQL 17 tools on PATH.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(postgres --version) == *'17.'* ]] || { echo 'PostgreSQL 17 required'; exit 2; }
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD
export PGHOST=127.0.0.1 PGPORT=${REHEARSE_PGPORT:-54337} PGUSER=postgres PGDATABASE=postgres
tmp=$(mktemp -d)
trap 'pg_ctl -D "$tmp/db" -m fast stop >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
initdb -D "$tmp/db" -U postgres -A trust > /dev/null
pg_ctl -D "$tmp/db" -o "-h 127.0.0.1 -p $PGPORT -k ''" -l "$tmp/log" start >/dev/null
psql -XAt -c 'select version()'
mkdir -p "$tmp/objects/source bucket"
printf 'synthetic data' > "$tmp/objects/example"
printf '\000\001\377' > "$tmp/objects/source bucket/фото 1"
: > "$tmp/objects/source bucket/empty"
# Отдельная копия файлов, которую каждый раз разворачиваем в новый каталог.
tar -C "$tmp/objects" -cf "$tmp/objects.tar" .
scripts/move-files-manifest-v164.sh "$tmp/objects" > "$tmp/objects.expected"
expect_file_diff() {
  local target=$1 label=$2 code=0
  scripts/move-compare-v164.sh source "$target" "$tmp/objects" "$tmp/objects-$target" > "$tmp/file-diff" 2>&1 || code=$?
  [[ $code == 1 ]] && grep -q '^[-+]files|' "$tmp/file-diff" && grep -q 'FAIL: migration manifests differ' "$tmp/file-diff" || {
    echo "FAIL: сверка файлов не выявила $label" >&2; exit 1;
  }
  echo "OK: сверка выявила $label"
}

psql -Xv ON_ERROR_STOP=1 -c 'create database source'
psql -Xv ON_ERROR_STOP=1 -d source <<'SQL'
create role anon;
create role authenticated;
create role service_role;
create role authenticator;
create schema gimmi_core;
create table gimmi_core.modules(schema_name text primary key,domain text,deletion text,title text);
create schema gimmi_v156_private;
create table gimmi_v156_private.flags(key text primary key,enabled boolean,needs_edition boolean,description text);
create schema auth;
create table auth.sessions(id uuid primary key,not_after timestamptz);
create table auth.mfa_factors(id uuid primary key,user_id uuid,status text);
create table public.example(id int primary key,owner text);
insert into public.example values(1,'buyer'),(2,'seller');
alter table public.example enable row level security;
create policy read_policy on public.example for select using (owner=current_user);
create function public.touch() returns trigger language plpgsql as $$begin return new; end$$;
create trigger example_touch before update on public.example for each row execute function public.touch();
grant select on public.example to authenticated;
SQL
psql -Xv ON_ERROR_STOP=1 -d source -f supabase/migrations/20270121050100_gimmi_access.sql
psql -Xv ON_ERROR_STOP=1 -d source -c "update gimmi_v156_private.flags set enabled=true where key='auth_gate'" -c "alter role authenticator in database source set pgrst.db_pre_request='gimmi_access.pre_request'"
scripts/role-settings-v164.sh sql source > "$tmp/settings.sql"
pg_dump -Fc -d source -f "$tmp/source.dump"
for n in 1 2; do
 start=$(date +%s)
 createdb "target$n"
 mkdir "$tmp/objects-target$n"
 tar -C "$tmp/objects-target$n" -xf "$tmp/objects.tar"
 pg_restore -d "target$n" -e "$tmp/source.dump"
 psql -d "target$n" -Xv ON_ERROR_STOP=1 -f "$tmp/settings.sql"
 scripts/move-compare-v164.sh source "target$n" "$tmp/objects" "$tmp/objects-target$n"
 # Отказ должен относиться именно к файлам, а не случайному сбою базы. Тестируем до изменения SQL.
 printf 'changed bytes!' > "$tmp/objects-target$n/example"
 expect_file_diff "target$n" 'подмену содержимого при том же размере'
 tar -C "$tmp/objects-target$n" -xf "$tmp/objects.tar"
 rm "$tmp/objects-target$n/source bucket/empty"
 expect_file_diff "target$n" 'потерю пустого файла'
 tar -C "$tmp/objects-target$n" -xf "$tmp/objects.tar"
 : > "$tmp/objects-target$n/added"
 expect_file_diff "target$n" 'лишний файл'
 rm "$tmp/objects-target$n/added"
 mv "$tmp/objects-target$n/source bucket/фото 1" "$tmp/objects-target$n/source bucket/фото 2"
 expect_file_diff "target$n" 'изменение пути при тех же данных'
 mv "$tmp/objects-target$n/source bucket/фото 2" "$tmp/objects-target$n/source bucket/фото 1"
 scripts/move-compare-v164.sh source "target$n" "$tmp/objects" "$tmp/objects-target$n"
 scripts/move-files-manifest-v164.sh "$tmp/objects" > "$tmp/objects.after"
 cmp "$tmp/objects.expected" "$tmp/objects.after"
 psql -d "target$n" -Xv ON_ERROR_STOP=1 -c "select gimmi_access.selfcheck()->>'pre_request'" | grep gimmi_access.pre_request
 if psql -d "target$n" -Xv ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claims','{\"role\":\"authenticated\",\"session_id\":\"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa\"}',false); select gimmi_access.pre_request()" > "$tmp/gate" 2>&1; then echo 'FAIL closed session accepted';exit 1;fi
 grep 'session_ended' "$tmp/gate"
 psql -d "target$n" -Xv ON_ERROR_STOP=1 -c "drop policy read_policy on public.example"
 if scripts/move-compare-v164.sh source "target$n" "$tmp/objects" "$tmp/objects-target$n" >/dev/null 2>&1; then exit 1; fi
 psql -d "target$n" -Xv ON_ERROR_STOP=1 -c "create policy read_policy on public.example for select using (owner=current_user)" -c "drop trigger example_touch on public.example"
 if scripts/move-compare-v164.sh source "target$n" "$tmp/objects" "$tmp/objects-target$n" >/dev/null 2>&1; then exit 1; fi
 psql -d "target$n" -Xv ON_ERROR_STOP=1 -c "create trigger example_touch before update on public.example for each row execute function public.touch()" -c "alter role authenticator in database target$n reset pgrst.db_pre_request"
 if scripts/move-compare-v164.sh source "target$n" "$tmp/objects" "$tmp/objects-target$n" >/dev/null 2>&1; then exit 1; fi
 psql -d "target$n" -Xv ON_ERROR_STOP=1 -f "$tmp/settings.sql"
 scripts/move-compare-v164.sh source "target$n" "$tmp/objects" "$tmp/objects-target$n"
 dropdb "target$n"
 echo "rehearsal $n rollback by discarding isolated target: $(( $(date +%s) - start )) s"
done
# Следующая репетиция: снимок структуры и все миграции ГИММИ; только синтетика.
supabase/tests/ci/make-stand.sh gimi_move_full
STAND_DB=gimi_move_full node supabase/tests/move_manifest_v164_dbtest.mjs
