set local lock_timeout = '2s';
-- Preserve the existing queue and status RPC. Remember stable names for restored schedules.
alter table gimmi_maintenance.paused_jobs add column jobname text;
do $$ begin
 if to_regclass('cron.job') is not null then
   update gimmi_maintenance.paused_jobs p set jobname=j.jobname from cron.job j where j.jobid=p.jobid;
 end if;
end $$;
-- A previously paused but no longer identifiable job must be resolved rather than silently discarded.
alter table gimmi_maintenance.paused_jobs alter column jobname set not null;
alter table gimmi_maintenance.paused_jobs drop column jobid;
alter table gimmi_maintenance.paused_jobs add primary key(jobname);
create function gimmi_maintenance.install() returns void language plpgsql security definer set search_path='' set lock_timeout='2s' as $$
declare t record;
begin
 for t in select n.nspname,c.relname,c.oid from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where c.relkind in ('r','p') and not n.nspname like 'pg_%'
 and n.nspname not in ('information_schema','extensions','auth','storage','realtime','vault','net','cron','graphql','graphql_public','pgbouncer','pgsodium','pgsodium_masks','pgmq','supabase_functions','supabase_migrations','gimmi_maintenance','gimmi_runtime')
 loop
   if not exists(select from pg_trigger where tgrelid=t.oid and tgname='gimmi_maintenance_guard') then
     execute format('create trigger gimmi_maintenance_guard before insert or update or delete or truncate on %I.%I for each statement execute function gimmi_maintenance.guard()',t.nspname,t.relname);
   elsif exists(select from pg_trigger where tgrelid=t.oid and tgname='gimmi_maintenance_guard' and (tgfoid<>'gimmi_maintenance.guard()'::regprocedure or tgtype<>62)) then
     raise exception 'Неверное ограждение таблицы %.%',t.nspname,t.relname;
   elsif exists(select from pg_trigger where tgrelid=t.oid and tgname='gimmi_maintenance_guard' and tgenabled not in('O','A')) then
     execute format('alter table %I.%I enable trigger gimmi_maintenance_guard',t.nspname,t.relname);
   end if;
 end loop;
 if to_regclass('storage.objects') is not null then
   if not exists(select from pg_trigger where tgrelid=to_regclass('storage.objects') and tgname='gimmi_maintenance_guard') then
     create trigger gimmi_maintenance_guard before insert or update or delete or truncate on storage.objects for each statement execute function gimmi_maintenance.guard();
   elsif exists(select from pg_trigger where tgrelid=to_regclass('storage.objects') and tgname='gimmi_maintenance_guard' and (tgfoid<>'gimmi_maintenance.guard()'::regprocedure or tgtype<>62 or tgenabled not in('O','A'))) then
     raise exception 'Неверное ограждение storage.objects';
   end if;
 end if;
 if to_regclass('auth.users') is not null then
   if not exists(select from pg_trigger where tgrelid=to_regclass('auth.users') and tgname='gimmi_maintenance_guard') then
     create trigger gimmi_maintenance_guard before insert on auth.users for each statement execute function gimmi_maintenance.guard();
   elsif exists(select from pg_trigger where tgrelid=to_regclass('auth.users') and tgname='gimmi_maintenance_guard' and (tgfoid<>'gimmi_maintenance.guard()'::regprocedure or tgtype<>6 or tgenabled not in('O','A'))) then
     raise exception 'Неверное ограждение auth.users';
   end if;
 end if;
end $$;
revoke all on function gimmi_maintenance.install() from public,anon,authenticated,service_role;
select gimmi_maintenance.install();
create or replace function public.gimmi_maintenance_admin(p_enabled boolean,p_until timestamptz default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare old_on boolean; j record; j_id bigint; failed text[]:=array[]::text[];
begin
 if gimmi_v156_private.admin_level() is distinct from 'owner' then
    raise exception 'Только владелец может менять режим работ' using errcode='42501';
 end if;
 if p_enabled is null or (p_enabled and (p_until is null or p_until<=now() or p_until>now()+interval '24 hours')) then
    raise exception 'Укажи срок работ в ближайшие 24 часа' using errcode='22023';
 end if;
 -- Install missing triggers before taking the write fence: DML takes table locks before the shared advisory lock.
 if p_enabled then perform gimmi_maintenance.install(); end if;
 perform pg_catalog.pg_advisory_xact_lock(151,925);
 select enabled into old_on from gimmi_maintenance.state where singleton for update;
 -- Keep the names stable across a reconstructed schedule.
 if to_regclass('cron.job') is not null then
   if p_enabled then
     for j in select jobid,jobname from cron.job where active
         and (jobname like 'gimmi-%' or jobname like 'gimi-%' or jobname like 'hochu-%') order by jobname
     loop
       begin
         perform cron.alter_job(j.jobid,active:=false);
       exception when others then
         raise exception 'Не удалось остановить задачу: %',j.jobname using errcode='55000';
       end;
       insert into gimmi_maintenance.paused_jobs(jobname) values(j.jobname)
       on conflict(jobname) do nothing;
     end loop;
   else
     begin
       for j in select jobname from gimmi_maintenance.paused_jobs order by jobname loop
       begin
         select jobid into strict j_id from cron.job where jobname=j.jobname;
         perform cron.alter_job(j_id,active:=true);
         delete from gimmi_maintenance.paused_jobs where jobname=j.jobname;
       exception when others then
         failed:=array_append(failed,j.jobname);
       end;
       end loop;
       if cardinality(failed)>0 then raise exception 'Неполное восстановление расписания' using errcode='P0001'; end if;
     exception when raise_exception then
       -- The subtransaction rolled back every cron change. Keep the write fence and retry later.
       return public.gimmi_maintenance_status() || jsonb_build_object('failed_jobs',to_jsonb(failed));
     end;
   end if;
 elsif not p_enabled then
   select coalesce(array_agg(jobname order by jobname),array[]::text[]) into failed from gimmi_maintenance.paused_jobs;
 end if;
 if cardinality(failed)>0 then return public.gimmi_maintenance_status() || jsonb_build_object('failed_jobs',to_jsonb(failed)); end if;
 update gimmi_maintenance.state set enabled=p_enabled,until_at=case when p_enabled then p_until else null end,changed_at=now() where singleton;
 return public.gimmi_maintenance_status() || jsonb_build_object('failed_jobs',to_jsonb(failed));
end $$;
