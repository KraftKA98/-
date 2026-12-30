do $rollback$
declare t record; v text;
 b constant text:=$s$  if v = 'ok' then
    if pg_catalog.current_setting('request.method',true) in ('POST','PATCH','PUT','DELETE')
       and coalesce(pg_catalog.current_setting('request.path',true),'') not like '/rpc/%' then
      perform gimmi_maintenance.deny();
    end if;
    return;
  end if;$s$;
begin
 perform pg_catalog.pg_advisory_xact_lock(151,925);
 if to_regclass('cron.job') is not null then
   for t in select jobid from gimmi_maintenance.paused_jobs loop
     perform cron.alter_job(t.jobid,active:=true);
   end loop;
 end if;
 for t in select n.nspname,c.relname from pg_trigger g join pg_class c on c.oid=g.tgrelid join pg_namespace n on n.oid=c.relnamespace where g.tgname='gimmi_maintenance_guard' loop
   execute format('drop trigger gimmi_maintenance_guard on %I.%I',t.nspname,t.relname);
 end loop;
 v:=pg_get_functiondef('gimmi_access.pre_request()'::regprocedure);
 if position(b in v)=0 then raise exception 'Missing maintenance pre_request anchor'; end if;
 execute replace(v,b,'  if v = ''ok'' then return; end if;');
end $rollback$;
drop function public.gimmi_maintenance_admin(boolean,timestamptz);
do $boot$
declare v text:=pg_get_functiondef('public.gimmi_home_bootstrap_v156(integer)'::regprocedure);
 b constant text:=$s$    'maintenance',public.gimmi_maintenance_status(),
$s$;
begin
 if position(b in v)=0 then raise exception 'Missing maintenance bootstrap anchor'; end if;
 execute replace(v,b,'');
end $boot$;
drop function public.gimmi_maintenance_status();
drop schema gimmi_maintenance cascade;

delete from gimmi_core.modules where schema_name='gimmi_maintenance';
