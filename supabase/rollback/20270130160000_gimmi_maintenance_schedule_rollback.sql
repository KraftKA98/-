set local lock_timeout = '2s';
do $$ begin
 if gimmi_maintenance.active() or exists(select from gimmi_maintenance.paused_jobs) then
   raise exception 'Завершите работы и восстановите расписание перед откатом';
 end if;
end $$;
create or replace function public.gimmi_maintenance_admin(p_enabled boolean,p_until timestamptz default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare old_on boolean; j record;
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
     for j in select jobid from gimmi_maintenance.paused_jobs loop perform cron.alter_job(j.jobid,active:=false); end loop;
   elsif not p_enabled and old_on then
     for j in select jobid from gimmi_maintenance.paused_jobs loop perform cron.alter_job(j.jobid,active:=true); end loop;
     delete from gimmi_maintenance.paused_jobs;
   end if;
 end if;
 update gimmi_maintenance.state set enabled=p_enabled,until_at=case when p_enabled then p_until else null end,changed_at=now() where singleton;
 return public.gimmi_maintenance_status();
end $$;
drop function gimmi_maintenance.install();
alter table gimmi_maintenance.paused_jobs drop column jobname;
alter table gimmi_maintenance.paused_jobs add column jobid bigint primary key;
-- Keep existing guard triggers: removing a guard would weaken the freeze.
