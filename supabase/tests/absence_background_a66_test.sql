-- Аудит 66, пп. 958/961. Эквивалентность подбора, фоновая сводка, возвращение и независимость уборки.
\set QUIET on
begin;
do $$
declare s uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); e uuid:=gen_random_uuid();
  w uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); d uuid; w2 uuid:=gen_random_uuid(); o2 uuid:=gen_random_uuid(); d2 uuid;
  due date:=(now() at time zone 'Europe/Moscow')::date+5; n int; oldn int; period uuid; t timestamptz;
begin
 set local session_replication_role=replica;
 insert into auth.users(id,email) values(s,s||'@test.local'),(b,b||'@test.local'),(c,c||'@test.local'),(e,e||'@test.local');
 insert into public.profiles(id,display_name) values(s,'Продавец'),(b,'Покупатель'),(c,'Другой покупатель'),(e,'Без подписок');
 insert into public.seller_subscriptions(seller_id,category,city,min_budget,max_budget,enabled)
 values(s,'Электроника','Екатеринбург',1000,6000,true),(s,'Электроника','',2000,4000,true);
 insert into public.requests(id,buyer_id,title,description,category,city,budget,status,is_hidden,created_at,expires_at)
 values(w,b,'Наушники','Новые наушники','Электроника','Екатеринбург',5000,'open',false,now()-interval '10 days',now()+interval '10 days'),
 (w2,c,'Монитор','Новый монитор','Электроника','Екатеринбург',3000,'closed',false,now()-interval '10 days',now()+interval '10 days');
 insert into public.offers(id,request_id,seller_id,price,description) values(o,w,s,4000,'В наличии'),(o2,w2,s,3000,'В наличии');
 insert into public.deals(request_id,offer_id,buyer_id,seller_id,status,selected_at) values(w,o,b,s,'selected',now()-interval '10 days') returning id into d;
 insert into public.deals(request_id,offer_id,buyer_id,seller_id,status,selected_at) values(w2,o2,c,s,'selected',now()-interval '10 days') returning id into d2;
 insert into public.requests(buyer_id,title,description,category,city,budget,status,is_hidden,created_at,expires_at)
 select case when i=7 then s else c end,'Проверка '||i,'Описание',
   case when i=4 then 'Мебель' else 'Электроника' end,
   case when i=5 then 'Пермь' else 'Екатеринбург' end,
   case when i=3 then 7000 else 3000 end,
   case when i=2 then 'closed' else 'open' end,
   i=6,now()-interval '1 day',case when i=8 then now()-interval '1 hour' else now()+interval '1 day' end
 from generate_series(1,9) i;
 set local session_replication_role=origin;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',s,'role','authenticated')::text,true);
 perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due,'note','Буду в поездке'));
 select id into period from gimmi_absence.periods where seller_id=s and summary_at is null;
 update gimmi_absence.periods set started_at=now()-interval '2 days' where id=period;
 select count(*) into oldn from public.requests r where r.created_at>=now()-interval '2 days' and r.created_at<now()
 and exists(select from gimmi_absence.matches(r,s) x where x.seller_id=s);
 n:=gimmi_absence.count_wishes(s,now()-interval '2 days',now());
 if n<>oldn or n<>3 then raise exception 'FAIL неэквивалентный подбор % вместо %',n,oldn; end if;
 perform public.gimmi_seller_absence('warn','{}');
 set local session_replication_role=replica;update public.deals set status='completed' where id=d2;set local session_replication_role=origin;
 t:=clock_timestamp();perform public.gimmi_seller_absence('end','{}');
 if clock_timestamp()-t>interval '1 second' then raise exception 'FAIL медленный возврат'; end if;
 if gimmi_absence.active(s) is not null or (select summary_at from gimmi_absence.periods where id=period) is not null then raise exception 'FAIL возврат ждёт сводку'; end if;
 if not exists(select from gimmi_ops_v151.jobs where kind='absence:finish' and payload->>'seller'=s::text) then raise exception 'FAIL сводка не поставлена в очередь'; end if;
 if (select count(*) from public.notifications where title='Продавец вернулся' and recipient_id=b and offer_id=o)<>1
   or exists(select from public.notifications where title='Продавец вернулся' and recipient_id=c and offer_id=o2) then raise exception 'FAIL возврат покупателю выбранной активной сделки'; end if;
 perform gimmi_absence.finish_due(s);perform gimmi_absence.finish_due(s);
 if (select count(*) from public.notifications where recipient_id=s and title='Пока тебя не было')<>1
   or not exists(select from public.notifications where recipient_id=s and title='Пока тебя не было' and body='Сообщений: 0. Новых открытых желаний по твоей теме: 3.') then raise exception 'FAIL точная фоновая сводка'; end if;
 -- Повторное включение/выключение не создаёт второе предупреждение и возврат за сутки.
 perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due));perform public.gimmi_seller_absence('warn','{}');perform public.gimmi_seller_absence('end','{}');
 perform gimmi_absence.finish_due(s);
 if (select count(*) from public.notifications where recipient_id=b and title='Продавец вернулся')<>1 or
    (select count(*) from public.notifications where recipient_id=s and title='Пока тебя не было')<>1 then raise exception 'FAIL повтор или пустая сводка'; end if;
 -- Пустой период отмечается завершённым.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',e,'role','authenticated')::text,true);
 perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due));perform public.gimmi_seller_absence('end','{}');perform gimmi_absence.finish_due(e);
 if exists(select from gimmi_absence.periods where seller_id=e and summary_at is null) or exists(select from public.notifications where recipient_id=e and title='Пока тебя не было') then raise exception 'FAIL пустой период не закрыт'; end if;
 raise notice 'ok 958/961: тот же подбор, быстрое возвращение и очередь, вернулся только в активной сделке, предел, нет пустой сводки';
end $$;
-- Сломанный расчёт сводки не ломает общую уборку.
create or replace function gimmi_absence.count_wishes(p_seller uuid,p_start timestamptz,p_end timestamptz) returns integer language plpgsql stable security definer set search_path='' as $$begin raise exception 'Искусственный сбой сводки';end$$;
do $$
declare s uuid:=gen_random_uuid();
begin
 set local session_replication_role=replica;
 insert into auth.users(id,email) values(s,s||'@test.local');
 insert into gimmi_absence.periods(seller_id,started_at,ended_at,return_on) values(s,now()-interval '2 days',now()-interval '1 day',current_date-1);
 insert into gimmi_ops_v151.jobs(kind,status,finished_at,created_at) select 'a66-old-job','done',now()-interval '120 days',now()-interval '121 days' from generate_series(1,100);
 set local session_replication_role=origin;
 begin perform gimmi_absence.finish_due(s);raise exception 'FAIL не воспроизвели сбой';exception when sqlstate 'P0001' then if sqlerrm<>'Искусственный сбой сводки' then raise;end if;end;
 perform gimmi_ops_v151.cleanup();
 if exists(select from gimmi_ops_v151.jobs where kind='a66-old-job') then raise exception 'FAIL уборка зависит от сводки'; end if;
 raise notice 'ok 958: сбой сводки не отменяет уборку';
end $$;
rollback;
