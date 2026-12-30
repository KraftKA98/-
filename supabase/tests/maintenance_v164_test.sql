-- Isolated stand only. Verify real application table fences, authenticated/public reads and rollback.
begin;
do $$
declare uid uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid(); state jsonb; rid uuid; t record; n int:=0; sql text; denied bool;
begin
  if (public.gimmi_maintenance_status()->>'enabled')::boolean then raise exception 'Maintenance must default off'; end if;
  if (public.gimmi_home_bootstrap_v156(1)->'maintenance') is distinct from public.gimmi_maintenance_status() then
    raise exception 'Initial bootstrap maintenance differs from public status';
  end if;
  insert into auth.users(id,email) values(uid,'maintenance-owner@example.test'),(stranger,'maintenance-other@example.test');
  insert into public.hochu_owners(user_id) values(uid);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated','aal','aal2')::text,true);
  insert into public.requests(buyer_id,title,description,category,city,budget) values(uid,'Проверка режима работ','Описание тестового желания','Электроника','Екатеринбург',1000) returning id into rid;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',stranger,'role','authenticated')::text,true);
  denied:=false;
  begin perform public.gimmi_maintenance_admin(true,now()+interval '10 min'); exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'Non-owner turned on maintenance'; end if;
  insert into cron.job(jobid,jobname,schedule,command,active) values(9000925,'gimmi-maintenance-test','* * * * *','select 1',true),(9000926,'gimmi-maintenance-off','* * * * *','select 1',false);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated','aal','aal2')::text,true);
  state:=public.gimmi_maintenance_admin(true,now()+interval '10 min');
  if not (state->>'enabled')::boolean then raise exception 'Owner enable failed'; end if;
  if exists(select from cron.job where jobid in(9000925,9000926) and active) then raise exception 'Cron not paused';end if;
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
  execute 'reset role';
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
  if not exists(select from cron.job where jobid=9000925 and active) or exists(select from cron.job where jobid=9000926 and active) then raise exception 'Cron schedule restoration wrong';end if;
  insert into auth.users(id,email) values(gen_random_uuid(),'maintenance-after@example.test');
  raise notice 'ok: owner-only, 20 relations x 3 distinct write methods, direct API, read/auth, cron and resume';
end $$;
\i supabase/rollback/20270130153200_gimmi_maintenance_rollback.sql
do $$ begin
 if to_regprocedure('public.gimmi_maintenance_status()') is not null or exists(select from pg_trigger where tgname='gimmi_maintenance_guard') then raise exception 'maintenance rollback incomplete';end if;
 if public.gimmi_home_bootstrap_v156(1) ? 'maintenance' then raise exception 'bootstrap rollback incomplete'; end if;
end $$;
rollback;
