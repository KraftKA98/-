-- Ручной синтетический профиль п. 985: 5000 подписок, одинаковые получатели до/после.
\set QUIET on
begin;
create function pg_temp.reoffer_old_match(p_source uuid,n public.requests,p_allow_existing boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.offers o join public.requests r on r.id=o.request_id
  where o.id=p_source and n.id<>r.id and n.buyer_id<>o.seller_id
   and gimmi_reoffer.eligible(o.id,o.seller_id)
   and n.status='open' and not n.is_hidden and n.expired_at is null and (n.expires_at is null or n.expires_at>now())
   and n.category=r.category and lower(btrim(n.city))=lower(btrim(r.city))
   and n.budget>=o.price and coalesce(n.quantity,1)=coalesce(r.quantity,1)
   and (lower(btrim(n.title))=lower(btrim(r.title))
     or (length(btrim(r.title))>=5 and strpos(lower(n.title),lower(btrim(r.title)))>0)
     or (length(btrim(n.title))>=5 and strpos(lower(r.title),lower(btrim(n.title)))>0))
   and not hochu_workspace_private.blocked(o.seller_id,n.buyer_id)
   and not exists(select 1 from public.hochu_suspensions s where s.user_id=n.buyer_id or s.user_id=o.seller_id)
   and not exists(select 1 from public.deals d where d.request_id=n.id and d.status<>'cancelled')
   and (p_allow_existing or not exists(select 1 from public.offers x where x.request_id=n.id and x.seller_id=o.seller_id)))
$$;
do $$
declare b uuid:=gen_random_uuid(); win uuid:=gen_random_uuid(); target uuid:=gen_random_uuid(); t timestamptz;
  expected uuid[]; actual uuid[]; elapsed_ms numeric;
begin
 set local session_replication_role=replica;
 insert into auth.users(id,email) values(b,b||'@test.local'),(win,win||'@test.local');
 insert into auth.users(id,email) select md5('reoffer66seller'||i)::uuid,'reoffer66seller'||i||'@test.local' from generate_series(1,5000) i;
 insert into public.requests(id,buyer_id,title,description,category,city,budget,status,expires_at)
 select md5('reoffer66wish'||i)::uuid,b,'Чайник тест','Описание',case when i<=100 then 'Электроника' else 'Мебель' end,
  case when i<=20 then 'Екатеринбург' else 'Пермь' end,1500,'open',now()+interval '20 days' from generate_series(1,5000) i;
 insert into public.offers(id,request_id,seller_id,price,description)
 select md5('reoffer66source'||i)::uuid,md5('reoffer66wish'||i)::uuid,md5('reoffer66seller'||i)::uuid,900,'Чайник' from generate_series(1,5000) i
 union all select md5('reoffer66winner'||i)::uuid,md5('reoffer66wish'||i)::uuid,win,1200,'Чайник' from generate_series(1,5000) i;
 insert into public.deals(request_id,offer_id,buyer_id,seller_id,status)
 select md5('reoffer66wish'||i)::uuid,md5('reoffer66winner'||i)::uuid,b,win,'selected' from generate_series(1,5000) i;
 insert into gimmi_reoffer.stock(source,state,watch_until) select md5('reoffer66source'||i)::uuid,'watch',now()+interval '60 days' from generate_series(1,5000) i;
 insert into public.requests(id,buyer_id,title,description,category,city,budget,status,expires_at)
 values(target,b,'Чайник тест','Описание','Электроника','Екатеринбург',1500,'open',now()+interval '20 days');
 set local session_replication_role=origin;
 analyze public.requests;analyze public.offers;analyze public.deals;analyze gimmi_reoffer.stock;
 t:=clock_timestamp();
 select coalesce(array_agg(x.source order by x.source),'{}'::uuid[]) into expected from (
   select s.source from gimmi_reoffer.stock s where s.state='watch' and s.watch_until>now()
   and pg_temp.reoffer_old_match(s.source,(select n from public.requests n where n.id=target))
   order by s.source limit 250) x;
 raise notice 'п.985: прежний расчёт % ms',extract(epoch from clock_timestamp()-t)*1000;
 t:=clock_timestamp();perform gimmi_reoffer.notify((select n from public.requests n where n.id=target));
 elapsed_ms:=extract(epoch from clock_timestamp()-t)*1000;
 raise notice 'п.985: предварительный отбор % ms',elapsed_ms;
 select coalesce(array_agg(n.offer_id order by n.offer_id),'{}'::uuid[]) into actual from public.notifications n where n.request_id=target and n.title='Появилось желание для твоей вещи';
 if expected<>actual or cardinality(actual)<>20 then raise exception 'FAIL получатели % / %',cardinality(expected),cardinality(actual);end if;
 if elapsed_ms>300 then raise exception 'FAIL подбор медленнее 300 мс: %',elapsed_ms;end if;
end $$;
rollback;
