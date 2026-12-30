-- Isolated stand only. Verify real application table fences, authenticated/public reads and rollback.
begin;
-- Ordinary CI models restricted ownership. The official image uses the real postgres
-- definer and real pg_cron; never grant it synthetic rights or replace the definer.
\if :{?GIMMI_OFFICIAL}
select set_config('gimmi.test_official','true',true);
do $$ begin
  if (select rolsuper from pg_roles where rolname='postgres') then raise exception 'Official postgres is superuser'; end if;
  if (select proowner::regrole::text from pg_proc where oid='public.gimmi_maintenance_admin(boolean,timestamptz)'::regprocedure)<>'postgres' then raise exception 'Wrong official maintenance definer';end if;
  execute 'set local role postgres';
  begin
    update cron.job set active=false where false;
    raise exception 'Official postgres directly wrote cron.job';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';
end $$;
\else
select set_config('gimmi.test_official','false',true);
-- Exercise the maintenance implementation with a restricted definer, not the superuser that built the stand.
create role maintenance_test_owner nologin;
grant usage on schema gimmi_maintenance,gimmi_v156_private,cron to maintenance_test_owner;
grant select,insert,update,delete on gimmi_maintenance.state,gimmi_maintenance.paused_jobs to maintenance_test_owner;
grant select on cron.job to maintenance_test_owner;
grant execute on function gimmi_maintenance.install(),gimmi_maintenance.active(),public.gimmi_maintenance_status(),gimmi_v156_private.admin_level() to maintenance_test_owner;
-- State and schedule tables retain RLS; mimic the existing hosted definer's table ownership privileges.
alter role maintenance_test_owner bypassrls;
alter function public.gimmi_maintenance_admin(boolean,timestamptz) owner to maintenance_test_owner;
do $$
begin
  execute 'set local role maintenance_test_owner';
  begin
    update cron.job set active=false where false;
    raise exception 'Restricted role directly wrote cron.job';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';
end $$;
\endif
do $$
declare uid uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid(); winner uuid:=gen_random_uuid(); state jsonb; rid uuid; mid uuid; expired_mid uuid; offer_id uuid; winning_offer uuid; before_diagnostics bigint; before_visits bigint; before_sessions bigint; t record; n int:=0; sql text; denied bool;
  official boolean:=current_setting('gimmi.test_official')='true'; old_job bigint:=9000925; off_job bigint:=9000926; restored_job bigint:=9000930;
begin
  if exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where c.relkind in ('r','p') and n.nspname !~ '^pg_' and n.nspname not in
    ('information_schema','extensions','auth','storage','realtime','vault','net','cron','graphql','graphql_public','pgbouncer','pgsodium','pgsodium_masks','pgmq','supabase_functions','supabase_migrations','gimmi_maintenance','gimmi_runtime')
    and not exists(select from pg_trigger where tgrelid=c.oid and tgname='gimmi_maintenance_guard' and tgfoid='gimmi_maintenance.guard()'::regprocedure and tgtype=62 and tgenabled in('O','A'))) then raise exception 'Unguarded application relation'; end if;
  if (public.gimmi_maintenance_status()->>'enabled')::boolean then raise exception 'Maintenance must default off'; end if;
  if (public.gimmi_home_bootstrap_v156(1)->'maintenance') is distinct from public.gimmi_maintenance_status() then
    raise exception 'Initial bootstrap maintenance differs from public status';
  end if;
  insert into auth.users(id,email) values(uid,'maintenance-owner@example.test'),(stranger,'maintenance-other@example.test'),(winner,'maintenance-winner@example.test');
  insert into public.hochu_owners(user_id) values(uid);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated','aal','aal2')::text,true);
  insert into public.requests(buyer_id,title,description,category,city,budget) values(uid,'Проверка режима работ','Описание тестового желания','Электроника','Екатеринбург',1000) returning id into rid;
  insert into public.profiles(id,display_name,city) select v,'Тестовый продавец','Екатеринбург' from unnest(array[stranger,winner,uid]) v on conflict do nothing;
  perform gimmi_v157_private.record_consents(stranger,array['terms','rules','consent','privacy'],'email',null);
  perform gimmi_v157_private.record_consents(winner,array['terms','rules','consent','privacy'],'email',null);
  perform gimmi_v157_private.record_consents(uid,array['terms','rules','consent','privacy'],'email',null);
  -- Synthetic data setup only; do not bypass triggers when testing the freeze.
  set local session_replication_role=replica;
  insert into public.offers(request_id,seller_id,price,description) values(rid,stranger,900,'Тестовый товар') returning id into offer_id;
  insert into public.offers(request_id,seller_id,price,description) values(rid,winner,950,'Тестовый товар') returning id into winning_offer;
  insert into public.deals(request_id,offer_id,buyer_id,seller_id,status) values(rid,winning_offer,uid,winner,'selected');
  insert into gimi_meet_private.meets(author_id,title,format,city,needed) values(stranger,'Встреча для режима работ','football','Екатеринбург',3) returning id into mid;
  insert into gimi_meet_private.meets(author_id,title,format,city,needed,created_at,expires_at) values(stranger,'Просроченная встреча для режима работ','football','Екатеринбург',3,now()-interval '2 days',now()-interval '1 day') returning id into expired_mid;
  set local session_replication_role=origin;
  if not gimmi_reoffer.eligible(offer_id,stranger) then raise exception 'Reoffer fixture is not eligible'; end if;
  update gimmi_v156_private.flags set enabled=true where key='utm_sources';
  select count(*) into before_diagnostics from gimi_launch_private.diagnostics;
  select count(*) into before_visits from gimmi_v156_private.visits;
  select count(*) into before_sessions from gimmi_v156_private.sessions;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',stranger,'role','authenticated')::text,true);
  denied:=false;
  begin perform public.gimmi_maintenance_admin(true,now()+interval '10 min'); exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'Non-owner turned on maintenance'; end if;
  if official then
    execute 'set local role postgres';
    old_job:=cron.schedule('gimmi-maintenance-test','0 0 1 1 *','select 1');
    off_job:=cron.schedule('gimmi-maintenance-off','0 0 1 1 *','select 1');
    perform cron.alter_job(off_job,active:=false);
    execute 'reset role';
  else
    insert into cron.job(jobid,jobname,schedule,command,active) values(old_job,'gimmi-maintenance-test','* * * * *','select 1',true),(off_job,'gimmi-maintenance-off','* * * * *','select 1',false);
  end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated','aal','aal2')::text,true);
  state:=public.gimmi_maintenance_admin(true,now()+interval '10 min');
  if not (state->>'enabled')::boolean then raise exception 'Owner enable failed'; end if;
  if exists(select from cron.job where jobid in(old_job,off_job) and active) then raise exception 'Cron not paused';end if;
  -- New IDs simulate a schedule replay; missing name must leave the freeze intact and report failure.
  if official then
    execute 'set local role postgres';
    perform cron.unschedule(old_job);
    restored_job:=cron.schedule('gimmi-maintenance-missing','0 0 1 1 *','select 1');
    perform cron.alter_job(restored_job,active:=false);
    execute 'reset role';
  else
    update cron.job set jobid=restored_job where jobid=old_job;
    update cron.job set jobname='gimmi-maintenance-missing' where jobid=restored_job;
  end if;
  state:=public.gimmi_maintenance_admin(false,null);
  if not (state->>'enabled')::boolean or not (state->'failed_jobs' ? 'gimmi-maintenance-test') then raise exception 'Missing cron job not reported'; end if;
  if official then
    execute 'set local role postgres';
    perform cron.unschedule(restored_job);
    restored_job:=cron.schedule('gimmi-maintenance-test','0 0 1 1 *','select 1');
    perform cron.alter_job(restored_job,active:=false);
    execute 'reset role';
    if restored_job=old_job then raise exception 'Official cron did not allocate a new ID';end if;
  else
    update cron.job set jobname='gimmi-maintenance-test' where jobid=restored_job;
  end if;

  -- 20 distinct guarded real relations, all four DML types where appropriate.
  for t in select n.nspname,c.relname,a.attname from pg_class c join pg_namespace n on n.oid=c.relnamespace join lateral(select attname from pg_attribute where attrelid=c.oid and attnum>0 and not attisdropped and attgenerated='' limit 1) a on true join pg_trigger tr on tr.tgrelid=c.oid and tr.tgname='gimmi_maintenance_guard' where n.nspname not in('auth','storage') order by case when n.nspname='public' and c.relname in ('requests','offers','messages','deals','profiles') then 0 else 1 end,n.nspname,c.relname limit 20 loop
    foreach sql in array array[format('insert into %I.%I default values',t.nspname,t.relname),format('update %I.%I set %I=%I where false',t.nspname,t.relname,t.attname,t.attname),format('delete from %I.%I where false',t.nspname,t.relname)] loop
      denied:=false;
      begin execute sql; exception when others then
        declare h text; begin get stacked diagnostics h=pg_exception_hint; denied:=h='maintenance'; end;
      end;
      if not coalesce(denied,false) then raise exception 'Write not blocked with maintenance code: %',sql; end if;
    end loop;
    n:=n+1;
  end loop;
  if n<>20 then raise exception 'Expected 20 guarded relations, got %',n; end if;
  perform set_config('request.method','GET',true);perform set_config('request.path','/requests',true);
  perform gimmi_access.pre_request();
  if not exists(select from public.requests where id=rid) then raise exception 'Frozen request missing';end if;
  perform set_config('request.jwt.claims','{"role":"anon"}',true);
  execute 'set local role anon';
  if not exists(select from public.requests where id=rid) then raise exception 'Guest read blocked';end if;
  if (public.gimmi_home_bootstrap_v156(1)->'maintenance') is distinct from public.gimmi_maintenance_status() then
    raise exception 'Guest bootstrap status differs while frozen';
  end if;
  state:=public.gimi_meet_feed_v101(null,null,'active',40);
  if not exists(select from jsonb_array_elements(state) v where v->>'id'=mid::text) or
     exists(select from jsonb_array_elements(state) v where v->>'id'=expired_mid::text) then raise exception 'Frozen meeting feed lacks live or shows expired'; end if;
  if public.gimi_meet_get_v101(mid)->>'id' is distinct from mid::text or public.gimi_meet_get_v101(expired_mid)->>'status' is distinct from 'expired' then raise exception 'Frozen meeting card incorrect'; end if;
  state:=public.gimmi_trust_many_v151(array[stranger]);
  if not (state ? stranger::text) then raise exception 'Missing uncached seller rating during freeze'; end if;
  if public.gimmi_trust_v151(stranger) is null then raise exception 'Single trust read failed'; end if;
  perform public.gimi_launch_v62('record',jsonb_build_object('code','js_error','phase','home','agent','other','version','164.3.126'));
  perform public.gimmi_visit_v156('test',null,null,null);
  perform public.gimmi_session(false);
  execute 'reset role';
  if exists(select from gimmi_v151_trust.cache where seller_id=stranger) or (select count(*) from gimi_launch_private.diagnostics)<>before_diagnostics or (select count(*) from gimmi_v156_private.visits)<>before_visits or (select count(*) from gimmi_v156_private.sessions)<>before_sessions or (select status from gimi_meet_private.meets where id=expired_mid)<>'gathering' then raise exception 'Read path wrote during freeze'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',stranger,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  state:=public.gimmi_reoffer('find',offer_id,null);
  if state->>'state'<>'available' then raise exception 'Reoffer read refused during freeze';end if;
  denied:=false;
  begin perform public.gimmi_reoffer('sold',offer_id,null); exception when others then
    declare h text; begin get stacked diagnostics h=pg_exception_hint; denied:=h='maintenance' and sqlerrm='Идут работы. Смотреть можно, публиковать — чуть позже.'; end;
  end;
  if not coalesce(denied,false) then raise exception 'Seller reoffer sold not fenced';end if;
  execute 'reset role';
  if exists(select from gimmi_reoffer.stock where source=offer_id) then raise exception 'Rejected seller mutation persisted';end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated','aal','aal2')::text,true);
  perform set_config('request.method','POST',true);
  denied:=false;
  begin perform gimmi_access.pre_request(); exception when others then
    declare h text; begin get stacked diagnostics h=pg_exception_hint; denied:=h='maintenance'; end;
  end;
  if not coalesce(denied,false) then raise exception 'HTTP table write not rejected'; end if;
  perform set_config('request.path','/rpc/gimmi_maintenance_status',true);
  perform gimmi_access.pre_request();
  if (public.gimmi_home_bootstrap_v156(1)->'maintenance') is distinct from public.gimmi_maintenance_status() then
    raise exception 'Authenticated bootstrap maintenance differs while frozen';
  end if;
  execute 'set local role authenticated';
  perform public.gimmi_push_prefs('Asia/Yekaterinburg');
  perform public.gimmi_promise(rid,'get');
  denied:=false;
  begin perform public.gimmi_push_prefs('Europe/Moscow',false); exception when others then
    declare h text; begin get stacked diagnostics h=pg_exception_hint; denied:=h='maintenance'; end;
  end;
  if not coalesce(denied,false) then raise exception 'Notification setting mutation accepted during freeze'; end if;
  denied:=false;
  begin perform public.gimi_data_export_v144(); exception when others then
    declare h text; begin get stacked diagnostics h=pg_exception_hint; denied:=h='maintenance'; end;
  end;
  if not coalesce(denied,false) then raise exception 'Export rate limit must not bypass frozen storage'; end if;
  execute 'reset role';
  if exists(select from gimmi_push.prefs where user_id=uid) then raise exception 'Frozen preferences read wrote default row';end if;
  if exists(select from gimi_v144_private.export_log where user_id=uid) then raise exception 'Frozen export mutated rate log'; end if;
  -- Existing auth session activity remains separate; new registration forbidden.
  update auth.users set last_sign_in_at=now() where id=uid;
  if not exists(select from auth.users where id=uid and last_sign_in_at is not null) then raise exception 'Auth sign-in update blocked'; end if;
  denied:=false;
  begin insert into auth.users(id,email) values(gen_random_uuid(),'maintenance-new@example.test'); exception when others then
    declare h text; begin get stacked diagnostics h=pg_exception_hint; denied:=h='maintenance'; end;
  end;
  if not coalesce(denied,false) then raise exception 'Registration not fenced';end if;
  perform public.gimmi_maintenance_admin(false,null);
  if (public.gimmi_home_bootstrap_v156(1)->'maintenance') is distinct from public.gimmi_maintenance_status() then
    raise exception 'Resumed bootstrap status differs';
  end if;
  if not exists(select from cron.job where jobid=restored_job and active) or exists(select from cron.job where jobid=off_job and active) then raise exception 'Cron schedule restoration wrong';end if;
  insert into auth.users(id,email) values(gen_random_uuid(),'maintenance-after@example.test');
  perform public.gimmi_push_prefs('Europe/Moscow');
  if not exists(select from gimmi_push.prefs where user_id=uid) then raise exception 'Allowed notification setting did not persist after freeze';end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',stranger,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  perform public.gimmi_reoffer('sold',offer_id,null);
  execute 'reset role';
  if not exists(select from gimmi_reoffer.stock where source=offer_id and stock.state='sold') then raise exception 'Allowed seller mutation failed after resume';end if;
  raise notice 'ok: owner-only, 20 relations x 3 distinct write methods, direct API, read/auth, cron and resume';
end $$;
-- The structural rollback belongs to a stand ending at this pair of migrations.
-- Later B migrations patch the same functions, so reversing here on a combined
-- stand would wrongly undo dependencies. The required official CI gate runs
-- this explicit phase before later migrations, and then repeats the behaviour on
-- the complete candidate. The ordinary combined CI test still rolls back all
-- test data and executes all behavioural checks.
\if :{?GIMMI_MAINTENANCE_ROLLBACK}
alter function public.gimmi_maintenance_admin(boolean,timestamptz) owner to postgres;
\i supabase/rollback/20270130160001_gimmi_maintenance_reads_rollback.sql
\i supabase/rollback/20270130160000_gimmi_maintenance_schedule_rollback.sql
\i supabase/rollback/20270130153200_gimmi_maintenance_rollback.sql
do $$ begin
 if to_regprocedure('public.gimmi_maintenance_status()') is not null or exists(select from pg_trigger where tgname='gimmi_maintenance_guard') then raise exception 'maintenance rollback incomplete';end if;
 if public.gimmi_home_bootstrap_v156(1) ? 'maintenance' then raise exception 'bootstrap rollback incomplete'; end if;
end $$;
\endif
rollback;
