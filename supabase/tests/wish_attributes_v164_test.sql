-- ГИММИ 164.3.71 (аудит, п. 091): поле requests.attributes — марка, модель, срок покупки. Стенд: сквозные миграции, без данных.
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.ok(c boolean, n text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', n; end if; raise notice 'ok %', n; end $$;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000009101','wa_a@example.test'),('00000000-0000-4000-8000-000000009102','wa_b@example.test') on conflict do nothing;
insert into public.profiles(id,display_name,city) values ('00000000-0000-4000-8000-000000009101','Покупатель','Екатеринбург'),('00000000-0000-4000-8000-000000009102','Продавец','Екатеринбург') on conflict (id) do nothing;

-- Разбор: одна функция на все места.
select pg_temp.ok(public.gimmi_wish_attributes(E'Срок покупки: На этой неделе\nДата выбора срока: 2026-12-22\nБренд / марка: Apple \nМодель: iPhone 15\nСостояние: Новое\n\nСвободный текст')
  = '{"brand":"Apple","model":"iPhone 15","timing":"На этой неделе","timing_date":"2026-12-22"}', 'все четыре ключа');
select pg_temp.ok(public.gimmi_wish_attributes(null) = '{}' and public.gimmi_wish_attributes('') = '{}' and public.gimmi_wish_attributes('Просто текст. Модель любая') = '{}', 'без строк — пустой объект');
select pg_temp.ok(public.gimmi_wish_attributes(E'Бренд / марка: LG\r\nМодель:   \r\n') = '{"brand":"LG"}', 'пустое значение не считается, перенос строки Windows');
select pg_temp.ok(public.gimmi_wish_attributes(E'Ищу подарок\nСрок покупки: Сегодня') = '{}', 'срок — только первой строкой, как пишет форма');
select pg_temp.ok(public.gimmi_due_v149(E'Срок покупки: Сегодня\nДата выбора срока: 2026-12-23') = date '2026-12-23'
  and public.gimmi_due_v149(E'Срок покупки: На этой неделе\nДата выбора срока: 2026-12-23\nтекст') = date '2026-12-27'
  and public.gimmi_due_v149(E'Срок покупки: Не спешу\nДата выбора срока: 2026-12-23') is null
  and public.gimmi_due_v149(E'Срок покупки: Сегодня') is null
  and public.gimmi_due_v149(E'Срок покупки: Сегодня\nДата выбора срока: 2026-13-45') is null, 'крайний день покупки — как раньше');

-- Желание вошедшего: поле заполняется само, руками его не подменить.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000009101","role":"authenticated","aal":"aal1"}',true);
insert into public.requests(id,buyer_id,title,description,category,city,budget) values
 ('00000000-0000-4000-8000-000000009111','00000000-0000-4000-8000-000000009101','Телефон', E'Бренд / марка: Apple\nМодель: iPhone 15\n\nЖелательно чёрный','Телефоны и аксессуары','Екатеринбург',50000);
select pg_temp.ok((select attributes from public.requests where id='00000000-0000-4000-8000-000000009111') = '{"brand":"Apple","model":"iPhone 15"}', 'новое желание пишет поле');
do $$ begin
  insert into public.requests(id,buyer_id,title,description,category,city,budget,attributes) values
   (gen_random_uuid(),'00000000-0000-4000-8000-000000009101','Телефон','','Телефоны и аксессуары','Екатеринбург',1,'{"brand":"X"}');
  raise exception 'FAIL: поле записалось напрямую';
exception when generated_always then raise notice 'ok поле нельзя записать напрямую'; end $$;
-- Правка свободного текста через форму: марка и модель на месте, ответ правки несёт поле.
select pg_temp.ok((public.hochu_request_edit_v240('00000000-0000-4000-8000-000000009111',(select revision from public.requests where id='00000000-0000-4000-8000-000000009111'),'Нужна трубка',
  E'Бренд / марка: Apple\nМодель: iPhone 15\n\nЦвет любой, срочно','Телефоны и аксессуары','Екатеринбург',52000,'{}')->'attributes') = '{"brand":"Apple","model":"iPhone 15"}', 'после правки описания поле цело');
select pg_temp.ok((public.gimmi_account_snapshot()::text) like '%"attributes": {"brand": "Apple"%', 'снимок аккаунта отдаёт поле');

-- Каталог и главная гостя.
reset role;
select set_config('request.jwt.claims','',true);
set local role anon;
select pg_temp.ok((select attributes->>'brand' from public.requests where id='00000000-0000-4000-8000-000000009111') = 'Apple', 'гость читает поле');
select pg_temp.ok(public.gimmi_home_bootstrap_v156(40)::text like '%"attributes": {"brand": "Apple"%', 'главная отдаёт поле');
select pg_temp.ok(public.gimi_catalog_v138('{"product":{"brands":["apple"],"model":"","details":{}}}'::jsonb)::text like '%"brand": "Apple"%', 'фильтр каталога по марке находит желание и отдаёт поле');
select pg_temp.ok(public.gimi_catalog_v138('{"product":{"brands":["samsung"],"model":"","details":{}}}'::jsonb)::text not like '%00000000-0000-4000-8000-000000009111%', 'чужая марка не подходит');
reset role;
select pg_temp.ok(public.gimi_product_match_v138('Трубка', E'Бренд / марка: Apple\nМодель: Айфон 15\nСостояние: Новое', '{"brands":["apple"],"model":"iphone 15","modelKey":"iphone15","exact":true,"details":{"condition":"новое"}}')
  and not public.gimi_product_match_v138('Трубка', E'Бренд / марка: Apple\nМодель: iPhone 14', '{"brands":["apple"],"model":"iphone 15","modelKey":"iphone15","exact":true,"details":{}}'), 'фильтр по модели: русское написание, другая модель отсеяна');

-- Сохранённый поиск по марке и модели.
insert into public.saved_searches(id,user_id,name,query,category,city,brand,brand_keys,model,model_keys) values
 ('00000000-0000-4000-8000-000000009121','00000000-0000-4000-8000-000000009102','айфон','','','','Apple','{apple}','iPhone 15','{iphone15}');
select pg_temp.ok((select hochu_search_private.matches(s,r) from public.saved_searches s, public.requests r where s.id='00000000-0000-4000-8000-000000009121' and r.id='00000000-0000-4000-8000-000000009111'), 'сохранённый поиск находит желание');
-- Созвездия: и записанная строка, и собранная в памяти (вступление в группу).
select pg_temp.ok((select (gimmi_v151_stars.feat(r)).brand = 'Apple' and (gimmi_v151_stars.feat(r)).model = 'iPhone 15' from public.requests r where r.id='00000000-0000-4000-8000-000000009111'), 'созвездия читают поле');
do $$ declare r public.requests; begin
  r.id := gen_random_uuid(); r.title := 'Кофемашина'; r.category := 'Телефоны и аксессуары'; r.city := 'Екатеринбург'; r.budget := 10; r.quantity := 1; r.description := E'Бренд / марка: Bosch\nМодель: CTL636';
  perform pg_temp.ok((gimmi_v151_stars.feat(r)).brand = 'Bosch' and (gimmi_v151_stars.feat(r)).model = 'CTL636', 'строка в памяти без поля тоже распознаётся');
end $$;
select pg_temp.ok(not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','hochu_search_private','gimi_v117_private','gimmi_v151_stars')
  and p.proname in ('matches','match','feat','gimi_product_match_v138','gimmi_due_v149') and p.prosrc ~* '(Бренд / марка|''Модель''|\^Модель|Срок покупки:)'), 'марку, модель и срок разбирает одна функция');
rollback;
