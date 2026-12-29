-- Central runtime endpoints. Preserve both previously used website origins until cutover.
set local lock_timeout = '2s';
create schema gimmi_runtime;
insert into gimmi_core.modules(schema_name,domain,deletion,title) values('gimmi_runtime','ops','none','Служебные адреса сайта и серверных функций');
revoke all on schema gimmi_runtime from public, anon, authenticated;
create table gimmi_runtime.addresses (
  singleton boolean primary key default true check(singleton),
  site_url text not null check(site_url ~ '^https://[^[:space:]?#]+/$'),
  functions_url text not null check(functions_url ~ '^https://[^[:space:]?#]+/functions/v1/$'),
  legacy_site_url text check(legacy_site_url is null or legacy_site_url ~ '^https://[^[:space:]?#]+/$'),
  original_integration_url text not null,
  social_email_suffix text not null check(social_email_suffix like '@login.%')
);
alter table gimmi_runtime.addresses enable row level security;
revoke all on gimmi_runtime.addresses from public, anon, authenticated, service_role;
insert into gimmi_runtime.addresses(site_url,functions_url,legacy_site_url,social_email_suffix,original_integration_url) values
('https://kraftka98.github.io/-/','https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/','https://xn--c1akap.xn--p1ai/','@login.xn--c1akap.xn--p1ai','https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimmi-integrations-v151');
create function gimmi_runtime.site_url() returns text language sql stable security definer set search_path='' as $$select site_url from gimmi_runtime.addresses where singleton$$;
create function gimmi_runtime.legacy_site_url() returns text language sql stable security definer set search_path='' as $$select coalesce(legacy_site_url,site_url) from gimmi_runtime.addresses where singleton$$;
create function gimmi_runtime.functions_url() returns text language sql stable security definer set search_path='' as $$select functions_url from gimmi_runtime.addresses where singleton$$;
create function gimmi_runtime.social_email_suffix() returns text language sql stable security definer set search_path='' as $$select social_email_suffix from gimmi_runtime.addresses where singleton$$;
create function gimmi_runtime.integration_url(current_url text) returns text language sql stable security definer set search_path='' as $$select case when current_url=original_integration_url then functions_url||'gimmi-integrations-v151' else current_url end from gimmi_runtime.addresses where singleton$$;
revoke all on all functions in schema gimmi_runtime from public, anon, authenticated;
-- All callers are existing internal functions or security-definer public RPCs.
-- Runtime getters are accessible to the service role only; the settings table isn't.
grant usage on schema gimmi_runtime to service_role;
grant execute on all functions in schema gimmi_runtime to service_role;

do $patch$
declare f record; v text; replacement text;
  src_site constant text := 'https://kraftka98.github.io/-/';
  src_legacy constant text := 'https://xn--c1akap.xn--p1ai/';
  src_api constant text := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/';
  src_email constant text := '@login.xn--c1akap.xn--p1ai';
  targets constant text[] := array[
    'gimi_v147_private.sweep','gimmi_match.sweep','gimmi_messenger.ping','gimmi_ops_v151.task_hochu_account_deletion_v31','gimmi_push.post',
    'gimmi_mail157_private.on_deal','gimmi_mail157_private.on_offer','gimmi_mailpref157_private.before_outbox','gimmi_mailpref157_private.on_question',
    'gimmi_outbox.deal_mail','gimmi_outbox.offer_mail','gimmi_outbox.request_mail','gimmi_outbox.wish_mail_text','gimmi_v151_biz.payload',
    'gimmi_v151_safety.social_email_guard','public.gimmi_biz_integrations_v151'];
  done text[] := '{}';
begin
  for f in select p.oid,n.nspname||'.'||p.proname as name from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname||'.'||p.proname=any(targets) loop
    v:=pg_get_functiondef(f.oid);
    replacement:=replace(replace(replace(replace(v,src_site,$s$' || gimmi_runtime.site_url() || '$s$),src_legacy,$s$' || gimmi_runtime.legacy_site_url() || '$s$),src_api,$s$' || gimmi_runtime.functions_url() || '$s$),src_email,$s$' || gimmi_runtime.social_email_suffix() || '$s$);
    if replacement=v then raise exception 'Missing expected endpoint in %', f.name; end if;
    execute replacement;
    done:=array_append(done,f.name);
  end loop;
  if not targets <@ done then raise exception 'Missing runtime endpoint function'; end if;
end $patch$;
-- Existing per-integration custom URL kept unchanged; the old default value follows runtime.
alter table gimmi_v151_biz.settings alter column function_url set default (gimmi_runtime.functions_url()||'gimmi-integrations-v151');
-- The existing settings row may contain the old exact default. Internal dispatch uses
-- the runtime only when that unchanged legacy value is selected. Preserve custom URLs.
do $patch$
declare f record; v text;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='gimmi_v151_biz' and p.prosrc like '%using s.function_url,%' loop
    v:=pg_get_functiondef(f.oid);
    execute replace(v,'using s.function_url,','using gimmi_runtime.integration_url(s.function_url),');
  end loop;
end $patch$;
