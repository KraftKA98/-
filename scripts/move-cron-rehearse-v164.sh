#!/bin/bash
set -euo pipefail
export PGHOST=127.0.0.1 PGPORT=${REHEARSE_CRON_PORT:-17847} PGUSER=supabase_admin PGDATABASE=postgres
targetport=${REHEARSE_CRON_TARGET_PORT:-17848}
[[ "$PGPORT" =~ ^[0-9]+$ && "$targetport" =~ ^[0-9]+$ && "$PGPORT" != "$targetport" ]] || exit 2
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD
cd "$(dirname "$0")/.."
[[ $(postgres --version) == *'17.'* ]] || { echo "PostgreSQL 17 required"; exit 2; }
tmp=$(mktemp -d)
umask 077
trap 'if [[ -n "${GNUPGHOME:-}" && "$GNUPGHOME" == "$tmp/gpg" ]]; then gpgconf --kill gpg-agent >/dev/null 2>&1 || true; fi; pg_ctl -D "$tmp/target" -m fast stop >/dev/null 2>&1 || true; pg_ctl -D "$tmp/db" -m fast stop >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
initdb -D "$tmp/db" -U supabase_admin -A trust >/dev/null
pg_ctl -D "$tmp/db" -o "-h 127.0.0.1 -p $PGPORT -k '' -c shared_preload_libraries=pg_cron -c cron.launch_active_jobs=off" -l "$tmp/log" start >/dev/null
psql -Xv ON_ERROR_STOP=1 <<'SQL'
create role postgres login nosuperuser createdb createrole bypassrls;
create role anon;
create role authenticated;
create role service_role;
create extension pg_cron;
grant usage on schema cron to postgres;
grant execute on all functions in schema cron to postgres;
revoke all on cron.job from postgres;
grant select on cron.job to postgres;
alter database postgres owner to postgres;
grant create on schema public to postgres;
SQL
export PGUSER=postgres
psql -Xv ON_ERROR_STOP=1 <<'SQL'
create schema gimmi_core;
create table gimmi_core.modules(schema_name text primary key,domain text,deletion text,title text);
create schema gimmi_access;
create function gimmi_access.pre_request() returns void language plpgsql as $$ declare v text='ok'; begin
  if v = 'ok' then return; end if;
end $$;
create schema gimmi_v156_private;
create function gimmi_v156_private.admin_level() returns text language sql as $$select 'owner'::text$$;
create function public.gimmi_home_bootstrap_v156(n integer) returns jsonb language sql as $$
 select jsonb_build_object(
    'v', 156,
    'data', 'ok')
$$;
select cron.schedule('gimmi-test-cron','0 0 1 1 *','select 1');
SQL
if psql -Xv ON_ERROR_STOP=1 -c 'update cron.job set active=false' > "$tmp/blocked" 2>&1; then echo 'FAIL прямой доступ';exit 1;fi
grep -q 'permission denied for table job' "$tmp/blocked"
psql -1 -Xv ON_ERROR_STOP=1 -f supabase/migrations/20270130153200_gimmi_maintenance.sql
if psql -Xv ON_ERROR_STOP=1 -c "select public.gimmi_maintenance_admin(true,now()+interval '10 min')" > "$tmp/original" 2>&1; then echo 'FAIL original unexpectedly works';exit 1;fi
grep -q 'permission denied for table job' "$tmp/original"
psql -1 -Xv ON_ERROR_STOP=1 -f supabase/migrations/20270130160000_gimmi_maintenance_schedule.sql
# A job of another visible owner must fail closed with its name (not silently skip).
PGUSER=supabase_admin psql -Xv ON_ERROR_STOP=1 -c "select cron.schedule('gimmi-foreign-cron','0 0 1 1 *','select 1')"
if psql -Xv ON_ERROR_STOP=1 -c "select public.gimmi_maintenance_admin(true,now()+interval '10 min')" > "$tmp/foreign" 2>&1; then echo 'FAIL чужое расписание';exit 1;fi
grep -q 'Не удалось остановить задачу: gimmi-foreign-cron' "$tmp/foreign"
psql -Xv ON_ERROR_STOP=1 <<'SQL'
do $$ begin if gimmi_maintenance.active() or not exists(select from cron.job where active and jobname='gimmi-test-cron') then raise exception 'partial freeze';end if;end $$;
SQL
PGUSER=supabase_admin psql -Xv ON_ERROR_STOP=1 -c "select cron.unschedule('gimmi-foreign-cron')"
psql -Xv ON_ERROR_STOP=1 <<'SQL'
select public.gimmi_maintenance_admin(true,now()+interval '10 min');
select active,jobname from cron.job;
do $$ begin if exists(select from cron.job where active) or not gimmi_maintenance.active() then raise exception 'pause failed';end if;end $$;
select cron.unschedule('gimmi-test-cron');
select cron.alter_job(cron.schedule('gimmi-test-cron','0 0 1 1 *','select 1'),active:=false);
select public.gimmi_maintenance_admin(false,null);
do $$ begin if not exists(select from cron.job where active and jobname='gimmi-test-cron') or gimmi_maintenance.active() then raise exception 'resume failed';end if;end $$;
select public.gimmi_maintenance_admin(true,now()+interval '10 min');
SQL
export GNUPGHOME="$tmp/gpg"; mkdir -m700 "$GNUPGHOME"
# Disposable key: no credentials or real data.
gpg --batch --pinentry-mode loopback --passphrase '' --quick-generate-key 'Synthetic fixture <fixture@example.test>' rsa2048 default 1d >/dev/null 2>&1
# A separate encryption subkey (the primary key may only sign).
export GIMMI_RECIPIENT=$(gpg --with-colons --list-keys | awk -F: '$1=="fpr"{print $10;exit}')
gpg --batch --pinentry-mode loopback --passphrase '' --quick-add-key "$GIMMI_RECIPIENT" rsa2048 encr 1d >/dev/null 2>&1
scripts/move-export-v164.sh postgres "$tmp/export"
scripts/move-export-v164.sh "dbname=postgres" "$tmp/export-dsn"
(cd "$tmp/export"; sha256sum -c SHA256SUMS)
gpg --batch --pinentry-mode loopback --passphrase '' --decrypt "$tmp/export/04-schedule.sql.gpg" > "$tmp/schedule.sql"
gpg --batch --pinentry-mode loopback --passphrase '' --decrypt "$tmp/export/02-app.dump.gpg" > "$tmp/app.dump"
pg_restore -l "$tmp/app.dump" > "$tmp/toc.txt"
# Independent target cluster, same managed role and extension baseline, fresh job IDs.
initdb -D "$tmp/target" -U supabase_admin -A trust >/dev/null
pg_ctl -D "$tmp/target" -o "-h 127.0.0.1 -p $targetport -k '' -c shared_preload_libraries=pg_cron -c cron.launch_active_jobs=off" -l "$tmp/target.log" start >/dev/null
PGPORT="$targetport" PGUSER=supabase_admin psql -Xv ON_ERROR_STOP=1 <<'SQL'
create role postgres login nosuperuser createdb createrole bypassrls;
create role anon;
create role authenticated;
create role service_role;
create extension pg_cron;
grant usage on schema cron to postgres;
grant execute on all functions in schema cron to postgres;
revoke all on cron.job from postgres;
grant select on cron.job to postgres;
alter database postgres owner to postgres;
grant create on schema public to postgres;
SQL
# Existing managed extension is intentionally kept; no sequence values from the source.
grep -vE ' EXTENSION - pg_cron| COMMENT - EXTENSION pg_cron| ACL - SCHEMA cron| ACL cron ' "$tmp/toc.txt" > "$tmp/target.list"
PGPORT="$targetport" pg_restore -e -L "$tmp/target.list" -d postgres "$tmp/app.dump"
PGPORT="$targetport" psql -Xv ON_ERROR_STOP=1 -c "select cron.unschedule(cron.schedule('fixture-discard','0 0 1 1 *','select 1'));"
PGPORT="$targetport" psql -Xv ON_ERROR_STOP=1 -f "$tmp/schedule.sql"
mkdir "$tmp/objects1" "$tmp/objects2"
# Run the corrected Party A comparator; only local synthetic data.
PGUSER=supabase_admin scripts/move-compare-v164.sh "postgresql://supabase_admin@127.0.0.1:$PGPORT/postgres" "postgresql://supabase_admin@127.0.0.1:$targetport/postgres" "$tmp/objects1" "$tmp/objects2"
PGPORT="$targetport" psql -Xv ON_ERROR_STOP=1 -c 'select public.gimmi_maintenance_admin(false,null)' -c "select cron.schedule('gimmi-target-new','0 0 1 1 *','select 1')"
PGPORT="$targetport" psql -Xv ON_ERROR_STOP=1 <<'SQL'
do $$ begin if not exists(select from cron.job where active and jobname='gimmi-test-cron') or gimmi_maintenance.active() then raise exception 'target restore/resume failed';end if;end $$;
SQL
psql -Xv ON_ERROR_STOP=1 -c "select cron.unschedule('gimmi-test-cron')"
psql -Xv ON_ERROR_STOP=1 -f "$tmp/schedule.sql"
psql -Xv ON_ERROR_STOP=1 -c "select public.gimmi_maintenance_admin(false,null)" -c "select cron.schedule('gimmi-new-test','0 0 1 1 *','select 1')"
psql -1 -Xv ON_ERROR_STOP=1 -f supabase/rollback/20270130160000_gimmi_maintenance_schedule_rollback.sql
psql -Xv ON_ERROR_STOP=1 -c "select public.gimmi_maintenance_admin(true,now()+interval '10 min')" -c "select public.gimmi_maintenance_admin(false,null)"
echo "OK: выгрузка, отдельное восстановление, сверка, возобновление и новое расписание (pg_cron, ограниченный postgres, синтетика)"
