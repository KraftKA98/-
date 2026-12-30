-- Ручной синтетический профиль п. 986: 20 тыс. продавцов, 60 тыс. подписок, 14 тыс. желаний.
\set QUIET on
begin;
do $$
declare b uuid:=gen_random_uuid(); n int; t timestamptz; total int; max_ms numeric:=0; ms numeric; batches int:=0;
begin
 set local session_replication_role=replica;
 insert into auth.users(id,email,created_at,last_sign_in_at) values(b,b||'@test.local',now()-interval '30 days',now());
 insert into auth.users(id,email,created_at,last_sign_in_at) select md5('digest66seller'||i)::uuid,'digest66seller'||i||'@test.local',now()-interval '90 days',now()-interval '20 days' from generate_series(1,20000) i;
 insert into public.seller_subscriptions(seller_id,category,city,enabled)
 select md5('digest66seller'||i)::uuid,'Раздел 986-'||((i+j*5)%16),
   case when i%2=0 then '' else 'Город '||(i%4) end,true from generate_series(1,20000) i cross join generate_series(1,3) j;
 insert into public.requests(buyer_id,title,description,category,city,budget,status,created_at,expires_at)
 select b,'Желание 986 '||i,'Описание','Раздел 986-'||(i%16),'Город '||((i/16)%4),5000,'open',now()-interval '2 days',now()+interval '20 days'
 from generate_series(1,14000) i;
 set local session_replication_role=origin;
 analyze public.requests;analyze public.seller_subscriptions;analyze auth.users;
 t:=clock_timestamp();n:=gimmi_digest.run();ms:=extract(epoch from clock_timestamp()-t)*1000;
 raise notice 'п.986: план + первая порция % / % ms',n,ms;
 total:=n;max_ms:=ms;batches:=1;
 while exists(select from gimmi_digest.queue) loop
   t:=clock_timestamp();n:=gimmi_digest.portion('{}');ms:=extract(epoch from clock_timestamp()-t)*1000;
   max_ms:=greatest(max_ms,ms);total:=total+n;batches:=batches+1;
   if batches%10=0 then raise notice 'п.986: порция %, сводок %, max % ms',batches,total,max_ms;end if;
   if batches>101 then raise exception 'FAIL очередь не разбирается';end if;
 end loop;
 raise notice 'п.986: сводок %, порций %, самая длинная % ms',total,batches,max_ms;
 if total<>20000 or (select count(distinct user_id) from gimmi_digest.sent where user_id in(select md5('digest66seller'||i)::uuid from generate_series(1,20000) i))<>20000 then raise exception 'FAIL не все получили сводку';end if;
 if max_ms>5000 then raise exception 'FAIL порция больше 5 секунд: % ms',max_ms;end if;
end $$;
rollback;
