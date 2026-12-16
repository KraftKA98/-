\set c random(1, 5)
begin;
set local role anon;
select public.gimi_catalog_v138(jsonb_build_object('terms', jsonb_build_array('желание'), 'city', (array['Москва','Санкт-Петербург','Екатеринбург','Казань','Новосибирск'])[:c], 'min', 5000), 0) is not null;
commit;
