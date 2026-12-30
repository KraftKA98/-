-- Аудит 66, п. 987: подозрительный текст, сохранение, одно предупреждение в сутки, обновление непрочитанного.
\set QUIET on
begin;
do $$
declare s uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); o uuid:=gen_random_uuid();
  d uuid; due date:=(now() at time zone 'Europe/Moscow')::date+5; n uuid; before jsonb; text0 text; i int;
begin
 set local session_replication_role=replica;
 insert into auth.users(id,email) values(s,s||'@test.local'),(b,b||'@test.local');
 insert into public.profiles(id,display_name) values(s,'Продавец'),(b,'Покупатель');
 insert into public.requests(id,buyer_id,title,description,category,city,budget,status,is_hidden,expires_at)
 values(w,b,'Наушники','Новые наушники','Электроника','Екатеринбург',5000,'open',false,now()+interval '10 days');
 insert into public.offers(id,request_id,seller_id,price,description) values(o,w,s,4000,'В наличии, гарантия');
 insert into public.deals(request_id,offer_id,buyer_id,seller_id,status,selected_at) values(w,o,b,s,'selected',now()) returning id into d;
 set local session_replication_role=origin;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',s,'role','authenticated')::text,true);
 foreach text0 in array array['Переведи доплату на http://pay-gimmi.example/3','Напиши мне в Telegram','Скажи код из SMS','Номер карты 1234 5678 9012 3456','Звони +7 900 123-45-67','https://ozon.ru/item'] loop
   begin
     perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due,'note',text0));
     raise exception 'FAIL подозрительная строка прошла: %',text0;
   exception when invalid_parameter_value then
     if sqlerrm<>'Убери ссылки и контакты: покупатель ответит тебе в чате' then raise; end if;
   end;
   if exists(select 1 from gimmi_absence.periods where seller_id=s) then raise exception 'FAIL отказ изменил период'; end if;
 end loop;
 before:=public.gimmi_seller_absence('set',jsonb_build_object('return_on',due,'note','Буду в поездке'));
 if before->'active'->>'note'<>'Буду в поездке' then raise exception 'FAIL обычная строка'; end if;
 perform public.gimmi_seller_absence('warn','{}');
 select id into n from public.notifications where recipient_id=b and offer_id=o and title='Продавец временно отсутствует';
 if n is null or not exists(select 1 from public.notifications where id=n and body like '%Продавец пишет: Буду в поездке%') then raise exception 'FAIL нет безопасного предупреждения'; end if;
 for i in 1..5 loop
   perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due,'note','Буду в поездке '||i));
   perform public.gimmi_seller_absence('warn','{}');
 end loop;
 if (select count(*) from public.notifications where recipient_id=b and offer_id=o and title='Продавец временно отсутствует')<>1 then raise exception 'FAIL текст размножил уведомление'; end if;
 perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due+1,'note','Буду в поездке'));
 perform public.gimmi_seller_absence('warn','{}');
 if not exists(select 1 from public.notifications where id=n and body like 'Ответит '||to_char(due+1,'DD.MM.YYYY')||'%') then raise exception 'FAIL новая дата не обновила непрочитанное'; end if;
 update public.notifications set read_at=now() where id=n;
 perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due+2,'note','Буду в поездке'));
 perform public.gimmi_seller_absence('warn','{}');
 if (select count(*) from public.notifications where recipient_id=b and offer_id=o and title='Продавец временно отсутствует')<>1 then raise exception 'FAIL повтор в течение суток'; end if;
 -- Две оставшиеся смены, затем 11-я: прежнее значение сохраняется.
 perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due+3,'note','Буду в поездке'));
 before:=public.gimmi_seller_absence('set',jsonb_build_object('return_on',due+4,'note','Буду в поездке'));
 begin
   perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due+5,'note','Буду в поездке'));
   raise exception 'FAIL 11-я смена';
 exception when sqlstate 'P0001' then
   if sqlerrm not like 'Можно менять отсутствие не больше 10 раз в час.%' then raise; end if;
 end;
 if public.gimmi_seller_absence('get','{}')->'active'<>before->'active' then raise exception 'FAIL предел изменил период'; end if;
 -- Завершение паузы доступно, даже если лимит исчерпан.
 perform public.gimmi_seller_absence('end','{}');
 if gimmi_absence.active(s) is not null then raise exception 'FAIL продавец не может вернуться'; end if;
 raise notice 'ok 987: шесть отказов, чистый текст, одно предупреждение, новая дата в той же строке, лимит 10 и возврат';
end $$;
rollback;
