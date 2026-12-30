-- 971, 950, 976, 978: синтетическая схема, без рабочих данных.
begin;
insert into auth.users(id,email) values
 ('97100000-0000-0000-0000-000000000001','a66-b@test.local'),
 ('97100000-0000-0000-0000-000000000002','a66-s1@test.local'),
 ('97100000-0000-0000-0000-000000000003','a66-s2@test.local'),
 ('97100000-0000-0000-0000-000000000004','a66-s3@test.local');
set local session_replication_role=replica;
insert into public.requests(id,buyer_id,title,description,city,category,budget,status,expires_at,created_at)
values ('97110000-0000-0000-0000-000000000001','97100000-0000-0000-0000-000000000001','Проверка 971','Кофемашина, новая','Екатеринбург','Электроника',90000,'open',now()+interval '10 days',now()-interval '9 days');
insert into public.offers(id,request_id,seller_id,price,description) values
 ('97120000-0000-0000-0000-000000000001','97110000-0000-0000-0000-000000000001','97100000-0000-0000-0000-000000000002',85000,'Первый'),
 ('97120000-0000-0000-0000-000000000002','97110000-0000-0000-0000-000000000001','97100000-0000-0000-0000-000000000003',85000,'Второй'),
 ('97120000-0000-0000-0000-000000000003','97110000-0000-0000-0000-000000000001','97100000-0000-0000-0000-000000000004',85000,'Снятый');
-- Фикстура снятого предложения; функция removed использует price_asks.answer.
insert into gimmi_market.price_asks(offer_id,answer,answered_at) values ('97120000-0000-0000-0000-000000000003',false,now());
set local session_replication_role=origin;
select set_config('request.jwt.claims','{"sub":"97100000-0000-0000-0000-000000000001","role":"authenticated"}',true);
set local role authenticated;
select public.hochu_request_edit_v240('97110000-0000-0000-0000-000000000001',(select revision from public.requests where id='97110000-0000-0000-0000-000000000001'),'Проверка 971','Кофемашина, новая','Электроника','Екатеринбург',70000,'{}');
reset role;
select gimmi_outbox.run('{"t":"requests","op":"CHANGED","id":"97110000-0000-0000-0000-000000000001"}');
do $$begin
 if (select count(*) from public.notifications where request_id='97110000-0000-0000-0000-000000000001' and title='Покупатель изменил желание' and body like '%90 000 ₽, стал 70 000 ₽%')<>2 then raise exception '971: не доставлены два уведомления'; end if;
 if (select count(*) from gimmi_market.wish_changes where fields @>array['бюджет'])<>2 then raise exception '971: отсутствует отметка'; end if;
end$$;
-- Вторая правка за 15 минут — новая сумма, прежняя запись.
set local role authenticated;
select public.hochu_request_edit_v240('97110000-0000-0000-0000-000000000001',(select revision from public.requests where id='97110000-0000-0000-0000-000000000001'),'Проверка 971','Кофемашина, новая','Электроника','Екатеринбург',65000,'{}');
reset role;
select gimmi_outbox.run('{"t":"requests","op":"CHANGED","id":"97110000-0000-0000-0000-000000000001"}');
do $$begin
 if (select count(*) from public.notifications where request_id='97110000-0000-0000-0000-000000000001' and title='Покупатель изменил желание' and body like '%90 000 ₽, стал 65 000 ₽%')<>2 then raise exception '971: повтор не склеен'; end if;
end$$;
-- Запятая: добавляет отметку об описании, но не создаёт уведомления.
set local role authenticated;
select public.hochu_request_edit_v240('97110000-0000-0000-0000-000000000001',(select revision from public.requests where id='97110000-0000-0000-0000-000000000001'),'Проверка 971','Кофемашина новая','Электроника','Екатеринбург',65000,'{}');
reset role;
do $$begin
 if exists(select 1 from gimmi_market.wish_changes where pending) then raise exception '971: запятая поставила рассылку'; end if;
 if (select count(*) from public.notifications where request_id='97110000-0000-0000-0000-000000000001' and title='Покупатель изменил желание')<>2 then raise exception '971: лишнее уведомление'; end if;
end$$;
-- Контракт нового поля при сохранении прежней схемы состояний:
-- продавец видит точную отметку только своего предложения, покупатель не видит её,
-- общий снимок аккаунта возвращает те же состояния, что непосредственный RPC.
do $$declare a uuid; expected uuid; states jsonb; snap jsonb; marked integer;
begin
 for i in 1..4 loop
   a:=('97100000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid;
   expected:=case when i in (2,3) then ('97120000-0000-0000-0000-'||lpad((i-1)::text,12,'0'))::uuid end;
   perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
   set local role authenticated;
   states:=public.gimi_states_v121();
   snap:=public.gimmi_account_snapshot()->'states';
   if states is distinct from snap then raise exception '971: различие снимка и состояний для %',i;end if;
   if exists(select from jsonb_array_elements(states->'offers') j where not (j ? 'wish_changed')) then raise exception '971: нет поля отметки для %',i;end if;
   select count(*) into marked from jsonb_array_elements(states->'offers') j where j->'wish_changed' is distinct from 'null'::jsonb;
   if marked<>(case when expected is null then 0 else 1 end) then raise exception '971: отметка лишнего предложения для %',i;end if;
   if expected is not null and not exists(select from jsonb_array_elements(states->'offers') j where j->>'offer_id'=expected::text and jsonb_array_length(j->'wish_changed')=2 and (j->'wish_changed') @> '["бюджет","описание"]'::jsonb) then raise exception '971: нет точной отметки продавца %',i;end if;
   if i=1 and (select count(*) from jsonb_array_elements(states->'offers') j where j->>'request_id'='97110000-0000-0000-0000-000000000001')<>3 then raise exception '971: покупатель должен видеть все три прежние строки состояний';end if;
   reset role;
 end loop;
 raise notice 'ok 971: точное поле отметки в обоих RPC, видимость продавца, исключение покупателя и снятого предложения';
end$$;
-- Проверка новых вариантов и старых значений.
select set_config('request.jwt.claims','{"sub":"97100000-0000-0000-0000-000000000001","role":"authenticated"}',true);
set local role authenticated;
select public.gimi_request_alternatives_v117('97110000-0000-0000-0000-000000000001',array['time','provider','used'],'');
reset role;
do $$begin
 if not exists(select 1 from public.requests where id='97110000-0000-0000-0000-000000000001' and alt_options @>array['time','provider','used']) then raise exception '978: новые либо старые варианты потеряны'; end if;
end$$;
-- 976: старый заказ компании находится до отсечения первых 40 строк.
set local session_replication_role=replica;
insert into gimi_v145_private.corp_requests(request_id,buyer_id,quantity,budget_mode,need_by,company_name,hide_company,inn,contact_name)
 values('97110000-0000-0000-0000-000000000001','97100000-0000-0000-0000-000000000001',2,'total',current_date+10,'Скрытая компания',true,'1234567890','Контакт');
insert into public.requests(buyer_id,title,description,city,category,budget,status,expires_at,created_at)
 select '97100000-0000-0000-0000-000000000001','Обычное желание '||g,'Товар','Екатеринбург','Электроника',65000,'open',now()+interval '10 days',now() from generate_series(1,61) g;
set local session_replication_role=origin;
select set_config('request.jwt.claims','{"role":"anon"}',true);
set local role anon;
do $$declare a jsonb;b jsonb;
begin
 a:=public.gimi_catalog_v138('{"buyer_kind":"corp","city":"екатеринбург","min":"60000","max":"70000"}',0);
 b:=public.gimi_catalog_v138('{"buyer_kind":"private","city":"екатеринбург","min":"60000","max":"70000"}',0);
 if a->>'total'<>'1' or a#>>'{items,0,id}'<>'97110000-0000-0000-0000-000000000001' then raise exception '976: старый заказ потерян %',a; end if;
 if b->>'total'<>'61' or jsonb_array_length(b->'items')<>40 then raise exception '976: люди/размер страницы %',b->>'total';end if;
 if a::text like '%Скрытая компания%' then raise exception '976: раскрыто имя'; end if;
 if public.gimmi_corp_catalog_mark('aaaaaaaa-0000-0000-0000-000000000001') then raise exception '976: ложная метка';end if;
end$$;
reset role;
-- 950: отменённая сделка, срок претензии и отдельное предложение другого продавца.
set local session_replication_role=replica;
insert into gimi_v145_private.corp_offers(offer_id,seller_id,vat,make_days) values('97120000-0000-0000-0000-000000000001','97100000-0000-0000-0000-000000000002','with',5);
set local session_replication_role=origin;

set local session_replication_role=replica;
insert into public.deals(id,request_id,offer_id,buyer_id,seller_id,status,selected_at)
values('97130000-0000-0000-0000-000000000001','97110000-0000-0000-0000-000000000001','97120000-0000-0000-0000-000000000001','97100000-0000-0000-0000-000000000001','97100000-0000-0000-0000-000000000002','cancelled',now()-interval '2 days');
insert into hochu_workspace_private.events(deal_id,actor_id,stage,created_at) values('97130000-0000-0000-0000-000000000001','97100000-0000-0000-0000-000000000002','cancelled',now()-interval '1 day');
insert into public.offer_images(offer_id,path) values('97120000-0000-0000-0000-000000000001','97100000-0000-0000-0000-000000000002/old.jpg');
insert into storage.objects(bucket_id,name,owner) values('hochu-offer-images','97100000-0000-0000-0000-000000000002/old.jpg','97100000-0000-0000-0000-000000000002');
set local session_replication_role=origin;
select set_config('request.jwt.claims','{"sub":"97100000-0000-0000-0000-000000000002","role":"authenticated"}',true);
do $$begin
 begin update public.offer_images set path='new.jpg' where offer_id='97120000-0000-0000-0000-000000000001'; raise exception '950: заменено фото';
 exception when sqlstate '55000' then if sqlerrm<>'По этому предложению может быть открыт спор: фото и условия пока не меняются' then raise;end if;end;
 begin delete from storage.objects where name='97100000-0000-0000-0000-000000000002/old.jpg'; raise exception '950: файл удалён';
 exception when sqlstate '55000' then if sqlerrm<>'По этому предложению может быть открыт спор: фото и условия пока не меняются' then raise;end if;end;
 if gimmi_market.offer_protection('97120000-0000-0000-0000-000000000002') is not null then raise exception '950: заморожено чужое предложение';end if;
end$$;
set local role authenticated;
do $$begin
 begin perform public.gimi_corp_offer_save_v145('97120000-0000-0000-0000-000000000001','{"vat":"without","make_days":90}');raise exception '950: корпоративные условия изменены';
 exception when sqlstate '55000' then if sqlerrm<>'По этому предложению может быть открыт спор: фото и условия пока не меняются' then raise;end if;end;
end$$;
reset role;
do $$begin if not exists(select 1 from gimi_v145_private.corp_offers where offer_id='97120000-0000-0000-0000-000000000001' and vat='with' and make_days=5) then raise exception '950: данные условий изменились';end if;end$$;
update hochu_workspace_private.events set created_at=now()-interval '15 days' where deal_id='97130000-0000-0000-0000-000000000001';
do $$begin if gimmi_market.offer_protection('97120000-0000-0000-0000-000000000001') is not null then raise exception '950: блокировка не снята после срока';end if;end$$;
set local role authenticated;
select public.gimi_corp_offer_save_v145('97120000-0000-0000-0000-000000000001','{"vat":"without","make_days":4}');
reset role;
set local session_replication_role=replica;
insert into hochu_growth_private.cases(deal_id,opened_by,reason,status) values('97130000-0000-0000-0000-000000000001','97100000-0000-0000-0000-000000000001','Оплата переведена, спор открыт','open');
set local session_replication_role=origin;
do $$begin
 if gimmi_market.offer_protection('97120000-0000-0000-0000-000000000001')<>'claim' then raise exception '950: открытый спор не защищён';end if;
 if not exists(select 1 from storage.objects where name='97100000-0000-0000-0000-000000000002/old.jpg') then raise exception '950: файл потерян';end if;
end$$;
set local role authenticated;
do $$begin
 begin perform public.gimi_corp_offer_save_v145('97120000-0000-0000-0000-000000000001','{"vat":"with","make_days":99}');raise exception '950: открытый спор не помешал смене условий';
 exception when sqlstate '55000' then if sqlerrm<>'По этому предложению может быть открыт спор: фото и условия пока не меняются' then raise;end if;end;
end$$;
reset role;
do $$begin if not exists(select 1 from gimi_v145_private.corp_offers where offer_id='97120000-0000-0000-0000-000000000001' and vat='without' and make_days=4) then raise exception '950: условия изменены после открытия спора';end if;end$$;
rollback;
