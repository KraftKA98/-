-- Isolated copy. Assert original defaults, mutable settings and no literals in selected functions.
begin;
create temp table runtime_calls(url text);
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language plpgsql as $$
begin insert into pg_temp.runtime_calls values(url); return 23928; end $$;
do $$
declare a gimmi_runtime.addresses; old text; configured text; n int; u uuid:=gen_random_uuid(); r uuid; generated text;
begin
  select * into strict a from gimmi_runtime.addresses;
  if a.site_url <> 'https://kraftka98.github.io/-/' or a.functions_url <> 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/' or a.legacy_site_url <> 'https://xn--c1akap.xn--p1ai/' then raise exception 'Existing addresses changed';end if;
  if has_table_privilege('authenticated','gimmi_runtime.addresses','select') or has_table_privilege('anon','gimmi_runtime.addresses','update') then raise exception 'Runtime address table public';end if;
  if gimmi_runtime.integration_url(a.original_integration_url) <> a.original_integration_url then raise exception 'Old integration target changed';end if;
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname!~'^pg_' and ns.nspname not in ('information_schema') and (p.prosrc like '%'||a.site_url||'%' or p.prosrc like '%'||a.functions_url||'%' or p.prosrc like '%'||a.legacy_site_url||'%');
  if n<>0 then raise exception '% remaining fixed endpoint sources',n;end if;
  update gimmi_runtime.addresses set site_url='https://site.example.invalid/',functions_url='https://api.example.invalid/functions/v1/',legacy_site_url=null;
  if gimmi_runtime.site_url()<>'https://site.example.invalid/' or gimmi_runtime.legacy_site_url()<>'https://site.example.invalid/' or gimmi_runtime.integration_url(a.original_integration_url)<>'https://api.example.invalid/functions/v1/gimmi-integrations-v151' then raise exception 'Dynamic endpoint mismatch';end if;
  if gimmi_runtime.integration_url('https://custom.example.invalid/integration')<>'https://custom.example.invalid/integration' then raise exception 'Custom integration overwritten';end if;
  insert into auth.users(id,email) values(u,'runtime@example.test');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated','aal','aal2')::text,true);
  insert into public.requests(buyer_id,title,description,category,city,budget) values(u,'Тестовое желание для письма','Описание для теста','Электроника','Екатеринбург',1000) returning id into r;
  select link into generated from gimmi_outbox.wish_mail_text(array[r]);
  if generated not like 'https://site.example.invalid/?wish=%' or generated is null then raise exception 'Mail link did not follow configuration: %',generated;end if;
  insert into hochu_deletion_private.jobs(user_id,token_hash) values(null,'runtime-test');
  perform gimmi_ops_v151.task_hochu_account_deletion_v31();
  if not exists(select from pg_temp.runtime_calls where url='https://api.example.invalid/functions/v1/hochu-delete-account-v31') then raise exception 'Edge call did not follow configuration';end if;
  -- Rollback after address cutover requires reviewed settings; restore defaults in test.
  update gimmi_runtime.addresses set site_url=a.site_url,functions_url=a.functions_url,legacy_site_url=a.legacy_site_url;
  raise notice 'ok: runtime endpoints preserve defaults, all direct addresses removed, new addresses read, custom URL preserved';
end $$;
\i supabase/rollback/20270130153100_gimmi_runtime_addresses_rollback.sql
do $$ begin if to_regnamespace('gimmi_runtime') is not null then raise exception 'Runtime rollback incomplete';end if;end $$;
rollback;
