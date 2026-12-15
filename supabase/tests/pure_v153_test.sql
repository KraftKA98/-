-- Synthetic data and permissions only. Run on local stand.
begin;
set client_min_messages = notice;

create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8152-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.mk_user(n integer) returns uuid language plpgsql as $$ begin
  insert into auth.users (id, email, email_confirmed_at, created_at) values (pg_temp.u(n), 't152-' || n || '@example.invalid', now(), now() - interval '100 days');
  insert into public.profiles (id, display_name, city) values (pg_temp.u(n), 'Тест ' || n, 'Тестоград') on conflict (id) do nothing;
  return pg_temp.u(n); end $$;
create function pg_temp.mk_wish(n integer, buyer uuid, city text, cat text, budget numeric, age interval, descr text default '',
                                photos text[] default '{}', status text default 'open', hidden boolean default false) returns uuid
language plpgsql as $$ begin
  insert into public.requests (id, buyer_id, title, description, category, city, budget, created_at, expires_at, image_paths, status, is_hidden)
  values (pg_temp.u(n), buyer, 'Желание ' || n, descr, cat, city, budget, now() - age, now() + interval '20 days', photos, status, hidden);
  return pg_temp.u(n); end $$;
create function pg_temp.mk_offer(r uuid, seller uuid) returns uuid language plpgsql as $$ declare o uuid; begin
  insert into public.offers (request_id, seller_id, price, description) values (r, seller, 900, 'Есть в наличии') returning id into o; return o; end $$;
create function pg_temp.as_anon() returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true); end $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
create function pg_temp.has(j jsonb, txt text) returns boolean language sql immutable as $$
  select exists (select 1 from jsonb_array_elements(j->'factors') f where f->>'t' like txt || '%') $$;

set session_replication_role=replica;
select pg_temp.mk_user(n) from generate_series(1,4)n;
select pg_temp.mk_wish(100,pg_temp.u(1),'Тестоград','Канцтовары',500,interval '1 hour');
update public.requests set quantity=3 where id=pg_temp.u(100);
select pg_temp.mk_offer(pg_temp.u(100),pg_temp.u(2));
select pg_temp.mk_offer(pg_temp.u(100),pg_temp.u(3));
set session_replication_role=origin;
select pg_temp.as_user(1);
do $$declare a jsonb;begin
 assert not(public.gimmi_pure_v153('sample','{"metric":"LCP","device":"desktop","value":30}')::boolean);
 perform public.gimmi_pure_v153('consent','{"enabled":true}');
 assert public.gimmi_pure_v153('sample','{"metric":"LCP","device":"desktop","value":30}')::boolean;
 perform public.gimmi_pure_v153('consent','{"enabled":false}');
 assert not(public.gimmi_pure_v153('sample','{"metric":"LCP","device":"desktop","value":30}')::boolean);
 begin perform public.gimmi_pure_v153('report');raise exception 'report exposed';exception when insufficient_privilege then null; end;
 a:=public.gimmi_pure_v153('awards');assert a#>>'{wish,count}'='1' and a#>>'{reply,count}'='2';
 assert a=public.gimmi_pure_v153('awards');
 perform public.gimmi_lots_v153(pg_temp.u(100),'create',jsonb_build_object('quantity',3,'budget_mode','total','need_by',current_date+5,'company_name','Тест','inn','7707083893','contact_name','Тест','lines','[["Ручка","1","100","шт","","","","",""],["Блокнот","2","200","шт","","","","",""]]'::jsonb));
end$$;
reset role;
select pg_temp.as_user(2);
do $$declare rev text;begin
 rev:=public.gimmi_lots_v153(pg_temp.u(100),'get')->>'revision';
 perform public.gimmi_lots_v153(pg_temp.u(100),'bid',jsonb_build_object('pos',1,'amount',90,'revision',rev));
 begin perform public.gimmi_lots_v153(pg_temp.u(100),'choose',jsonb_build_object('pos',1,'amount',90,'revision',rev,'seller',pg_temp.u(2)));raise exception 'seller chose self';exception when insufficient_privilege then null;end;
end$$;
reset role;
select pg_temp.as_user(3);
do $$declare model jsonb;begin
 model:=public.gimmi_lots_v153(pg_temp.u(100),'get');
 assert model->'bids'='[]'::jsonb;
 perform public.gimmi_lots_v153(pg_temp.u(100),'bid',jsonb_build_object('pos',2,'amount',390,'revision',model->>'revision'));
end$$;
reset role;
select pg_temp.as_user(1);
do $$declare model jsonb;begin
 model:=public.gimmi_lots_v153(pg_temp.u(100),'get');assert jsonb_array_length(model->'bids')=2;
 for n in 1..2 loop
 model:=public.gimmi_lots_v153(pg_temp.u(100),'choose',(model->'bids'->(n-1))||jsonb_build_object('revision',model->>'revision'));
 end loop;
 assert (model#>>'{bids,0,chosen}')::boolean and (model#>>'{bids,1,chosen}')::boolean;
end$$;
reset role;
set session_replication_role=replica;
insert into public.requests(id,buyer_id,title,description,category,city,budget,created_at,expires_at,status,is_hidden)
select pg_temp.u(n),pg_temp.u(4),'Тест '||n,'','Авто','Проверка',n%50+1,now()-interval '1 hour',now()+interval '1 day','open',false from generate_series(1000,10999)n;
set session_replication_role=origin;
select pg_temp.as_anon();
do $$declare x jsonb; f jsonb:='{"sort":"priority","categories":["Авто"]}'; ids uuid[]:='{}';begin
 assert not has_function_privilege(current_user,'public.gimmi_pure_v153(text,jsonb)','execute');
 assert public.gimmi_due_v149(E'Срок покупки: Сегодня\nДата выбора срока: 2000-12-31')='2000-12-31';
 assert public.gimmi_due_v149(E'Срок покупки: Сегодня\nДата выбора срока: 2026-02-31') is null;
 for i in 1..3 loop
  x:=public.gimi_catalog_v138(f,0);
  assert (x->>'total')::integer=10000 and jsonb_array_length(x->'items')=40;
  ids:=ids||array(select (v->>'id')::uuid from jsonb_array_elements(x->'items') v);
  f:=f||jsonb_build_object('after',x->'items'->39);
 end loop;
 assert (select count(distinct u) from unnest(ids)u)=120;
 raise notice '10k dataset: stable priority cursor, total and 120 unique results';
end$$;
rollback;
