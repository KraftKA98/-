-- Только синтетическая база стенда; 120 000 предложений для сравнения двух алгоритмов.
\set ON_ERROR_STOP on
begin;
create temporary table final54_ids (name text primary key, uid uuid not null);
insert into final54_ids select n, gen_random_uuid() from unnest(array['buyer','seller','other','fill1','fill2','fill3','empty']) n;
insert into auth.users(id,email) select uid, name||'-'||uid||'@example.test' from final54_ids;
set local session_replication_role=replica;
insert into public.requests (buyer_id,title,description,category,city,budget,status,created_at)
select (select uid from final54_ids where name='other'), 'Синтетическое желание '||n, 'Описание', 'Электроника','Тестоград54',1000,'open', now()-n*interval '1 second' from generate_series(1,40000) n;
insert into public.offers (request_id,seller_id,price,description,created_at)
select r.id, i.uid, 900, 'Синтетический ответ', r.created_at - (case i.name when 'fill1' then 0.1 when 'fill2' then 0.2 else 0.3 end)*interval '1 second'
from public.requests r cross join final54_ids i where r.city='Тестоград54' and i.name like 'fill%';
insert into public.requests (buyer_id,title,description,category,city,budget,status,created_at)
select (select uid from final54_ids where name='buyer'), 'Своё желание '||n, 'Описание', 'Мебель','ДругойТестоград54',1000,'open', now()-n*interval '1 minute' from generate_series(1,12) n;
insert into public.offers (request_id,seller_id,price,description,created_at)
select r.id, i.uid, 900, 'Синтетический ответ', r.created_at - interval '1 second'
from public.requests r cross join final54_ids i where r.city='ДругойТестоград54' and i.name='seller';
set local session_replication_role=origin;
analyze public.offers;
analyze public.requests;
do $$ declare x record; a jsonb; b jsonb; old_ms numeric; new_ms numeric; warm_ms numeric; elapsed numeric; t timestamptz; i integer; begin
  for x in select * from final54_ids where name in ('buyer','seller','empty') loop
    perform set_config('request.jwt.claims', json_build_object('sub', x.uid, 'role','authenticated')::text,true);
    execute 'set local role authenticated';
    t := clock_timestamp();
    with own as (select r.id,r.created_at from public.requests r where r.buyer_id=(select auth.uid()) order by r.created_at desc limit 500),
    near as (select o.id,o.created_at from public.offers o where o.seller_id=(select auth.uid()) or o.request_id in(select w.id from own w order by w.created_at desc limit 200) order by o.created_at desc limit 500),
    chats as (select c.id,c.last_message_at from public.hochu_direct_chats_v237 c order by c.last_message_at desc nulls last limit 500)
    select jsonb_build_object('req',(select coalesce(jsonb_agg(w.id order by w.created_at desc),'[]'::jsonb) from own w),'offer',(select coalesce(jsonb_agg(n.id order by n.created_at desc),'[]'::jsonb) from near n),'chat',(select coalesce(jsonb_agg(c.id order by c.last_message_at desc nulls last),'[]'::jsonb) from chats c)) into a;
    old_ms := extract(epoch from clock_timestamp()-t)*1000;
    t := clock_timestamp(); b := public.gimmi_live_scope(); new_ms := extract(epoch from clock_timestamp()-t)*1000;
    warm_ms := 0;
    for i in 1..5 loop
      t := clock_timestamp(); if b is distinct from public.gimmi_live_scope() then raise exception 'FAIL repeated scope differs'; end if;
      elapsed := extract(epoch from clock_timestamp()-t)*1000; warm_ms := greatest(warm_ms,elapsed);
    end loop;
    reset role;
    if a is distinct from b then raise exception 'FAIL scope differs for %',x.name; end if;
    raise notice '% old=%ms new first=%ms new repeat worst=%ms same, offers=%',x.name,round(old_ms,2),round(new_ms,2),round(warm_ms,2),jsonb_array_length(b->'offer');
  end loop;
end $$;
rollback;
