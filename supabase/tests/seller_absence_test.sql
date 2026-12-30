-- П. 932. Проверка календаря отсутствия, доступа и расчёта времени только на стенде.
\set QUIET on
begin;
do $$
declare s uuid := md5('absence-seller')::uuid; b uuid := md5('absence-buyer')::uuid; w uuid := md5('absence-wish')::uuid;
  c uuid:=md5('absence-other-seller')::uuid; o uuid:=md5('absence-offer')::uuid; w2 uuid:=md5('absence-next-wish')::uuid;
  due date := (now() at time zone 'Europe/Moscow')::date + 5; a jsonb; e text;
begin
  set local session_replication_role = replica;
  insert into auth.users(id,email,created_at) values(s,'absence-s@test.local',now()-interval '90 days'),(b,'absence-b@test.local',now()-interval '90 days'),(c,'absence-c@test.local',now()-interval '90 days');
  insert into public.profiles(id,display_name) values(s,'Продавец'),(b,'Покупатель'),(c,'Другой продавец');
  insert into public.seller_subscriptions(seller_id,category,city,enabled) values(s,'Электроника','Екатеринбург',true),(c,'Электроника','Екатеринбург',true);
  insert into public.requests(id,buyer_id,title,description,category,city,budget,status,is_hidden,created_at,expires_at)
  values(w,b,'Наушники','Новые наушники','Электроника','Екатеринбург',5000,'open',false,now(),now()+interval '10 days');
  insert into public.offers(id,request_id,seller_id,price,description,created_at) values(o,w,s,4000,'В наличии, гарантия год',now()-interval '10 days');
  insert into public.deals(request_id,offer_id,buyer_id,seller_id,status,selected_at) values(w,o,b,s,'selected',now()-interval '10 days');
  set local session_replication_role = origin;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',s,'role','authenticated')::text,true);
  if not exists (select 1 from gimmi_outbox.request_sellers((select r from public.requests r where r.id=w)) where seller_id=s) then raise exception 'FAIL исходный подбор'; end if;
  begin
    perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due+30)); raise exception 'FAIL нет отказа';
  exception when invalid_parameter_value then
    if sqlerrm <> 'Дата возвращения должна быть в ближайшие 30 дней' then raise; end if;
  end;
  if exists(select 1 from gimmi_absence.periods where seller_id=s) then raise exception 'FAIL отказ изменил данные'; end if;
  a := public.gimmi_seller_absence('set',jsonb_build_object('return_on',due,'note','Буду в поездке'));
  if a->'active'->>'return_on'<>due::text then raise exception 'FAIL дата %',a; end if;
  if exists (select 1 from gimmi_outbox.request_sellers((select r from public.requests r where r.id=w)) where seller_id=s) then raise exception 'FAIL отсутствующий приглашён'; end if;
  perform gimmi_outbox.request_match((select r from public.requests r where r.id=w),'{}');
  if exists(select 1 from public.notifications where request_id=w and recipient_id=s and title in('Подходящая заявка','⭐ PRO · Умное совпадение'))
     or not exists(select 1 from public.notifications where request_id=w and recipient_id=c and title='Подходящая заявка') then raise exception 'FAIL волна не передана другому продавцу'; end if;
  perform public.gimmi_seller_absence('warn','{}'); perform public.gimmi_seller_absence('warn','{}');
  if (select count(*) from public.notifications where request_id=w and recipient_id=b and title='Продавец временно отсутствует')<>1
     or not exists(select 1 from public.deals where request_id=w and status='selected') then raise exception 'FAIL предупреждение или состояние сделки'; end if;
  if gimmi_absence.work_seconds(s,now()-interval '1 hour',now()+interval '2 hours') > 3601 then raise exception 'FAIL рабочее время включает отсутствие'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  if public.gimmi_seller_absence('get','{}')->'active' <> 'null'::jsonb then raise exception 'FAIL чужое отсутствие'; end if;
  if public.gimmi_seller_absence('offers',jsonb_build_object('ids',jsonb_build_array(w))) <> '{}'::jsonb then raise exception 'FAIL чужая запись'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',s,'role','authenticated')::text,true);
  perform public.gimmi_seller_absence('end','{}');
  if public.gimmi_seller_absence('get','{}')->'active' <> 'null'::jsonb then raise exception 'FAIL не вернулся'; end if;
  perform public.gimmi_seller_absence('end','{}');
  perform gimmi_absence.finish_due(s);
  if (select count(*) from public.notifications where recipient_id=s and title='Пока тебя не было')<>0 then raise exception 'FAIL пустая сводка'; end if;
  if not exists (select 1 from gimmi_outbox.request_sellers((select r from public.requests r where r.id=w)) where seller_id=s) then raise exception 'FAIL подбор не восстановлен'; end if;
  -- Наступил день возврата: отдельный интервал, вопрос и желание во время паузы.
  perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due));
  update gimmi_absence.periods set started_at=now()-interval '2 days', ended_at=now()-interval '1 day' where seller_id=s and summary_at is null;
  set local session_replication_role = replica;
  insert into public.requests(id,buyer_id,title,description,category,city,budget,status,is_hidden,created_at,expires_at)
  values(w2,b,'Наушники 2','Новые наушники','Электроника','Екатеринбург',5000,'open',false,now()-interval '36 hours',now()+interval '10 days');
  insert into public.messages(offer_id,sender_id,body,created_at) values(o,b,'Когда передадите?',now()-interval '36 hours'),(o,s,'Завтра',now()-interval '12 hours');
  set local session_replication_role = origin;
  perform gimmi_absence.finish_due(); perform gimmi_absence.finish_due();
  if (select count(*) from public.notifications where recipient_id=s and title='Пока тебя не было')<>1 then raise exception 'FAIL сводка после наступления срока'; end if;
  if not exists(select 1 from public.notifications where recipient_id=s and title='Пока тебя не было' and body='Сообщений: 1. Новых открытых желаний по твоей теме: 1.') then raise exception 'FAIL точные числа сводки'; end if;
  if exists(select 1 from gimmi_outbox.request_sellers((select r from public.requests r where r.id=w2)) where seller_id=s) then raise exception 'FAIL поздняя волна после отпуска'; end if;
  if (select median_minutes from gimmi_v156_private.response_compute(s))<>720 then raise exception 'FAIL расчёт скорости ответа после паузы'; end if;
  raise notice 'ok  932: срок и отказ, переданная волна, предупреждение без остановки сделки, скорость, доступ, возврат и сводка точными числами';
end $$;
rollback;
