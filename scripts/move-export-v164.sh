#!/bin/bash
# Prepare an encrypted four-part transfer set on a trusted host.
set -euo pipefail
umask 077
db=${1:?database}; out=${2:?private output dir}; recipient=${GIMMI_RECIPIENT:?offline GPG fingerprint}
[[ "$recipient" =~ ^[A-Fa-f0-9]{40}$ && ! -e "$out" ]] || exit 2
mkdir -m 700 "$out"
root=$(dirname "$(realpath "$0")")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
seal() { gpg --batch --trust-model always --recipient "$recipient" --output "$out/$1.gpg" --encrypt; }
# 1 role definitions without passwords and separately portable role settings.
# pg_dumpall differs from pg_dump: a plain database name is not a conninfo string.
# postgres URI and keyword DSN work unchanged; a plain name is passed through PGDATABASE.
if [[ "$db" == postgres://* || "$db" == postgresql://* || "$db" == *=* ]]; then
 pg_dumpall --dbname="$db" --roles-only --no-role-passwords > "$tmp/roles.sql"
else
 PGDATABASE="$db" pg_dumpall --roles-only --no-role-passwords > "$tmp/roles.sql"
fi
"$root/role-settings-v164.sh" sql "$db" > "$tmp/settings.sql"
tar -C "$tmp" -cf - roles.sql settings.sql | seal 01-roles.tar
# 2 all structures/data, excluding nonportable vault/network and ephemeral histories; managed schema baseline reviewed at restore.
pg_dump "$db" -Fc --exclude-schema=vault --exclude-schema=net --exclude-schema=cron > "$tmp/app.dump"
seal 02-app.dump < "$tmp/app.dump"
# 3 service table policies/triggers are available in a distinct reviewed TOC, not automatically duplicated.
pg_restore -l "$tmp/app.dump" > "$tmp/restore.list"
grep -E ' (POLICY|TRIGGER|ROW SECURITY) (auth|storage|realtime) ' "$tmp/restore.list" > "$tmp/service.list" || [[ $? == 1 ]]
if [[ -s "$tmp/service.list" ]]; then
 pg_restore -L "$tmp/service.list" --file="$tmp/service.sql" "$tmp/app.dump"
else printf '%s\n' '-- no service table policies/triggers in source' > "$tmp/service.sql"; fi
seal 03-service.sql < "$tmp/service.sql"
# 4 cron schedule is separate; keep disabled until final verification. Do not log commands.
if [[ $(psql "$db" -XAt -v ON_ERROR_STOP=1 -c "select to_regclass('cron.job') is not null") == t ]]; then
 # pg_cron table writes are not portable. Replay jobs with supported API, allocating fresh ids.
 # The destination stays frozen until verification; only originally active jobs will resume.
 psql "$db" -XqAt -v ON_ERROR_STOP=1 <<'SQL' > "$tmp/schedule.sql"
do $$ begin
 if exists(select from cron.job where jobname is null or username is distinct from current_user or database is distinct from current_database()
    or nodename not in ('','localhost','127.0.0.1','::1')) then
   raise exception 'Расписание содержит задачи, требующие отдельного восстановления владельцем';
 end if;
 if exists(select from cron.job where active) then
   raise exception 'Перед выгрузкой остановите все задачи и проверьте список возобновления';
 end if;
end $$;
select format('select cron.alter_job(cron.schedule(%L,%L,%L), active := false);',jobname,schedule,command)
from cron.job order by jobname;
SQL
 seal 04-schedule.sql < "$tmp/schedule.sql"
else printf '%s\n' '-- no cron.job on source' | seal 04-schedule.sql; fi
# Vault secret names only. Never export decrypted secrets.
if [[ $(psql "$db" -XAt -v ON_ERROR_STOP=1 -c "select to_regclass('vault.secrets') is not null") == t ]]; then
 psql "$db" -XAt -v ON_ERROR_STOP=1 -c "select name from vault.secrets order by name" | seal secret-names.txt
fi
(cd "$out"; sha256sum *.gpg > SHA256SUMS)
