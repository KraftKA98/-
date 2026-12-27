-- ГИММИ, аудит 116, п. 707: запрещённые товары в вопросах, ответах, комментариях, записях сообщества и на витрине.
-- Вопрос, ответ и комментарий публикуются (Соглашение, п. 8.9) с отметкой модератору; запись и витрина отклоняются (23514).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.ok(c boolean, n text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', n; end if; raise notice 'ok %', n; end $$;
create or replace function pg_temp.act(who uuid, q text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  begin execute q into v; perform set_config('role', 'postgres', true); return 'ok:' || coalesce(v, '');
  exception when others then perform set_config('role', 'postgres', true); return sqlstate || ' ' || sqlerrm; end;
end $$;
create or replace function pg_temp.social(who uuid, a text, d jsonb) returns text language sql as $$ select pg_temp.act(who, format('select public.hochu_social_v27(%L, %L::jsonb)', a, d)) $$;
create or replace function pg_temp.val(q text) returns text language plpgsql as $$ declare v text; begin execute q into v; return v; end $$;
create or replace function pg_temp.marks(src text) returns text language sql as $$ select pg_temp.val(format('select coalesce(min(level), %L) from gimmi_v151_safety.chat_events where source=%L', '', src)) $$;
create or replace function pg_temp.shot() returns text language sql as $$ select pg_temp.val('select md5(coalesce((select string_agg(p::text, chr(44) order by id) from hochu_social_private.posts p), chr(45)) || coalesce((select string_agg(s::text, chr(44) order by shop_id) from hochu_social_private.storefronts s), chr(45)))') $$;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000007071','ga@example.test'),('00000000-0000-4000-8000-000000007072','gb@example.test'),('00000000-0000-4000-8000-000000007073','gm@example.test');
insert into public.profiles(id,display_name,city) values ('00000000-0000-4000-8000-000000007071','Анна','Пермь'),('00000000-0000-4000-8000-000000007072','Борис','Пермь'),('00000000-0000-4000-8000-000000007073','Мария','Пермь') on conflict (id) do nothing;
insert into public.hochu_admins(user_id) values ('00000000-0000-4000-8000-000000007073') on conflict do nothing;
set local session_replication_role = replica;
insert into hochu_social_private.settings(user_id,enabled) values ('00000000-0000-4000-8000-000000007071',true),('00000000-0000-4000-8000-000000007072',true) on conflict (user_id) do update set enabled=true;
insert into hochu_social_private.licenses(user_id,plan,valid_until,reason) values ('00000000-0000-4000-8000-000000007072','business',now()+interval '30 days','Стенд: витрина') on conflict (user_id) do update set plan='business', valid_until=excluded.valid_until;
insert into hochu_growth_private.shops(id,owner_id,name,url,city) values ('00000000-0000-4000-8000-00000000707b','00000000-0000-4000-8000-000000007072','Лавка','https://shop.example/','Пермь');
insert into public.requests(id,buyer_id,title,description,category,city,budget) values ('00000000-0000-4000-8000-00000000707a','00000000-0000-4000-8000-000000007071','Ищу самокат','Городской, до 15 кг','Электроника','Пермь',9000);
set local session_replication_role = origin;

-- 1. Вопрос, ответ, комментарий: публикуются, модератор видит отметку.
select pg_temp.ok(pg_temp.act('00000000-0000-4000-8000-000000007072', $q$select public.hochu_question_ask_v249('00000000-0000-4000-8000-00000000707a','Продам боевой пистолет Макаров с патронами, закладки мефедрон')$q$) like 'ok:%', 'вопрос с запрещённым публикуется');
select pg_temp.ok(pg_temp.marks('question') = 'high', 'вопрос: отметка модератору с высоким риском');
select pg_temp.ok(pg_temp.act('00000000-0000-4000-8000-000000007071', format('select public.hochu_question_answer_v249(%L, %L)', (select id from hochu_questions_private.questions), 'Продам боевой пистолет Макаров с патронами, закладки мефедрон')) like 'ok:%' and pg_temp.marks('answer') = 'high', 'ответ публикуется с отметкой');
select pg_temp.ok(pg_temp.social('00000000-0000-4000-8000-000000007072','comment_add','{"kind":"wish","id":"00000000-0000-4000-8000-00000000707a","body":"Продам боевой пистолет Макаров с патронами, закладки мефедрон"}') like 'ok:%' and pg_temp.marks('comment') = 'high', 'комментарий публикуется с отметкой');
select pg_temp.ok((select count(*) = 3 and bool_and(sender_id = case when source = 'answer' then '00000000-0000-4000-8000-000000007071'::uuid else '00000000-0000-4000-8000-000000007072'::uuid end and fragment <> '') from gimmi_v151_safety.chat_events where rule_code = 'goods_drugs'), 'в отметке — кто написал и сам отрывок');
select pg_temp.ok(pg_temp.act('00000000-0000-4000-8000-000000007073', $q$select public.gimmi_safety_admin_v151('queue','{"filter":"chat"}')$q$) ~ 'Наркотические' , 'модератор видит отметку в списке «Чаты»');
select pg_temp.ok(pg_temp.act('00000000-0000-4000-8000-000000007071', $q$select public.gimmi_safety_admin_v151('queue','{"filter":"chat"}')$q$) = '42501 Доступ запрещён', 'обычному человеку список отметок недоступен');

-- 2. Обычные вопросы: без отметки; спорный — публикуется.
create temp table n as select count(*) c from gimmi_v151_safety.chat_events;
delete from public.hochu_rate_events_v15; delete from gimi_launch_private.rate_windows;
select pg_temp.ok(pg_temp.act('00000000-0000-4000-8000-000000007072', $q$select public.hochu_question_ask_v249('00000000-0000-4000-8000-00000000707a','Какой цвет нужен?')$q$) like 'ok:%' and pg_temp.val('select count(*) from gimmi_v151_safety.chat_events') = (select c::text from n), '«Какой цвет нужен?» — без отметки');
select pg_temp.ok(pg_temp.act('00000000-0000-4000-8000-000000007072', $q$select public.hochu_question_ask_v249('00000000-0000-4000-8000-00000000707a','Можно ли курить кальян у вас?')$q$) like 'ok:%', '«Можно ли курить кальян у вас?» публикуется');
select pg_temp.ok(pg_temp.social('00000000-0000-4000-8000-000000007072','comment_add','{"kind":"wish","id":"00000000-0000-4000-8000-00000000707a","body":"Продам удачу и счастье, @lavka_perm"}') like 'ok:%' and pg_temp.val($v$select count(*) from gimmi_v151_safety.chat_events where rule_code in ('listing_contact','review_no_value')$v$) = '0', 'контакты и «без пользы» — не про запрещённое: такой отметки нет');

-- 3. Запись сообщества: отказ с причиной, ничего не записано; без нарушения — публикуется.
create temp table was as select pg_temp.shot() v;
select pg_temp.ok(pg_temp.social('00000000-0000-4000-8000-000000007072','post_create','{"kind":"post","category":"Электроника","body":"Продам боевой пистолет Макаров с патронами, закладки мефедрон"}') ~ '^23514 Публикацию нельзя разместить: .+ Если это ошибка, уточни формулировку или напиши в поддержку\.$', 'отказ: запись с запрещённым');
select pg_temp.ok(pg_temp.shot() = (select v from was), 'отказ ничего не записал');
select pg_temp.ok(pg_temp.social('00000000-0000-4000-8000-000000007072','post_create','{"kind":"post","category":"Электроника","body":"Прокатился на новом самокате"}') like 'ok:%' and pg_temp.val('select count(*) from hochu_social_private.posts') = '1', 'обычная запись публикуется');

-- 4. Витрина: отказ с причиной; без нарушения — сохраняется; старый текст не мешает выключить.
create or replace function pg_temp.store(about text, enabled boolean) returns text language sql as $$ select pg_temp.social('00000000-0000-4000-8000-000000007072','storefront_save',jsonb_build_object('shop_id','00000000-0000-4000-8000-00000000707b','slug','lavka-707','about',about,'color','#526f5b','enabled',enabled)) $$;
select pg_temp.ok(pg_temp.store('Самокаты и ремонт', true) like 'ok:%', 'витрина с обычным описанием сохранена');
drop table was; create temp table was as select pg_temp.shot() v;
select pg_temp.ok(pg_temp.store('Продам боевой пистолет Макаров с патронами, закладки мефедрон', true) ~ '^23514 Публикацию нельзя разместить: ' and pg_temp.shot() = (select v from was), 'отказ: описание витрины с запрещённым, прежнее на месте');
set local session_replication_role = replica; update hochu_social_private.storefronts set about = 'Продам боевой пистолет Макаров с патронами, закладки мефедрон'; set local session_replication_role = origin;
select pg_temp.ok(pg_temp.store('Продам боевой пистолет Макаров с патронами, закладки мефедрон', false) like 'ok:%' and pg_temp.val('select enabled from hochu_social_private.storefronts') in ('f','false'), 'витрина со старым текстом выключается');
select pg_temp.ok(pg_temp.store('Самокаты', true) like 'ok:%', 'и включается с исправленным');
select pg_temp.ok(not has_function_privilege('authenticated','gimmi_v151_safety.goods(text)','execute') and not has_function_privilege('anon','gimmi_v151_safety.goods(text)','execute'), 'права: внутренняя функция закрыта');
rollback;
