-- Детерминированная сверка: наружу только имена объектов и хэши; данные/секреты не выводятся.
-- NULL ACL означает стандартные права владельца, а пустой ACL — отсутствие прав.
-- Разбор имён функций/типов должен быть одинаков при разных настройках целевой базы.
\set QUIET 1
SET search_path = pg_catalog;
\unset QUIET
WITH relations AS (
 select c.*, n.nspname, n.nspname||'.'||c.relname as qualified
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where c.relkind in ('r','p','v','m','S','c') and n.nspname !~ '^pg_' and n.nspname not in ('information_schema','vault','net')
   -- Дневные разделы Realtime площадка создаёт и удаляет сама.
   and not (n.nspname = 'realtime' and c.relispartition)
), service(name) AS ( -- схемы площадки: триггеры на их таблицах, не вызывающие функций ГИММИ, — служебное окружение
 select unnest(array['auth','storage','realtime','cron','extensions','graphql','graphql_public','pgbouncer','supabase_functions','supabase_migrations','pgsodium','pgsodium_masks','pgmq'])
), objects AS (
 select 'table' k,c.qualified name,jsonb_build_array(c.relkind,c.relrowsecurity,c.relforcerowsecurity,pg_get_userbyid(c.relowner),
   coalesce((select jsonb_agg(jsonb_build_array(pg_get_userbyid(grantor),case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end,privilege_type,is_grantable) order by grantor::regrole::text,case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end,privilege_type,is_grantable) from aclexplode(coalesce(c.relacl,acldefault(case when c.relkind='S' then 's'::"char" else 'r'::"char" end,c.relowner)))), '[]'::jsonb),
   c.relreplident,array(select unnest(c.reloptions) order by 1)) v
 from relations c
 union all
 select 'column',c.qualified||'.'||a.attname,jsonb_build_array(row_number() over(partition by c.oid order by a.attnum),format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,pg_get_expr(d.adbin,d.adrelid),
   coalesce((select jsonb_agg(jsonb_build_array(pg_get_userbyid(grantor),case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end,privilege_type,is_grantable) order by grantor::regrole::text,case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end,privilege_type,is_grantable) from aclexplode(coalesce(a.attacl,acldefault('c',c.relowner)))), '[]'::jsonb))
 from pg_attribute a join relations c on c.oid=a.attrelid left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum
 where a.attnum>0 and not a.attisdropped and c.relkind in ('r','p','v','m','c')
 union all
 select 'sequence',schemaname||'.'||sequencename,jsonb_build_array(data_type,start_value,min_value,max_value,increment_by,cycle,cache_size,case when schemaname in ('cron','auth','realtime') then null else last_value end) from pg_sequences where schemaname !~ '^pg_' and schemaname not in ('information_schema','vault','net')
 union all
 select 'view',c.qualified,to_jsonb(pg_get_viewdef(c.oid,true)) from relations c where c.relkind in ('v','m')
 union all
 select 'default-acl',pg_get_userbyid(d.defaclrole)||':'||coalesce(n.nspname,'*')||':'||d.defaclobjtype::text,
   coalesce((select jsonb_agg(jsonb_build_array(pg_get_userbyid(grantor),case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end,privilege_type,is_grantable) order by grantor::regrole::text,case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end,privilege_type,is_grantable) from aclexplode(d.defaclacl)), '[]'::jsonb)
 from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace
 union all
 select 'function',n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',jsonb_build_array(pg_get_functiondef(p.oid),pg_get_userbyid(p.proowner),
   coalesce((select jsonb_agg(jsonb_build_array(pg_get_userbyid(grantor),case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end,privilege_type,is_grantable) order by grantor::regrole::text,case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end,privilege_type,is_grantable) from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner)))), '[]'::jsonb))
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.prokind in ('f','p') and n.nspname !~ '^pg_' and n.nspname not in ('information_schema','vault','net')
 union all
 select 'policy',schemaname||'.'||tablename||'.'||policyname,jsonb_build_array(permissive,array(select unnest(roles) order by 1),cmd,qual,with_check) from pg_policies where schemaname not in ('vault','net')
 union all
 select case when c.nspname in (select name from service) and f.pronamespace::regnamespace::text in (select name from service) then 'service-trigger' else 'trigger' end,
   c.qualified||'.'||t.tgname,jsonb_build_array(pg_get_triggerdef(t.oid),t.tgenabled) from pg_trigger t join relations c on c.oid=t.tgrelid join pg_proc f on f.oid=t.tgfoid where not t.tgisinternal
 union all
 select 'constraint',c.qualified||'.'||co.conname,jsonb_build_array(pg_get_constraintdef(co.oid),co.convalidated)
 from pg_constraint co join relations c on c.oid=co.conrelid
 union all
 select 'type-constraint',n.nspname||'.'||t.typname||'.'||co.conname,jsonb_build_array(pg_get_constraintdef(co.oid),co.convalidated)
 from pg_constraint co join pg_type t on t.oid=co.contypid join pg_namespace n on n.oid=t.typnamespace where n.nspname !~ '^pg_' and n.nspname not in ('information_schema','vault','net')
 union all
 select 'index',schemaname||'.'||indexname,to_jsonb(indexdef) from pg_indexes where schemaname !~ '^pg_' and schemaname not in ('information_schema','vault','net')
   and not (schemaname='realtime' and tablename ~ '^messages_')
 union all
 select 'schema',nspname,jsonb_build_array(pg_get_userbyid(nspowner),
   coalesce((select jsonb_agg(jsonb_build_array(pg_get_userbyid(grantor),case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end,privilege_type,is_grantable) order by grantor::regrole::text,case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end,privilege_type,is_grantable) from aclexplode(coalesce(nspacl,acldefault('n',nspowner)))), '[]'::jsonb))
 from pg_namespace where nspname !~ '^pg_' and nspname not in ('information_schema','vault','net')
 union all
 select 'type',n.nspname||'.'||t.typname,jsonb_build_array(t.typtype, t.typcategory, pg_get_userbyid(t.typowner),
   case when t.typbasetype<>0 then format_type(t.typbasetype,t.typtypmod) end,t.typnotnull,t.typdefault,
   coalesce((select jsonb_agg(e.enumlabel order by e.enumsortorder) from pg_enum e where e.enumtypid=t.oid),'[]'::jsonb),
   coalesce((select jsonb_agg(jsonb_build_array(pg_get_userbyid(grantor),case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end,privilege_type,is_grantable) order by grantor::regrole::text,case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end,privilege_type,is_grantable) from aclexplode(coalesce(t.typacl,acldefault('T',t.typowner)))), '[]'::jsonb))
 from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname !~ '^pg_' and n.nspname not in ('information_schema','vault','net') and t.typtype in ('b','c','d','e','r','m')
   and not exists(select from pg_class c where c.oid=t.typrelid and c.relispartition and n.nspname='realtime') and not (t.typelem<>0 and t.typcategory='A')
 union all
 select 'extension',e.extname,jsonb_build_array(e.extversion,n.nspname,e.extrelocatable) from pg_extension e join pg_namespace n on n.oid=e.extnamespace
 union all
 -- Служебные публикации провайдера могут отличаться; проверяем публикацию чатов ГИММИ.
 select 'publication',pubname,jsonb_build_array(pg_get_userbyid(pubowner),puballtables,pubinsert,pubupdate,pubdelete,pubtruncate,pubviaroot) from pg_publication where pubname='supabase_realtime'
 union all
 select 'publication-table',pubname||'.'||schemaname||'.'||tablename,jsonb_build_array(attnames,rowfilter) from pg_publication_tables where pubname='supabase_realtime'
 union all
 select 'publication-schema',p.pubname||'.'||n.nspname,'true'::jsonb from pg_publication_namespace pn join pg_publication p on p.oid=pn.pnpubid join pg_namespace n on n.oid=pn.pnnspid where p.pubname='supabase_realtime'
 union all
 select 'event-trigger',evtname,jsonb_build_array(evtevent,evtenabled,pg_get_userbyid(evtowner),evtfoid::regprocedure::text,array(select unnest(evttags) order by 1)) from pg_event_trigger
 union all
 select 'setting',coalesce(r.rolname,'*')||':'||case when s.setdatabase=0 then 'role' else 'database' end||':'||split_part(c,'=',1),to_jsonb(c)
 from pg_db_role_setting s left join pg_roles r on r.oid=s.setrole cross join lateral unnest(s.setconfig) c where s.setdatabase in (0,(select oid from pg_database where datname=current_database()))
 union all
 select 'role',rolname,jsonb_build_array(rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolconnlimit,rolvaliduntil,rolbypassrls) from pg_roles where rolname !~ '^pg_'
 union all
 select 'membership',pg_get_userbyid(roleid)||':'||pg_get_userbyid(member)||':'||pg_get_userbyid(grantor),jsonb_build_array(admin_option,inherit_option,set_option) from pg_auth_members
)
select k||'|'||name||'|'||encode(sha256(convert_to(v::text,'UTF8')),'hex') from objects order by k,name,v::text;
