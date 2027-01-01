#!/bin/bash
# Настройки, которых нет в обычной выгрузке базы: у ролей и (OPS-008) у самой базы. Без секретов: только перечисленные имена.
#   role-settings-v164.sh sql БАЗА       — команды восстановления; имя прежней базы в них не записано
#   role-settings-v164.sh manifest БАЗА  — перечень для сверки
#   role-settings-v164.sh other БАЗА     — имена настроек вне перечня (без значений): их восстанавливают руками
set -euo pipefail
mode=${1:?sql, manifest or other}; db=${2:?database connection}
known="('pgrst.db_pre_request','pgrst.db_schemas','pgrst.db_extra_search_path','search_path','statement_timeout','lock_timeout','idle_in_transaction_session_timeout','timezone')"
# scope: role — у роли везде; database — у роли в этой базе; base — у базы целиком (роль — *).
from="select coalesce(r.rolname,'*') rolname, case when s.setrole=0 then 'base' when s.setdatabase=0 then 'role' else 'database' end scope,
 split_part(c,'=',1) name, substring(c from position('=' in c)+1) value
 from pg_db_role_setting s left join pg_roles r on r.oid=s.setrole
 cross join lateral unnest(s.setconfig) c
 where s.setdatabase in (0,(select oid from pg_database where datname=current_database())) and (s.setrole<>0 or s.setdatabase<>0)"
query="$from and lower(split_part(c,'=',1)) in $known"
case "$mode" in
manifest) psql "$db" -XAt -v ON_ERROR_STOP=1 -c "select jsonb_build_array(rolname,scope,name,value) from ($query) x order by rolname,scope,name";;
sql) psql "$db" -XAt -v ON_ERROR_STOP=1 -c "select format('DO \$role_setting\$ BEGIN PERFORM set_config(%L,%L,true); EXECUTE format(%L,%s); END \$role_setting\$;', name, value,
  case scope when 'role' then 'ALTER ROLE %I SET %I FROM CURRENT' when 'database' then 'ALTER ROLE %I IN DATABASE %I SET %I FROM CURRENT' else 'ALTER DATABASE %I SET %I FROM CURRENT' end,
  case scope when 'role' then format('%L,%L',rolname,name) when 'database' then format('%L,current_database(),%L',rolname,name) else format('current_database(),%L',name) end)
  from ($query) x order by rolname,scope,name";;
other) psql "$db" -XAt -v ON_ERROR_STOP=1 -c "select distinct scope||' '||rolname||' '||name from ($from and lower(split_part(c,'=',1)) not in $known) x order by 1";;
*) exit 2;;
esac
