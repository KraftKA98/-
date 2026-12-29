#!/bin/bash
# Export non-secret, portable PostgREST access-gate settings only.
# DB-specific role settings target current_database(), never a source DB name.
set -euo pipefail
mode=${1:?sql or manifest}; db=${2:?database connection}
query="select r.rolname, case when s.setdatabase=0 then 'role' else 'database' end scope,
 split_part(c,'=',1) name, substring(c from position('=' in c)+1) value
 from pg_db_role_setting s join pg_roles r on r.oid=s.setrole
 cross join lateral unnest(s.setconfig) c
 where s.setdatabase in (0,(select oid from pg_database where datname=current_database()))
 and lower(split_part(c,'=',1)) in ('pgrst.db_pre_request','pgrst.db_schemas','pgrst.db_extra_search_path','search_path','statement_timeout','lock_timeout','idle_in_transaction_session_timeout','timezone')"
case "$mode" in
manifest) psql "$db" -XAt -v ON_ERROR_STOP=1 -c "select jsonb_build_array(rolname,scope,name,value) from ($query) x order by rolname,scope,name";;
sql) psql "$db" -XAt -v ON_ERROR_STOP=1 -c "select format('DO \$role_setting\$ BEGIN PERFORM set_config(%L,%L,true); EXECUTE format(%L,%L%s); END \$role_setting\$;', name, value, case when scope='role' then 'ALTER ROLE %I SET %I FROM CURRENT' else 'ALTER ROLE %I IN DATABASE %I SET %I FROM CURRENT' end,rolname,case when scope='role' then format(',%L',name) else format(',current_database(),%L',name) end) from ($query) x order by rolname,scope,name";;
*) exit 2;;
esac
