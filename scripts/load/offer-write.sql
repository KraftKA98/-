\set s random(1001, 2000)
\set r random(1, 10000)
begin;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-' || lpad(:s::text, 12, '0'), 'role', 'authenticated')::text, true);
set local role authenticated;
insert into public.offers (request_id, seller_id, price, description)
select id, ('00000000-0000-4000-8000-' || lpad(:s::text, 12, '0'))::uuid, budget, 'Нагрузочное предложение'
from public.requests where title = 'Желание для проверки ' || :r;
commit;
