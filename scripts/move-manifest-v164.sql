-- Deterministic, no raw row/secret output. System schemas and operational
-- histories are excluded; their definitions remain checked where applicable.
WITH objects AS (
 select 'table' k,n.nspname||'.'||c.relname name,jsonb_build_array(c.relkind,c.relrowsecurity,c.relforcerowsecurity,pg_get_userbyid(c.relowner),c.relacl) v
 from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p','v','m','S') and n.nspname !~ '^pg_' and n.nspname not in ('information_schema','vault','net')
 union all
 select 'column',n.nspname||'.'||c.relname||'.'||a.attname,jsonb_build_array(a.attnum,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,pg_get_expr(d.adbin,d.adrelid),a.attacl)
 from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum
 where a.attnum>0 and not a.attisdropped and c.relkind in ('r','p','v','m') and n.nspname !~ '^pg_' and n.nspname not in ('information_schema','vault','net')
 union all
 select 'sequence',schemaname||'.'||sequencename,jsonb_build_array(data_type,start_value,min_value,max_value,increment_by,cycle,cache_size,last_value) from pg_sequences where schemaname !~ '^pg_' and schemaname not in ('information_schema','vault','net')
 union all
 select 'view',n.nspname||'.'||c.relname,to_jsonb(pg_get_viewdef(c.oid,true)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('v','m') and n.nspname !~ '^pg_' and n.nspname not in ('information_schema','vault','net')
 union all
 select 'default-acl',pg_get_userbyid(d.defaclrole)||':'||coalesce(n.nspname,'*')||':'||d.defaclobjtype::text,jsonb_build_array(d.defaclacl) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace
 union all
 select 'function',n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',jsonb_build_array(pg_get_functiondef(p.oid),pg_get_userbyid(p.proowner),p.proacl)
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.prokind in ('f','p') and n.nspname !~ '^pg_' and n.nspname not in ('information_schema','vault','net')
 union all
 select 'policy',schemaname||'.'||tablename||'.'||policyname,jsonb_build_array(permissive,roles,cmd,qual,with_check) from pg_policies where schemaname not in ('vault','net')
 union all
 select 'trigger',n.nspname||'.'||c.relname||'.'||t.tgname,jsonb_build_array(pg_get_triggerdef(t.oid),t.tgenabled) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and n.nspname !~ '^pg_' and n.nspname not in ('information_schema','vault','net')
 union all
 select 'constraint',n.nspname||'.'||c.relname||'.'||co.conname,jsonb_build_array(pg_get_constraintdef(co.oid),co.convalidated)
 from pg_constraint co join pg_class c on c.oid=co.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname !~ '^pg_' and n.nspname not in ('information_schema','vault','net')
 union all
 select 'index',schemaname||'.'||indexname,to_jsonb(indexdef) from pg_indexes where schemaname !~ '^pg_' and schemaname not in ('information_schema','vault','net')
 union all
 select 'schema',nspname,jsonb_build_array(pg_get_userbyid(nspowner),nspacl) from pg_namespace where nspname !~ '^pg_' and nspname not in ('information_schema','vault','net')
 union all
 select 'setting',coalesce(r.rolname,'*')||':'||case when s.setdatabase=0 then 'role' else 'database' end||':'||split_part(c,'=',1),to_jsonb(c)
 from pg_db_role_setting s left join pg_roles r on r.oid=s.setrole cross join lateral unnest(s.setconfig) c where s.setdatabase in (0,(select oid from pg_database where datname=current_database()))
 union all
 select 'role',rolname,jsonb_build_array(rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolconnlimit,rolvaliduntil,rolbypassrls) from pg_roles where rolname !~ '^pg_'
 union all
 select 'membership',pg_get_userbyid(roleid)||':'||pg_get_userbyid(member)||':'||pg_get_userbyid(grantor),jsonb_build_array(admin_option,inherit_option,set_option) from pg_auth_members
)
select k||'|'||name||'|'||encode(sha256(convert_to(v::text,'UTF8')),'hex') from objects order by k,name,v::text;
