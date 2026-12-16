begin;
set local role anon;
select public.gimmi_catalog_v152('map', '{"days":7}'::jsonb) is not null;
commit;
