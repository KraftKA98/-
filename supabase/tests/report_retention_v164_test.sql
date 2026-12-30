-- 922: copies only, terminal complaints over one year after reviewed_at; not before policy takes effect.
begin;
do $$
declare person uuid; old uuid := gen_random_uuid(); fresh uuid := gen_random_uuid(); pending uuid := gen_random_uuid(); late uuid := gen_random_uuid();
begin
  insert into auth.users(email) values ('retention-922@test.local') returning id into person;
  perform set_config('session_replication_role','replica',true);
  insert into public.hochu_reports(id,reporter_id,target_type,target_id,reason,status,reviewed_at,evidence)
  values (old,person,'request',gen_random_uuid(),'other','resolved',now()-interval '1 year 3 days','old copy'),
         (fresh,person,'request',gen_random_uuid(),'other','dismissed',now()-interval '11 months','fresh copy'),
         (pending,person,'request',gen_random_uuid(),'other','new',now()-interval '2 years','open copy'),
         (late,person,'request',gen_random_uuid(),'other','resolved',now()-interval '2 years','old copy');
  insert into gimmi_moderation.report_material(report_id,author_id,material) values
    (old,person,'{"text":"old"}'),(fresh,person,'{"text":"fresh"}'),(pending,person,'{"text":"open"}'),(late,person,'{"text":"late"}');
  perform set_config('session_replication_role','origin',true);
  update gimmi_v157_private.doc_revisions set revision = current_date, effective = current_date + 7 where doc='privacy';
  perform gimmi_moderation.cleanup_report_material();
  if (select count(*) from gimmi_moderation.report_material where report_id in (old,fresh,pending,late)) <> 4 then raise exception 'cleared before policy'; end if;
  update gimmi_v157_private.doc_revisions set revision = greatest(current_date, date '2026-12-30'), effective = current_date where doc='privacy';
  perform gimmi_moderation.cleanup_report_material();
  if exists (select 1 from gimmi_moderation.report_material where report_id in (old,late)) then raise exception 'old snapshots retained'; end if;
  if (select count(*) from public.hochu_reports where id in(old,late) and evidence is null and reviewed_at is not null) <> 2 then raise exception 'complaint removed or old evidence retained'; end if;
  if (select count(*) from gimmi_moderation.report_material where report_id in(fresh,pending)) <> 2 or
     (select count(*) from public.hochu_reports where id in(fresh,pending) and evidence is not null) <> 2 then raise exception 'fresh or open material deleted'; end if;
  if has_function_privilege('authenticated','gimmi_moderation.cleanup_report_material()','execute') then raise exception 'user can run cleanup'; end if;
  raise notice 'ok 922: year after decision, no deletion of open complaints, no pre-effective cleanup';
end $$;
rollback;
