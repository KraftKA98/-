-- Ручной синтетический профиль п. 958: 100 тыс. аккаунтов, 300 тыс. желаний, 28 тыс. в периоде. Не запускать на рабочей базе.
\set QUIET on
begin;
create temp table perf_fixture(seller uuid,period uuid);
do $$
declare s uuid:=gen_random_uuid(); due date:=(now() at time zone 'Europe/Moscow')::date+5; p uuid; w int; t timestamptz;
begin
 set local session_replication_role=replica;
 insert into auth.users(id,email) values(s,s||'@test.local');
 insert into public.profiles(id,display_name) values(s,'Продавец');
 insert into auth.users(id,email) select md5('a66perf'||i)::uuid,'a66perf'||i||'@test.local' from generate_series(1,100000) i;
 insert into public.seller_subscriptions(seller_id,category,city,min_budget,max_budget,enabled)
 values(s,'Электроника','Екатеринбург',1000,6000,true);
 insert into public.requests(buyer_id,title,description,category,city,budget,status,is_hidden,created_at,expires_at)
 select md5('a66perf'||(i%100000+1))::uuid,'Наушники '||i,'Описание','Электроника','Екатеринбург',3000,
   'open',false,case when i<=28000 then now()-interval '1 day' else now()-interval '40 days' end,now()+interval '10 days'
 from generate_series(1,300000) i;
 set local session_replication_role=origin;
 analyze public.requests;analyze auth.users;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',s,'role','authenticated')::text,true);
 perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due));
 select id into p from gimmi_absence.periods where seller_id=s and summary_at is null;
 update gimmi_absence.periods set started_at=now()-interval '14 days' where id=p;
 insert into perf_fixture values(s,p);
end $$;
set local statement_timeout='8s';
do $$
declare s uuid:=(select seller from perf_fixture);t timestamptz;w int;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',s,'role','authenticated')::text,true);
 t:=clock_timestamp();perform public.gimmi_seller_absence('end','{}');
 raise notice 'п. 958: возврат % ms',extract(epoch from clock_timestamp()-t)*1000;
 if clock_timestamp()-t>interval '1 second' or gimmi_absence.active(s) is not null then raise exception 'FAIL возвращение';end if;
end $$;
do $$
declare s uuid:=(select seller from perf_fixture);t timestamptz;w int;
begin
 t:=clock_timestamp();w:=gimmi_absence.count_wishes(s,now()-interval '14 days',now());
 raise notice 'п. 958: подбор % строк за % ms',w,extract(epoch from clock_timestamp()-t)*1000;
 if w<>28000 then raise exception 'FAIL число %',w;end if;
 t:=clock_timestamp();perform gimmi_absence.finish_due(s);
 raise notice 'п. 958: сводка за % ms',extract(epoch from clock_timestamp()-t)*1000;
 if not exists(select from public.notifications where recipient_id=s and title='Пока тебя не было' and body='Сообщений: 0. Новых открытых желаний по твоей теме: 28000.') then raise exception 'FAIL сводка';end if;
end $$;
rollback;
