-- ГИММИ, новый аудит, п. 510: подсказки «Знаю, где купить». Стенд: сквозные миграции, без данных.
-- Каждый отказ: запрещённое действие, точный текст, в базе ничего не изменилось, то же действие без нарушения проходит.
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.ok(c boolean, n text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', n; end if; raise notice 'ok %', n; end $$;
create or replace function pg_temp.tip(who uuid, act text, data jsonb) returns text language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('role', 'authenticated', true);
  begin r := public.gimmi_tips(act, data); perform set_config('role', 'postgres', true); return 'ok:' || r::text;
  exception when others then perform set_config('role', 'postgres', true); return sqlerrm; end;
end $$;
create or replace function pg_temp.snap() returns text language sql as $$
  select (select count(*) || '/' || coalesce(md5(string_agg(t::text, ',' order by id)), '') from gimmi_tips.tips t) || '|' || (select coalesce(md5(string_agg(t::text, ',' order by request_id, author_id)), '') from gimmi_tips.sent t) || '|' || (select count(*) from public.notifications) || '|' || (select count(*) from public.hochu_reports) $$;
create temp table was(v text);
insert into was values ('');
create or replace function pg_temp.same() returns boolean language sql as $$ select pg_temp.snap() = (select v from was) $$;
create or replace function pg_temp.keep() returns void language sql as $$ update was set v = pg_temp.snap() $$;

insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000005101','ta@example.test'),('00000000-0000-4000-8000-000000005102','tb@example.test'),('00000000-0000-4000-8000-000000005103','tc@example.test'),('00000000-0000-4000-8000-000000005104','td@example.test');
insert into public.profiles(id,display_name,city) values ('00000000-0000-4000-8000-000000005101','Анна','Пермь'),('00000000-0000-4000-8000-000000005102','Борис','Пермь'),('00000000-0000-4000-8000-000000005103','Вера','Пермь'),('00000000-0000-4000-8000-000000005104','Глеб','Пермь') on conflict (id) do update set display_name=excluded.display_name;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-000000005101', 'role', 'authenticated', 'aal', 'aal1')::text, true);
insert into public.requests(id,buyer_id,title,description,category,city,budget) values
 ('00000000-0000-4000-8000-000000005111','00000000-0000-4000-8000-000000005101','Починить молнию на куртке','','Одежда','Пермь',1500),
 ('00000000-0000-4000-8000-000000005112','00000000-0000-4000-8000-000000005101','Старый фотоаппарат','','Электроника','Пермь',3000);
delete from public.notifications;

-- Предпосылка пункта: подсказку через «Вопросы» автор видит как вопрос продавца, хотя спрашивал не продавец.
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-000000005102', 'role', 'authenticated', 'aal', 'aal1')::text, true);
select hochu_questions_private.ask('00000000-0000-4000-8000-000000005112', 'На Малышева есть мастерская, там чинят');
select pg_temp.ok((select title from public.notifications where recipient_id='00000000-0000-4000-8000-000000005101' and qa_event='question_asked') like '%опрос%' and not exists(select 1 from public.seller_subscriptions where seller_id='00000000-0000-4000-8000-000000005102'), 'предпосылка: подсказка через «Вопросы» приходит автору как вопрос продавца, хотя человек не продавец');
delete from public.notifications;

-- Список до подсказок.
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','list','{"request_id":"00000000-0000-4000-8000-000000005111"}') = 'ok:{"mine": false, "items": [], "can_add": true}', 'чужое открытое желание: подсказать можно');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005101','list','{"request_id":"00000000-0000-4000-8000-000000005111"}') = 'ok:{"mine": true, "items": [], "can_add": false}', 'своё желание: подсказок нет, самому подсказать нельзя');

-- Отказы при записи.
select pg_temp.keep();
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005101','add','{"request_id":"00000000-0000-4000-8000-000000005111","body":"Мастерская на Ленина, 10, второй этаж"}') = 'Это твоё желание: подсказку пишут другие', 'отказ: своё желание');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add','{"request_id":"00000000-0000-4000-8000-000000005111","body":"Ленина 10"}') = 'Подсказка — от 10 до 300 знаков: что и где продаётся', 'отказ: слишком коротко');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add',jsonb_build_object('request_id','00000000-0000-4000-8000-000000005111','body',repeat('я',301))) = 'Подсказка — от 10 до 300 знаков: что и где продаётся', 'отказ: слишком длинно');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add','{"request_id":"00000000-0000-4000-8000-000000005111","body":"Смотри тут https://remont.example/zip — чинят быстро"}') = 'Без ссылок, телефонов и почты: напиши название места и улицу', 'отказ: ссылка');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add','{"request_id":"00000000-0000-4000-8000-000000005111","body":"Позвони мастеру +7 912 345-67-89, он починит"}') = 'Без ссылок, телефонов и почты: напиши название места и улицу', 'отказ: телефон');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add','{"request_id":"00000000-0000-4000-8000-000000005111","body":"Напиши на master@example.com, чинят молнии"}') = 'Без ссылок, телефонов и почты: напиши название места и улицу', 'отказ: почта');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add','{"request_id":"00000000-0000-4000-8000-000000005111","body":"Мастерская на Ленина, 10, второй этаж","price":"много"}') = 'Цена — число больше нуля', 'отказ: цена не число');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add','{"request_id":"00000000-0000-4000-8000-000000005111","body":"Мастерская на Ленина, 10, второй этаж","price":0}') = 'Цена — число больше нуля', 'отказ: цена ноль');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','nope','{}') = 'Неизвестное действие', 'отказ: неизвестное действие');
update public.requests set status = 'closed' where id = '00000000-0000-4000-8000-000000005112';
select pg_temp.keep();
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add','{"request_id":"00000000-0000-4000-8000-000000005112","body":"Комиссионный на Мира, 5, витрина у входа"}') = 'К этому желанию подсказки уже не нужны', 'отказ: желание закрыто');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add','{"request_id":"00000000-0000-4000-8000-000000005199","body":"Комиссионный на Мира, 5, витрина у входа"}') = 'К этому желанию подсказки уже не нужны', 'отказ: желания нет');
select pg_temp.ok(pg_temp.same(), 'ни один отказ ничего не записал');
update public.requests set status = 'open' where id = '00000000-0000-4000-8000-000000005112';
select pg_temp.ok(pg_temp.tip(null,'list','{"request_id":"00000000-0000-4000-8000-000000005111"}') = 'Войди в активный аккаунт', 'отказ: без входа');

-- То же действие без нарушения.
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add','{"request_id":"00000000-0000-4000-8000-000000005111","body":"  Мастерская   на Ленина, 10, второй этаж ","price":"400"}') like 'ok:%"own": true%', 'подсказка записана');
select pg_temp.ok((select body = 'Мастерская на Ленина, 10, второй этаж' and price = 400 and verdict is null from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102'), 'текст без лишних пробелов, цена сохранена');
select pg_temp.ok((select title || '|' || body || '|' || request_id from public.notifications where recipient_id='00000000-0000-4000-8000-000000005101') = 'Тебе подсказали, где купить|По желанию «Починить молнию на куртке»: Мастерская на Ленина, 10, второй этаж|00000000-0000-4000-8000-000000005111', 'автору желания — уведомление без слова «продавец»');
select pg_temp.keep();
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add','{"request_id":"00000000-0000-4000-8000-000000005111","body":"Ещё одна мастерская на Мира, 5, подвал"}') = 'Ты уже подсказал по этому желанию', 'отказ: вторая подсказка от того же человека');
select pg_temp.ok(pg_temp.same(), 'вторая подсказка ничего не записала');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005103','add','{"request_id":"00000000-0000-4000-8000-000000005111","body":"Дом быта на Мира, 5: чинят при тебе"}') like 'ok:%', 'другой человек подсказать может');

-- Кто что видит.
select pg_temp.ok((pg_temp.tip('00000000-0000-4000-8000-000000005101','list','{"request_id":"00000000-0000-4000-8000-000000005111"}'))::text like '%"name": "Борис"%"name": "Вера"%' , 'автор желания видит обе подсказки с именами');
select pg_temp.ok(jsonb_array_length((substr(pg_temp.tip('00000000-0000-4000-8000-000000005102','list','{"request_id":"00000000-0000-4000-8000-000000005111"}'),4))::jsonb->'items') = 1 and (substr(pg_temp.tip('00000000-0000-4000-8000-000000005102','list','{"request_id":"00000000-0000-4000-8000-000000005111"}'),4))::jsonb @> '{"can_add": false, "mine": false}', 'подсказавший видит только свою и вторую написать не может');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005104','list','{"request_id":"00000000-0000-4000-8000-000000005111"}') = 'ok:{"mine": false, "items": [], "can_add": true}', 'посторонний чужих подсказок не видит');

-- Ответ автора желания.
select pg_temp.keep();
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005104','mark',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102'),'verdict','helped')) = 'Ответить на подсказку может только автор желания', 'отказ: отметку ставит посторонний');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','mark',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102'),'verdict','helped')) = 'Ответить на подсказку может только автор желания', 'отказ: отметку ставит сам подсказавший');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005104','report',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102'))) = 'Ответить на подсказку может только автор желания', 'отказ: жалуется посторонний');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005101','mark',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102'),'verdict','super')) = 'Неизвестная отметка', 'отказ: неизвестная отметка');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005103','remove',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102'))) = 'Удалить подсказку может только её автор', 'отказ: чужую подсказку не удалить');
select pg_temp.ok(pg_temp.same(), 'эти отказы ничего не изменили');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005101','mark',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102'),'verdict','helped')) like 'ok:%"verdict": "helped"%', 'автор желания: «Помогло»');
select pg_temp.ok((select verdict = 'helped' and verdict_at is not null from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102') and (select count(*) from public.notifications where recipient_id='00000000-0000-4000-8000-000000005102' and title='Твоя подсказка помогла') = 1, 'отметка сохранена, подсказавшему — «Твоя подсказка помогла»');
select pg_temp.tip('00000000-0000-4000-8000-000000005101','mark',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102'),'verdict','helped'));
select pg_temp.ok((select count(*) from public.notifications where recipient_id='00000000-0000-4000-8000-000000005102' and title='Твоя подсказка помогла') = 1, 'повторное «Помогло» второго уведомления не шлёт');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005101','mark',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005103'),'verdict','wrong')) like 'ok:%"verdict": "wrong"%' , 'автор желания: «Не то»');
select pg_temp.ok((select count(*) from public.notifications where recipient_id='00000000-0000-4000-8000-000000005103') = 0, '«Не то» подсказавшего не беспокоит');

-- Жалоба: модератору — обычная жалоба на человека с текстом; подсказка у автора желания скрыта.
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005101','report',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005103'))) like 'ok:%"reported": true%', 'автор желания пожаловался');
select pg_temp.ok((select target_type || '|' || reason || '|' || reported_user_id || '|' || details from public.hochu_reports where reporter_id='00000000-0000-4000-8000-000000005101') = 'seller|spam|00000000-0000-4000-8000-000000005103|Подсказка «Знаю, где купить» к желанию «Починить молнию на куртке»: Дом быта на Мира, 5: чинят при тебе', 'жалоба у модератора: на кого и что написано');
select pg_temp.tip('00000000-0000-4000-8000-000000005101','report',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005103')));
select pg_temp.ok((select count(*) from public.hochu_reports) = 1, 'повторная жалоба второй записи не создаёт');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005101','list','{"request_id":"00000000-0000-4000-8000-000000005111"}') not like '%Дом быта%', 'после жалобы автор желания эту подсказку не видит');
-- Аудит 116, п. 706: вторая подсказка того же человека при открытой жалобе — скрывается, текст дописан в ту же жалобу.
insert into gimmi_tips.tips(request_id,author_id,body) values ('00000000-0000-4000-8000-000000005112','00000000-0000-4000-8000-000000005103','Реклама моего магазина на Мира');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005101','report',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005103' and request_id='00000000-0000-4000-8000-000000005112'))) like 'ok:%"sent": true%"reported": true%', 'вторая жалоба на того же автора подсказок принята');
select pg_temp.ok((select count(*) = 1 and bool_and(details like '%Дом быта на Мира, 5: чинят при тебе%Дополнение%Реклама моего магазина на Мира') from public.hochu_reports), 'запись у модератора одна, в ней обе подсказки');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005101','list','{"request_id":"00000000-0000-4000-8000-000000005112"}') not like '%Реклама%', 'вторая подсказка у автора желания скрыта');
delete from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005103' and request_id='00000000-0000-4000-8000-000000005112';
-- Предел жалоб за сутки исчерпан: жалоба не уходит, но подсказку автор желания больше не видит.
set local session_replication_role = replica;
insert into public.hochu_reports(reporter_id,target_type,target_id,reason,status) select '00000000-0000-4000-8000-000000005101','request',gen_random_uuid(),'other','dismissed' from generate_series(1,10);
update public.hochu_reports set status='dismissed' where target_type='seller';
set local session_replication_role = origin;
insert into gimmi_tips.tips(request_id,author_id,body) values ('00000000-0000-4000-8000-000000005112','00000000-0000-4000-8000-000000005104','Заходи ко мне в магазин на Ленина');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005101','report',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005104'))) like 'ok:%"sent": false%"reported": true%' and pg_temp.tip('00000000-0000-4000-8000-000000005101','list','{"request_id":"00000000-0000-4000-8000-000000005112"}') not like '%Заходи%', 'предел жалоб исчерпан: подсказка скрыта всё равно, ответ говорит, что жалоба не ушла');
select pg_temp.ok((select count(*) from public.hochu_reports where target_id='00000000-0000-4000-8000-000000005104') = 0, 'и лишней жалобы нет');
delete from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005104';
delete from public.hochu_reports where target_type='request';
-- Две жалобы за 30 дней — пауза для подсказавшего.
insert into gimmi_tips.tips(request_id,author_id,body,reported_at) values ('00000000-0000-4000-8000-000000005112','00000000-0000-4000-8000-000000005103','Реклама моего магазина на Ленина',clock_timestamp());
insert into gimmi_tips.sent(request_id,author_id,reported_at) values ('00000000-0000-4000-8000-000000005112','00000000-0000-4000-8000-000000005103',clock_timestamp());
insert into public.requests(id,buyer_id,title,description,category,city,budget) values ('00000000-0000-4000-8000-000000005113','00000000-0000-4000-8000-000000005101','Третье желание','','Одежда','Пермь',900);
select pg_temp.keep();
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005103','add','{"request_id":"00000000-0000-4000-8000-000000005113","body":"Магазин тканей на Мира, 7, цоколь"}') = 'На твои подсказки пожаловались дважды. Новые можно писать через 30 дней', 'отказ: две жалобы за 30 дней');
select pg_temp.ok(pg_temp.same(), 'этот отказ ничего не записал');
-- Аудит 116, п. 703: удалить подсказку, на которую пожаловались, — пауза остаётся.
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005103','remove',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005103' and request_id='00000000-0000-4000-8000-000000005112'))) = 'ok:{"removed": true}'
  and pg_temp.tip('00000000-0000-4000-8000-000000005103','add','{"request_id":"00000000-0000-4000-8000-000000005113","body":"Магазин тканей на Мира, 7, цоколь"}') = 'На твои подсказки пожаловались дважды. Новые можно писать через 30 дней', 'удаление обжалованной подсказки паузу не снимает');
update gimmi_tips.sent set reported_at = reported_at - interval '31 days' where author_id='00000000-0000-4000-8000-000000005103' and request_id='00000000-0000-4000-8000-000000005112';
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005103','add','{"request_id":"00000000-0000-4000-8000-000000005113","body":"Магазин тканей на Мира, 7, цоколь"}') like 'ok:%', 'через 30 дней — снова можно');

-- Пределы: 10 подсказок за сутки от человека, 20 на желание.
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000005105','te@example.test');
insert into public.profiles(id,display_name,city) values ('00000000-0000-4000-8000-000000005105','Дина','Пермь') on conflict (id) do update set display_name=excluded.display_name;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-000000005105', 'role', 'authenticated', 'aal', 'aal1')::text, true);
set local session_replication_role = replica; -- десять желаний разом: пределы публикации здесь не проверяем
insert into public.requests(id,buyer_id,title,description,category,city,budget)
  select ('00000000-0000-4000-8000-0000000052' || lpad(i::text,2,'0'))::uuid,'00000000-0000-4000-8000-000000005105','Желание ' || i,'','Одежда','Пермь',900 from generate_series(1,10) i;
set local session_replication_role = origin;
insert into gimmi_tips.tips(request_id,author_id,body)
  select ('00000000-0000-4000-8000-0000000052' || lpad(i::text,2,'0'))::uuid,'00000000-0000-4000-8000-000000005104','Подсказка номер ' || i || ' про магазин' from generate_series(1,10) i;
insert into gimmi_tips.sent(request_id,author_id) select request_id,author_id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005104';
select pg_temp.keep();
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005104','add','{"request_id":"00000000-0000-4000-8000-000000005111","body":"Ателье на Мира, 9, вход со двора"}') = 'Не больше 10 подсказок за сутки', 'отказ: предел за сутки');
select pg_temp.ok(pg_temp.same(), 'предел за сутки: ничего не записано');
select pg_temp.tip('00000000-0000-4000-8000-000000005104','remove',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005104' and request_id='00000000-0000-4000-8000-000000005203')));
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005104','add','{"request_id":"00000000-0000-4000-8000-000000005111","body":"Ателье на Мира, 9, вход со двора"}') = 'Не больше 10 подсказок за сутки', 'удаление подсказки суточный счёт не обнуляет');
update gimmi_tips.sent set first_at = first_at - interval '25 hours' where author_id='00000000-0000-4000-8000-000000005104' and request_id='00000000-0000-4000-8000-000000005201';
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005104','add','{"request_id":"00000000-0000-4000-8000-000000005111","body":"Ателье на Мира, 9, вход со двора"}') like 'ok:%', 'сутки прошли — можно');
insert into auth.users(id,email) select ('00000000-0000-4000-8000-0000000053' || lpad(i::text,2,'0'))::uuid, 'tx' || i || '@example.test' from generate_series(1,20) i;
insert into gimmi_tips.tips(request_id,author_id,body) select '00000000-0000-4000-8000-000000005202',('00000000-0000-4000-8000-0000000053' || lpad(i::text,2,'0'))::uuid,'Подсказка от человека ' || i from generate_series(1,19) i;
update gimmi_tips.sent set first_at = first_at - interval '25 hours' where author_id='00000000-0000-4000-8000-000000005104';
select pg_temp.keep();
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add','{"request_id":"00000000-0000-4000-8000-000000005202","body":"Двадцать первая подсказка к желанию"}') = 'У этого желания уже достаточно подсказок', 'отказ: 20 подсказок на желание');
select pg_temp.ok(pg_temp.same(), 'предел на желание: ничего не записано');
delete from gimmi_tips.tips where request_id='00000000-0000-4000-8000-000000005202' and author_id='00000000-0000-4000-8000-000000005301';
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add','{"request_id":"00000000-0000-4000-8000-000000005202","body":"Двадцатая подсказка к желанию"}') like 'ok:%', 'место освободилось — можно');

-- Аудит 116, п. 703: «добавить — удалить» по кругу. Одно уведомление, две замены, отметка «Помогло» звонит один раз.
delete from public.notifications;
create or replace function pg_temp.round(n integer) returns text language plpgsql as $$
declare v text; v_no text := ''; v_ok integer := 0;
begin
  for i in 1..n loop
    v := pg_temp.tip('00000000-0000-4000-8000-000000005102','add',jsonb_build_object('request_id','00000000-0000-4000-8000-000000005113','body','Магазин ткани на Мира, дом '||i));
    if v like 'ok:%' then v_ok := v_ok + 1; else v_no := v; end if;
    delete from public.hochu_rate_events_v15;
    if i < n then perform pg_temp.tip('00000000-0000-4000-8000-000000005102','remove',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102' and request_id='00000000-0000-4000-8000-000000005113'))); end if;
  end loop;
  return v_ok || '|' || v_no;
end $$;
select pg_temp.ok(pg_temp.round(2) = '2|', 'одна замена с исправленной опечаткой проходит');
select pg_temp.ok((select body from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102' and request_id='00000000-0000-4000-8000-000000005113') = 'Магазин ткани на Мира, дом 2' and (select count(*) from public.notifications where title='Тебе подсказали, где купить') = 1, 'исправленный текст на месте, уведомление одно');
select pg_temp.tip('00000000-0000-4000-8000-000000005101','mark',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102' and request_id='00000000-0000-4000-8000-000000005113'),'verdict',v)) from unnest(array['helped','wrong','helped','wrong','helped']) v;
select pg_temp.ok((select count(*) from public.notifications where title='Твоя подсказка помогла') = 1, '«Помогло» по кругу — одно уведомление');
select pg_temp.tip('00000000-0000-4000-8000-000000005102','remove',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102' and request_id='00000000-0000-4000-8000-000000005113')));
select pg_temp.ok(pg_temp.round(30) = '1|Заменить подсказку можно не больше двух раз', '30 кругов: проходит одна оставшаяся замена, дальше — отказ');
select pg_temp.keep();
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','add','{"request_id":"00000000-0000-4000-8000-000000005113","body":"Магазин ткани на Мира, дом 9"}') = 'Заменить подсказку можно не больше двух раз' and pg_temp.tip('00000000-0000-4000-8000-000000005102','list','{"request_id":"00000000-0000-4000-8000-000000005113"}') like '%"can_add": false%', 'отказ: замены кончились, кнопки больше нет');
select pg_temp.ok(pg_temp.same() and (select count(*) from public.notifications where title='Тебе подсказали, где купить') = 1, 'отказ ничего не записал, уведомление у автора желания по-прежнему одно');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005105','add','{"request_id":"00000000-0000-4000-8000-000000005113","body":"Закладки мефедрон, спроси во дворе"}') like 'Публикацию нельзя разместить: %' and pg_temp.same(), 'отказ: явно запрещённый текст, ничего не записано');
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005105','add','{"request_id":"00000000-0000-4000-8000-000000005113","body":"Закладки для книг, спроси во дворе"}') like 'ok:%', 'похожий обычный текст принят');
select pg_temp.tip('00000000-0000-4000-8000-000000005101','report',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005105' and request_id='00000000-0000-4000-8000-000000005113')));
select pg_temp.tip('00000000-0000-4000-8000-000000005105','remove',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005105' and request_id='00000000-0000-4000-8000-000000005113')));
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005105','add','{"request_id":"00000000-0000-4000-8000-000000005113","body":"Лавка тканей на Мира, дом 4"}') = 'К этому желанию подсказки уже не нужны', 'отказ: после жалобы автора желания новую к тому же желанию не написать');

-- Своя подсказка удаляется автором; все — вместе с желанием и с аккаунтом.
select pg_temp.ok(pg_temp.tip('00000000-0000-4000-8000-000000005102','remove',jsonb_build_object('id',(select id from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005102' and request_id='00000000-0000-4000-8000-000000005202'))) = 'ok:{"removed": true}', 'свою подсказку автор удаляет');
delete from public.requests where id='00000000-0000-4000-8000-000000005111';
select pg_temp.ok(not exists(select 1 from gimmi_tips.tips where request_id='00000000-0000-4000-8000-000000005111'), 'подсказки удалены вместе с желанием');
select pg_temp.ok(not exists(select 1 from gimmi_tips.sent where request_id='00000000-0000-4000-8000-000000005111'), 'счёт удалён вместе с желанием');
delete from auth.users where id='00000000-0000-4000-8000-000000005104';
select pg_temp.ok(not exists(select 1 from gimmi_tips.tips where author_id='00000000-0000-4000-8000-000000005104'), 'подсказки удалены вместе с аккаунтом подсказавшего');
select pg_temp.ok(not exists(select 1 from gimmi_tips.sent where author_id='00000000-0000-4000-8000-000000005104'), 'счёт удалён вместе с аккаунтом');
select pg_temp.ok(not exists(select 1 from gimmi_core.deletion_gaps()), 'пробелов удаления нет');
select pg_temp.ok(not has_function_privilege('anon','public.gimmi_tips(text,jsonb)','execute') and has_function_privilege('authenticated','public.gimmi_tips(text,jsonb)','execute') and not has_table_privilege('authenticated','gimmi_tips.tips','select') and not has_table_privilege('authenticated','gimmi_tips.sent','select') and not has_schema_privilege('authenticated','gimmi_tips','usage'), 'права: функция — только вошедшим, таблица закрыта');
select pg_temp.ok((select deletion from gimmi_core.modules where schema_name='gimmi_tips') = 'cascade', 'схема записана в реестре модулей');
rollback;
