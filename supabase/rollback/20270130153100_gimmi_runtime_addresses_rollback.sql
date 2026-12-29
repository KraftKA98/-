do $patch$
declare f record; v text; addr gimmi_runtime.addresses;
begin
 select * into strict addr from gimmi_runtime.addresses;
 if addr.site_url <> 'https://kraftka98.github.io/-/' or addr.functions_url <> 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/' or addr.legacy_site_url is distinct from 'https://xn--c1akap.xn--p1ai/' or addr.social_email_suffix <> '@login.xn--c1akap.xn--p1ai' then
   raise exception 'Endpoint rollback after cutover requires reviewed endpoint settings';
 end if;
 for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname <> 'gimmi_runtime' and p.prokind='f' and p.prosrc like '%gimmi_runtime.%' loop
   v:=pg_get_functiondef(f.oid);
   v:=replace(replace(replace(replace(replace(v,$s$' || gimmi_runtime.site_url() || '$s$,addr.site_url),$s$' || gimmi_runtime.legacy_site_url() || '$s$,addr.legacy_site_url),$s$' || gimmi_runtime.functions_url() || '$s$,addr.functions_url),$s$' || gimmi_runtime.social_email_suffix() || '$s$,addr.social_email_suffix),'gimmi_runtime.integration_url(s.function_url)','s.function_url');
   execute v;
 end loop;
 execute format('alter table gimmi_v151_biz.settings alter column function_url set default %L',addr.original_integration_url);
end $patch$;
drop schema gimmi_runtime cascade;

delete from gimmi_core.modules where schema_name='gimmi_runtime';
