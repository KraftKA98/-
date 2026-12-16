\set off random(0, 10) * 20
begin;
set local role anon;
select public.gimi_catalog_v138('{"sort":"new","counts":true}'::jsonb, :off) is not null;
commit;
