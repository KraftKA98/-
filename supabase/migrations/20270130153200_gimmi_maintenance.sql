-- Owner-controlled write freeze. Disabled initially; disabling is always explicit.
set local lock_timeout = '2s';
create schema gimmi_maintenance;
insert into gimmi_core.modules(schema_name,domain,deletion,title) values('gimmi_maintenance','ops','none','Режим работ и приостановка фоновых задач');
revoke all on schema gimmi_maintenance from public, anon, authenticated;
create table gimmi_maintenance.state(
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  until_at timestamptz,
  changed_at timestamptz not null default now(),
  check(not enabled or until_at is not null)
);
insert into gimmi_maintenance.state default values;
create table gimmi_maintenance.paused_jobs(jobid bigint primary key);
alter table gimmi_maintenance.state enable row level security;
alter table gimmi_maintenance.paused_jobs enable row level security;
revoke all on all tables in schema gimmi_maintenance from public, anon, authenticated, service_role;
create function gimmi_maintenance.active() returns boolean language sql stable security definer set search_path='' as $$
 select enabled from gimmi_maintenance.state where singleton
$$;
create function gimmi_maintenance.deny() returns void language plpgsql stable security definer set search_path='' as $$
begin
 if gimmi_maintenance.active() then
   raise exception 'Идут работы. Смотреть можно, публиковать — чуть позже.' using errcode='P0001',hint='maintenance';
 end if;
end $$;
create function gimmi_maintenance.guard() returns trigger language plpgsql security definer set search_path='' as $$
declare locked boolean;
begin
 -- Serialize the fence with all active writes, including service-role/background jobs.
 perform pg_catalog.pg_advisory_xact_lock_shared(151, 925);
 select enabled into locked from gimmi_maintenance.state where singleton for share;
 if locked then raise exception 'Идут работы. Смотреть можно, публиковать — чуть позже.' using errcode='P0001',hint='maintenance'; end if;
 return null;
end $$;
revoke all on all functions in schema gimmi_maintenance from public, anon, authenticated;
-- Guard every application and storage data table, including SQL RPC writes. Auth session
-- data and Realtime delivery metadata stay operational. New registration is blocked separately.
do $install$
declare t record;
begin
 for t in select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where c.relkind in ('r','p') and not n.nspname like 'pg_%'
 and n.nspname not in ('information_schema','extensions','auth','storage','realtime','vault','net','cron','graphql','graphql_public','pgbouncer','pgsodium','pgsodium_masks','pgmq','supabase_functions','supabase_migrations','gimmi_maintenance','gimmi_runtime')
 loop
   execute format('create trigger gimmi_maintenance_guard before insert or update or delete or truncate on %I.%I for each statement execute function gimmi_maintenance.guard()',t.nspname,t.relname);
 end loop;
 if to_regclass('storage.objects') is not null then
   create trigger gimmi_maintenance_guard before insert or update or delete or truncate on storage.objects for each statement execute function gimmi_maintenance.guard();
 end if;
 if to_regclass('auth.users') is not null then
   create trigger gimmi_maintenance_guard before insert on auth.users for each statement execute function gimmi_maintenance.guard();
 end if;
end $install$;
-- Keep the existing session checks intact. HTTP table writes also fail before execution;
-- RPC reads (normally POST) remain usable and database triggers fence actual writes.
do $patch$
declare v text:=pg_get_functiondef('gimmi_access.pre_request()'::regprocedure);
 a constant text:=$s$  if v = 'ok' then return; end if;$s$;
 b constant text:=$s$  if v = 'ok' then
    if pg_catalog.current_setting('request.method',true) in ('POST','PATCH','PUT','DELETE')
       and coalesce(pg_catalog.current_setting('request.path',true),'') not like '/rpc/%' then
      perform gimmi_maintenance.deny();
    end if;
    return;
  end if;$s$;
begin
 if position(a in v)=0 then raise exception 'Missing pre_request anchor'; end if;
 execute replace(v,a,b);
end $patch$;
create function public.gimmi_maintenance_status() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('enabled',enabled,'until_at',until_at,'changed_at',changed_at,'overdue',enabled and until_at < now()) from gimmi_maintenance.state where singleton
$$;
revoke all on function public.gimmi_maintenance_status() from public;
-- Гостю требуется сообщение об обслуживании; функция отдаёт только общее состояние и время.
grant execute on function public.gimmi_maintenance_status() to anon,authenticated,service_role;
-- Public maintenance status rides the existing startup request; no additional HTTP
-- request is needed for guests or authenticated visitors. Keep the separate RPC for polling.
do $boot$
declare v text:=pg_get_functiondef('public.gimmi_home_bootstrap_v156(integer)'::regprocedure);
 a constant text:=$s$    'v', 156,$s$;
 b constant text:=$s$    'maintenance',public.gimmi_maintenance_status(),
$s$;
begin
 if position(a in v)=0 then raise exception 'Missing bootstrap anchor'; end if;
 if position(b in v)=0 then execute replace(v,a,b||a); end if;
end $boot$;
create function public.gimmi_maintenance_admin(p_enabled boolean,p_until timestamptz default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare old_on boolean;
begin
 if gimmi_v156_private.admin_level() is distinct from 'owner' then
    raise exception 'Только владелец может менять режим работ' using errcode='42501';
 end if;
 if p_enabled is null or (p_enabled and (p_until is null or p_until<=now() or p_until>now()+interval '24 hours')) then
    raise exception 'Укажи срок работ в ближайшие 24 часа' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(151,925);
 select enabled into old_on from gimmi_maintenance.state where singleton for update;
 -- No job is deleted; restore only previously enabled GIMMI site jobs.
 if to_regclass('cron.job') is not null then
   if p_enabled and not old_on then
     insert into gimmi_maintenance.paused_jobs(jobid)
       select jobid from cron.job where active and (jobname like 'gimmi-%' or jobname like 'gimi-%' or jobname like 'hochu-%');
     update cron.job set active=false where jobid in(select jobid from gimmi_maintenance.paused_jobs);
   elsif not p_enabled and old_on then
     update cron.job set active=true where jobid in(select jobid from gimmi_maintenance.paused_jobs);
     delete from gimmi_maintenance.paused_jobs;
   end if;
 end if;
 update gimmi_maintenance.state set enabled=p_enabled,until_at=case when p_enabled then p_until else null end,changed_at=now() where singleton;
 return public.gimmi_maintenance_status();
end $$;
revoke all on function public.gimmi_maintenance_admin(boolean,timestamptz) from public,anon;
grant execute on function public.gimmi_maintenance_admin(boolean,timestamptz) to authenticated;
