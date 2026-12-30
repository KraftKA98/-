#!/bin/bash
# CI-only disposable rehearsal on upstream Supabase PostgreSQL 17 (native pg_cron).
# No network, exposed port, connector, production DSN, GitHub token or real data.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]] || {
  echo 'Only the disposable GitHub-hosted CI runner may start this rehearsal.' >&2; exit 2;
}
unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSFILE PGSSLCERT PGSSLKEY PGSSLROOTCERT PGPASSWORD SUPABASE_ACCESS_TOKEN SUPABASE_SERVICE_ROLE_KEY SUPABASE_DB_URL DATABASE_URL
# Official GHCR package, pinned Linux/amd64 manifest from 17.12.0.012, not a mutable tag.
image='ghcr.io/supabase/postgres@sha256:b38355ed43f018c7860fb358c76e890692f2421895ab735f3b4538a318f22f16'
prefix="gimmi-sb-fixture-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
tmp=$(mktemp -d /tmp/gimmi-sb-fixture.XXXXXXXXXX)
source_socket="$tmp/source"; target_socket="$tmp/target"
source_db=gimmi_official; target_db=gimmi_official
export PGPORT=54329 PGUSER=postgres PGPASSWORD='disposable-local-fixture-not-a-secret'
umask 077
cleanup() {
  local status=$?
  trap - EXIT
  if [[ $status != 0 ]]; then
    for name in "$prefix-source" "$prefix-target"; do
      docker logs --tail 60 "$name" 2>&1 || true
    done
  fi
  docker rm -f -v "$prefix-source" "$prefix-target" >/dev/null 2>&1 || true
  if [[ ${GNUPGHOME:-} == "$tmp/gpg" ]]; then gpgconf --kill gpg-agent >/dev/null 2>&1 || true; fi
  # The image owns its sticky socket subdirectories. Remove only this job's
  # private mktemp tree, after both disposable containers are stopped.
  if [[ "$tmp" =~ ^/tmp/gimmi-sb-fixture\.[[:alnum:]]{10}$ && -d "$tmp" && ! -L "$tmp" ]]; then
    sudo rm -rf -- "$tmp" || echo "Could not clean the isolated fixture directory" >&2
  fi
  exit "$status"
}
trap cleanup EXIT
mkdir -m 0777 "$source_socket" "$target_socket"
docker pull --platform linux/amd64 "$image"
start() {
  local name=$1 socket=$2
  docker run -d --platform linux/amd64 --name "$name" --network none --shm-size 512m \
    --mount "type=bind,source=$socket,target=/var/run/postgresql" \
    -e POSTGRES_DB=postgres -e POSTGRES_PORT="$PGPORT" -e PGPORT="$PGPORT" \
    -e POSTGRES_PASSWORD="$PGPASSWORD" -e PGPASSWORD="$PGPASSWORD" \
    -e JWT_SECRET=only-synthetic-local-ci-fixture-no-project-key -e JWT_EXP=3600 \
    "$image" postgres -c config_file=/etc/postgresql/postgresql.conf -c port="$PGPORT" \
    -c unix_socket_directories=/var/run/postgresql -c unix_socket_permissions=0777 -c listen_addresses='' \
    -c cron.launch_active_jobs=off >/dev/null
}
wait_db() {
  local name=$1 socket=$2 mode=${3:-host} i ready=0 probe
  # pg_isready alone is not sufficient: initdb briefly starts a temporary server.
  # Nix-built executables can have a wrapped /proc/1/comm, so use the real
  # PostgreSQL postmaster.pid and authenticated native role in the same query.
  for i in $(seq 1 60); do
    if docker exec "$name" pg_isready -h /var/run/postgresql -p "$PGPORT" -d postgres -U supabase_admin >/dev/null 2>&1; then
      if probe=$(docker exec -u postgres "$name" psql -wXAt -h /var/run/postgresql -p "$PGPORT" -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -c "select current_user || ':' || split_part(pg_read_file('postmaster.pid'), chr(10), 1)" 2>"$tmp/native-probe-error") && [[ "$probe" == supabase_admin:1 ]]; then
        ready=1; break
      fi
    fi
    sleep 2
  done
  if [[ $ready != 1 ]]; then
    docker exec "$name" pg_isready -h /var/run/postgresql -p "$PGPORT" -d postgres -U supabase_admin || true
    # No test password or query output, only the bounded local connection error.
    if [[ -s "$tmp/native-probe-error" ]]; then head -c 2048 "$tmp/native-probe-error" | sed "s/$PGPASSWORD/[fixture-password]/g" >&2; fi
    if [[ ${probe:-} =~ ^supabase_admin:[0-9]+$ ]]; then printf "Native admin authenticated; postmaster PID was %s, expected 1\n" "${probe#*:}" >&2; fi
    echo "Official image native admin/final postmaster probe failed: $name" >&2; return 1
  fi
  echo "Official native admin and final postmaster verified: $name"
  if [[ "$mode" == initial ]]; then
    # The upstream socket HBA may map Linux users via peer. The runner's user
    # is not the container's postgres OS user. Set only synthetic credentials
    # and select SCRAM for these two local fixture clients; retain all native
    # HBA rules and actual database roles/privileges for every other client.
    docker exec -i -u postgres "$name" psql -wX -h /var/run/postgresql -p "$PGPORT" -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -v fixture_password="$PGPASSWORD" <<'SQL'
set password_encryption='scram-sha-256';
alter role supabase_admin password :'fixture_password';
alter role postgres password :'fixture_password';
SQL
    docker exec -u postgres "$name" sh -ec '
      f=$(psql -wXAt -h /var/run/postgresql -U supabase_admin -d postgres -c "show hba_file")
      test -f "$f"
      t=$(mktemp "${f}.gimmi.XXXXXX")
      { printf "%s\n" "local all postgres,supabase_admin scram-sha-256"; cat "$f"; } > "$t"
      chmod 600 "$t"; mv "$t" "$f"
      pg_ctl reload -D "$PGDATA"
    '
  fi
  # Only the runner can traverse the private 0700 parent. The image may set
  # the mounted child directory to 3775; ensure host socket traversal there.
  sudo chmod 3777 -- "$socket"
  # Require both actual login identities over the same host socket used below.
  for i in $(seq 1 15); do
    if PGHOST="$socket" PGUSER=supabase_admin PGDATABASE=postgres psql -wXAt -v ON_ERROR_STOP=1 -c 'select current_user' 2>"$tmp/probe-error" | grep -qx supabase_admin &&
       PGHOST="$socket" PGUSER=postgres PGDATABASE=postgres psql -wXAt -v ON_ERROR_STOP=1 -c 'select current_user' 2>"$tmp/probe-error" | grep -qx postgres; then
      # An incorrect password must fail, proving the runner is not using trust.
      if PGHOST="$socket" PGUSER=postgres PGPASSWORD=wrong-fixture-password PGDATABASE=postgres psql -wXAt -v ON_ERROR_STOP=1 -c 'select 1' > /dev/null 2>&1; then
        echo "Fixture password authentication unexpectedly accepted an invalid password: $name" >&2; return 1
      fi
      return 0
    fi
    sleep 1
  done
  echo "Official image is ready internally, but the host fixture connection failed: $name" >&2
  cat "$tmp/probe-error" >&2
  return 1
}
ps() { PGHOST="$1" PGUSER="$2" PGDATABASE="$3" psql -X -v ON_ERROR_STOP=1 "${@:4}"; }
start "$prefix-source" "$source_socket"
start "$prefix-target" "$target_socket"
wait_db "$prefix-source" "$source_socket" initial
wait_db "$prefix-target" "$target_socket" initial
# Extract complete statements, never execute the ordinary stand's schema grants
# or extension stubs against the official default database. Require the exact
# known conditional NOLOGIN bootstrap; a changed shape must be reviewed.
python3 - "$tmp" <<'PYFIXTURE'
from pathlib import Path
import re
import sys

out = Path(sys.argv[1])
bootstrap = Path('supabase/tests/ci/bootstrap.sql').read_text()
roles = re.findall(r'^do \$\$ declare r text; begin foreach r in array.*?end \$\$;', bootstrap, re.M | re.S)
assert len(roles) == 1, 'Expected exactly one complete role bootstrap DO block'
expected = "do $$ declare r text; begin foreach r in array array['anon','authenticated','service_role','supabase_admin','supabase_auth_admin','supabase_storage_admin','authenticator','dashboard_user','pgbouncer','supabase_realtime_admin','supabase_replication_admin','supabase_read_only_user','postgres'] loop if not exists(select 1 from pg_roles where rolname=r) then execute format('create role %I nologin',r); end if; end loop; end $$;"
assert ' '.join(roles[0].split()) == expected, 'Unexpected role bootstrap; review fixture only'
(out / 'fixture-roles.sql').write_text(roles[0] + '\n')
# Target restore excludes net/vault schemas with synthetic API stubs. Extract
# only the four named complete SQL definitions; no unrelated SQL/grants.
patterns = [r'^create function net\.http_post\b[^;]*?\$\$;',
            r'^create function net\.http_get\b[^;]*?\$\$;',
            r'^create table net\._http_response\b[^;]*;',
            r'^create view vault\.decrypted_secrets\b[^;]*;']
stubs = []
for pattern in patterns:
    found = re.findall(pattern, bootstrap, re.M)
    assert len(found) == 1, 'Expected one complete net/vault fixture statement'
    stubs.extend(found)
(out / 'fixture-api.sql').write_text('create schema if not exists net; create schema if not exists vault;\n' + '\n'.join(stubs) + '\n')
PYFIXTURE
for socket in "$source_socket" "$target_socket"; do
  # Self-host builds can leave postgres as a superuser. Tighten to the hosted model,
  # never grant cron rights; verify native role and native extension permissions.
  ps "$socket" supabase_admin postgres <<'SQL'
do $$ begin
 if current_user<>'supabase_admin' or not (select rolsuper from pg_roles where rolname=current_user) then raise exception 'Missing official admin';end if;
 if (select rolsuper from pg_roles where rolname='postgres') then alter role postgres nosuperuser; end if;
 if not exists(select from pg_roles where rolname='postgres' and not rolsuper and rolbypassrls) then raise exception 'Hosted postgres role not available'; end if;
 if current_setting('server_version_num')::int < 170000 or current_setting('server_version_num')::int >= 180000 then raise exception 'Not PostgreSQL 17';end if;
end $$;
create extension if not exists pg_cron;
SQL
  # Bootstrap only missing test roles (never change official role memberships).
  ps "$socket" supabase_admin postgres -f "$tmp/fixture-roles.sql"
  ps "$socket" postgres postgres <<'SQL'
begin;
create function public.gimmi_ci_native_guard_probe() returns trigger language plpgsql as $$begin return null;end$$;
do $$ begin
 if current_user<>'postgres' or (select rolsuper from pg_roles where rolname=current_user) then raise exception 'Not restricted postgres';end if;
 if not exists(select from pg_extension where extname='pg_cron') or not has_table_privilege('cron.job','SELECT') or has_table_privilege('cron.job','UPDATE') or has_table_privilege('cron.job','INSERT') or has_table_privilege('cron.job','DELETE') or has_table_privilege('cron.job','TRUNCATE') then raise exception 'Official pg_cron ACL differs from the required hosted ACL';end if;
 begin
   update cron.job set active=false where false;
   raise exception 'Official cron direct write allowed';
 exception when insufficient_privilege then null;
 end;
 -- Prove trigger privilege against the image's existing service tables, when present.
 -- auth/users and storage/objects may be serviced by separate containers, not bundled.
 if to_regclass('auth.users') is not null then
   if not has_table_privilege('auth.users','TRIGGER') then raise exception 'Official auth.users trigger privilege missing';end if;
   create trigger gimmi_ci_native_guard_probe before insert on auth.users for each statement execute function public.gimmi_ci_native_guard_probe();
 else
   raise notice 'Auth service table not populated by DB-only image; application fixture checked separately';
 end if;
 if to_regclass('storage.objects') is not null then
   if not has_table_privilege('storage.objects','TRIGGER') then raise exception 'Official storage.objects trigger privilege missing';end if;
   create trigger gimmi_ci_native_guard_probe before insert on storage.objects for each statement execute function public.gimmi_ci_native_guard_probe();
 else
   raise notice 'Storage service table not populated by DB-only image; application fixture checked separately';
 end if;
end $$;
rollback;
SQL
  # The actual definition shipped by the image, never handwritten grants.
  ps "$socket" supabase_admin postgres -qAt -c "select pg_get_functiondef('extensions.grant_pg_cron_access()'::regprocedure)||';'" > "$tmp/cron-hook-$(basename "$socket").sql"
done
cmp "$tmp/cron-hook-source.sql" "$tmp/cron-hook-target.sql"

# Prepare the historical application fixture in an auxiliary database of the SAME official source engine.
# Auth/Storage/RealTime service tables are synthetic fixtures (only the DB image is started);
# no real role is granted extra cron rights. Historical fixture setup is separate from B migrations.
# The old CI bootstrap's cron/net/vault stubs cannot coexist with native extensions in this auxiliary DB.
history="$tmp/history"
mkdir -p "$history/supabase/tests/ci" "$history/supabase/schema" "$history/supabase/migrations"
cp supabase/tests/ci/{make-stand.sh,bootstrap.sql,reference-data.sql,stand-tools.sql} "$history/supabase/tests/ci/"
# Baseline extension declarations are single-line SQL. Validate all four
# before omitting them, so an incomplete/multiline deletion fails closed.
awk '/^create extension if not exists (pg_cron|pg_net|supabase_vault|pg_stat_statements) / { if ($0 !~ /;[[:space:]]*$/) exit 2; n++; next } { print } END { if (n != 4) exit 2 }' supabase/schema/baseline-v150.1.sql > "$history/supabase/schema/baseline-v150.1.sql"
# Original maintenance SQL and all later migrations will really run as postgres.
for f in supabase/migrations/*.sql; do
  stamp=$(basename "$f" | cut -d_ -f1)
  [[ "$stamp" < 20270130153200 ]] || continue
  cp "$f" "$history/supabase/migrations/"
done
# The dependency fixtures are already published synthetic reference rows, never PROD.
PGHOST="$source_socket" PGUSER=supabase_admin PGDATABASE=postgres STAND_FRESH=1 \
 "$history/supabase/tests/ci/make-stand.sh" gimmi_history
PGHOST="$source_socket" PGUSER=supabase_admin PGDATABASE=gimmi_history pg_dump -Fc --exclude-schema=cron --no-owner > "$tmp/history.dump"
PGHOST="$source_socket" PGUSER=supabase_admin scripts/role-settings-v164.sh sql gimmi_history > "$tmp/history-settings.sql"

# Create independent databases owned by the actual restricted postgres. Switch the real
# extension scheduler to each database using the image's native PostgreSQL configuration.
for pair in "source:$source_socket" "target:$target_socket"; do
  kind=${pair%%:*}; socket=${pair#*:}; name="$prefix-$kind"
  ps "$socket" supabase_admin postgres -c "create database gimmi_official owner postgres template template0 encoding 'UTF8'"
  ps "$socket" supabase_admin postgres -c 'alter database gimmi_official set search_path = "$user", public, extensions'
  ps "$socket" supabase_admin postgres -c "alter system set cron.database_name = 'gimmi_official'"
  docker restart "$name" >/dev/null
  wait_db "$name" "$socket"
  ps "$socket" supabase_admin gimmi_official -qAt -c "show cron.database_name" | grep -qx gimmi_official
done

# dblink is not a trusted extension on upstream PG17. Install this existing managed
# dependency as the image administrator in BOTH databases; keep postgres restricted.
for socket in "$source_socket" "$target_socket"; do
  ps "$socket" postgres gimmi_official -c 'create schema extensions'
  ps "$socket" supabase_admin gimmi_official -c 'create extension dblink with schema extensions'
done
# Historical snapshot objects become postgres-owned, as app objects are in hosted Supabase.
# The managed cron schema is not present in the archive and is installed next.
pg_restore -l "$tmp/history.dump" > "$tmp/history.list"
grep -vE ' SCHEMA - extensions( |$)| EXTENSION - dblink( |$)| COMMENT - EXTENSION dblink( |$)' "$tmp/history.list" > "$tmp/history-app.list"
PGHOST="$source_socket" PGUSER=postgres PGDATABASE="$source_db" pg_restore --exit-on-error --no-owner -L "$tmp/history-app.list" -d "$source_db" "$tmp/history.dump"
ps "$source_socket" supabase_admin "$source_db" -f "$tmp/history-settings.sql"
# Prepare native extension in both databases. The grant hook below is the exact
# image-shipped definition, invoked by actual CREATE EXTENSION, not a mock.
for socket in "$source_socket" "$target_socket"; do
  ps "$socket" supabase_admin gimmi_official -c 'create schema if not exists extensions authorization postgres'
  ps "$socket" supabase_admin gimmi_official -f "$tmp/cron-hook-source.sql"
  ps "$socket" supabase_admin gimmi_official <<'SQL'
create event trigger gimmi_ci_cron_access on ddl_command_end when tag in ('CREATE EXTENSION') execute function extensions.grant_pg_cron_access();
create extension pg_cron;
SQL
  ps "$socket" postgres gimmi_official <<'SQL'
do $$ begin
 if (select rolsuper from pg_roles where rolname=current_user) or not has_table_privilege('cron.job','SELECT') or has_table_privilege('cron.job','UPDATE') or has_table_privilege('cron.job','INSERT') or has_table_privilege('cron.job','DELETE') or has_table_privilege('cron.job','TRUNCATE') then raise exception 'Actual restrictive pg_cron permissions did not carry to the fixture';end if;
end $$;
SQL
done

# Run the actual original and forward application migrations under the restricted role.
# The old fixture contains all pre-maintenance application tables, not a reconstructed RPC.
ps "$source_socket" postgres "$source_db" -1 -f supabase/migrations/20270130153200_gimmi_maintenance.sql
# Old cron implementation must fail with native ACL and leave the write state off.
ps "$source_socket" postgres "$source_db" <<'SQL'
select cron.schedule('gimmi-dispatch-v151','0 0 1 1 *','call gimmi_ops_v151.dispatch()');
insert into auth.users(id,email) values('f14b0000-0000-4000-8000-000000000001','fixture-owner@example.test');
insert into public.hochu_admins(user_id) values('f14b0000-0000-4000-8000-000000000001') on conflict do nothing;
insert into public.hochu_owners(user_id) values('f14b0000-0000-4000-8000-000000000001') on conflict do nothing;
SQL
owner_claim='{"sub":"f14b0000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}'
if ps "$source_socket" postgres "$source_db" -c "select set_config('request.jwt.claims','$owner_claim',false); select public.gimmi_maintenance_admin(true,now()+interval '10 minutes')" > "$tmp/old-denied" 2>&1; then
  echo 'Original cron regression was not reproduced'; exit 1
fi
grep -q 'permission denied for table job' "$tmp/old-denied"
ps "$source_socket" postgres "$source_db" -qAt -c "select not gimmi_maintenance.active() and exists(select from cron.job where jobname='gimmi-dispatch-v151' and active)" | grep -qx t

# Apply the maintenance pair and preceding historical changes first. Their
# rollback test must run before later B migrations replace or extend the same RPCs.
apply_range() {
  local after=$1 through=$2 f stamp
  for f in supabase/migrations/*.sql; do
    stamp=$(basename "$f" | cut -d_ -f1)
    [[ "$stamp" > "$after" && ( -z "$through" || ! "$stamp" > "$through" ) ]] || continue
    ps "$source_socket" postgres "$source_db" -q -1 -f "$f"
    if [[ "$f" == *_gimmi_final_document_revisions.sql ]]; then
      ps "$source_socket" postgres "$source_db" -q -c 'select gimmi_v157_private.publish_final_document_revisions()'
    fi
  done
}
apply_range 20270130153200 20270130160001
# This transaction proves the forward behavior AND all three inverse migrations.
# It ends in ROLLBACK, so the complete candidate can be built from the same DB.
ps "$source_socket" supabase_admin "$source_db" -v GIMMI_OFFICIAL=1 -v GIMMI_MAINTENANCE_ROLLBACK=1 -f supabase/tests/maintenance_v164_test.sql
apply_range 20270130160001 ''
# Actual foreign ownership: no partial freeze and the owner's error names the visible job.
ps "$source_socket" supabase_admin "$source_db" -c "select cron.schedule('gimmi-ci-foreign','0 0 1 1 *','select 1')"
if ps "$source_socket" postgres "$source_db" -c "select set_config('request.jwt.claims','$owner_claim',false); select public.gimmi_maintenance_admin(true,now()+interval '10 minutes')" > "$tmp/foreign-denied" 2>&1; then
  echo 'Foreign cron task was silently accepted'; exit 1
fi
grep -q 'Не удалось остановить задачу: gimmi-ci-foreign' "$tmp/foreign-denied"
ps "$source_socket" postgres "$source_db" -qAt -c "select not gimmi_maintenance.active() and exists(select from cron.job where jobname='gimmi-dispatch-v151' and active)" | grep -qx t
ps "$source_socket" supabase_admin "$source_db" -c "select cron.unschedule('gimmi-ci-foreign')"
# Browser mock connects to the actual fixture via Unix socket; no service or production network.
# Existing browser confirmation/warning test plus full SQL scenarios with native pg_cron.
ps "$source_socket" supabase_admin "$source_db" -v GIMMI_OFFICIAL=1 -f supabase/tests/maintenance_v164_test.sql
# Enforce an OS network namespace too; local socket and loopback HTTP still work.
sudo unshare --net -- bash -ec '
  ip link set lo up
  # Chromium in a namespace with ONLY loopback considers the device offline.
  # GIMMI correctly refuses a cold offline catalogue before loading the roles.
  # Give this online synthetic fixture a carrier, without connecting to any
  # other namespace (both veth ends stay here; RFC 5737 documentation addresses).
  ip link add gimmi_ci0 type veth peer name gimmi_ci1
  ip address add 192.0.2.1/30 dev gimmi_ci0
  ip address add 192.0.2.2/30 dev gimmi_ci1
  ip link set gimmi_ci0 up
  ip link set gimmi_ci1 up
  # Fail closed: no physical interface, bridge or default route to outside.
  test "$(ip -o link show up | wc -l)" -eq 3
  test -z "$(ip -4 route show default)"
  test -z "$(ip -6 route show default)"
  shift_name=$1; shift
  exec runuser -u "$shift_name" -- env "$@"
' _ "$(id -un)" "HOME=$HOME" "PATH=$PATH" "PGHOST=$source_socket" "PGPORT=$PGPORT" "PGUSER=postgres" "PGPASSWORD=$PGPASSWORD" "STAND_DB=$source_db" "$(command -v node)" supabase/tests/maintenance_v164_browser.cjs
# #995: run the external health checker against status returned by the real local DB.
PGHOST="$source_socket" PGDATABASE="$source_db" python3 -B scripts/ci/supabase-official-health-v164.py

# Freeze on the actual owner RPC and export using the supported encrypted tool.
ps "$source_socket" postgres "$source_db" -c "select set_config('request.jwt.claims','$owner_claim',false); select public.gimmi_maintenance_admin(true,now()+interval '10 minutes')"
ps "$source_socket" postgres "$source_db" -qAt -c "select gimmi_maintenance.active() and not exists(select from cron.job where active)" | grep -qx t
export GNUPGHOME="$tmp/gpg"; mkdir -m700 "$GNUPGHOME"
gpg --batch --pinentry-mode loopback --passphrase '' --quick-generate-key 'Synthetic fixture <fixture@example.test>' rsa2048 default 1d >/dev/null 2>&1
export GIMMI_RECIPIENT=$(gpg --with-colons --list-keys | awk -F: '$1=="fpr"{print $10;exit}')
gpg --batch --pinentry-mode loopback --passphrase '' --quick-add-key "$GIMMI_RECIPIENT" rsa2048 encr 1d >/dev/null 2>&1
PGHOST="$source_socket" PGUSER=postgres scripts/move-export-v164.sh "$source_db" "$tmp/export"
PGHOST="$source_socket" PGUSER=postgres scripts/move-export-v164.sh "dbname=$source_db" "$tmp/export-dsn"
(cd "$tmp/export"; sha256sum -c SHA256SUMS)
for part in 01-roles.tar 02-app.dump 03-service.sql 04-schedule.sql; do
  gpg --batch --pinentry-mode loopback --passphrase '' --decrypt "$tmp/export/$part.gpg" > "$tmp/$part"
done
# Role identities already come from the independent pinned image; apply only its
# portable settings. No source passwords or role creation are replayed.
tar -C "$tmp" -xf "$tmp/01-roles.tar" settings.sql
ps "$target_socket" supabase_admin "$target_db" -f "$tmp/settings.sql"
pg_restore -l "$tmp/02-app.dump" > "$tmp/full.list"
# Only pre-existing native cron and its real grant hook are excluded. All other
# application/service data and policies are restored exactly once from 02.
grep -vE ' EXTENSION - (pg_cron|dblink)( |$)| COMMENT - EXTENSION (pg_cron|dblink)( |$)| (ACL|COMMENT) - SCHEMA cron( |$)| (ACL|COMMENT|DEFAULT ACL) cron | SCHEMA - extensions( |$)| (FUNCTION|ACL|COMMENT) extensions .*grant_pg_cron_access| EVENT TRIGGER - gimmi_ci_cron_access( |$)| COMMENT - EVENT TRIGGER gimmi_ci_cron_access( |$)' "$tmp/full.list" > "$tmp/target.list"
# The source fixture archive has application-owned objects; the same restricted
# role restores them. The real cron extension remains owned by supabase_admin.
PGHOST="$target_socket" PGUSER=postgres PGDATABASE="$target_db" pg_restore --exit-on-error --no-owner -L "$tmp/target.list" -d "$target_db" "$tmp/02-app.dump"
ps "$target_socket" postgres "$target_db" -f "$tmp/fixture-api.sql"
# IDs deliberately advance on target before the name-based replay.
ps "$target_socket" postgres "$target_db" -c "select cron.unschedule(cron.schedule('ci-discard','0 0 1 1 *','select 1'))"
ps "$target_socket" postgres "$target_db" -f "$tmp/04-schedule.sql"
source_id=$(ps "$source_socket" postgres "$source_db" -qAt -c "select jobid from cron.job where jobname='gimmi-dispatch-v151'")
target_id=$(ps "$target_socket" postgres "$target_db" -qAt -c "select jobid from cron.job where jobname='gimmi-dispatch-v151'")
[[ -n "$source_id" && -n "$target_id" && "$source_id" != "$target_id" ]] || { echo 'Expected a different target cron ID'; exit 1; }
mkdir "$tmp/objects-source" "$tmp/objects-target"
printf 'synthetic object' > "$tmp/objects-source/example.txt"
cp "$tmp/objects-source/example.txt" "$tmp/objects-target/example.txt"
PGUSER=supabase_admin scripts/move-compare-v164.sh "host=$source_socket dbname=$source_db" "host=$target_socket dbname=$target_db" "$tmp/objects-source" "$tmp/objects-target"
ps "$target_socket" postgres "$target_db" -c "select set_config('request.jwt.claims','$owner_claim',false); select public.gimmi_maintenance_admin(false,null)"
ps "$target_socket" postgres "$target_db" -qAt -c "select not gimmi_maintenance.active() and exists(select from cron.job where jobname='gimmi-dispatch-v151' and active) and not exists(select from gimmi_maintenance.paused_jobs)" | grep -qx t
ps "$target_socket" postgres "$target_db" -c "select cron.schedule('gimmi-new-after-restore','0 0 1 1 *','select 1')"
echo 'OK: official Supabase PG17, native restricted cron, app read/write fences, CONTROL and health, encrypted independent restore, schedule resume'
