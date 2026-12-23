-- ГИММИ 164.3.74 (аудит, п. 089): звонок приходит событием — уведомлением собеседнику. Стенд: сквозные миграции, без данных.
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.ok(c boolean, n text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', n; end if; raise notice 'ok %', n; end $$;
create or replace function pg_temp.act(who uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated', 'aal', 'aal1')::text, true) $$;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000008901','ca@example.test'),('00000000-0000-4000-8000-000000008902','cb@example.test'),('00000000-0000-4000-8000-000000008903','cc@example.test') on conflict do nothing;
insert into public.profiles(id,display_name,city) values ('00000000-0000-4000-8000-000000008901','Анна','Пермь'),('00000000-0000-4000-8000-000000008902','Борис','Пермь'),('00000000-0000-4000-8000-000000008903','Вера','Пермь') on conflict (id) do update set display_name=excluded.display_name;
select pg_temp.act('00000000-0000-4000-8000-000000008901');
insert into public.requests(id,buyer_id,title,description,category,city,budget) values ('00000000-0000-4000-8000-000000008911','00000000-0000-4000-8000-000000008901','Стол','','Мебель','Пермь',5000);
select pg_temp.act('00000000-0000-4000-8000-000000008902');
insert into public.offers(id,request_id,seller_id,price,description) values ('00000000-0000-4000-8000-000000008921','00000000-0000-4000-8000-000000008911','00000000-0000-4000-8000-000000008902',4500,'Есть белый');

create or replace function pg_temp.call(act text, id uuid, tok uuid, extra jsonb default '{}') returns jsonb language sql as $$ select public.hochu_calls_v38(act, jsonb_build_object('id', id, 'token', tok) || extra) $$;
create or replace function pg_temp.ring(id uuid) returns jsonb language sql as $$ select pg_temp.call('start', id, '00000000-0000-4000-8000-0000000089a1', '{"kind":"offer","context_id":"00000000-0000-4000-8000-000000008921","sdp":"v=0 m=audio 9"}') $$;

-- Вызов: уведомление только собеседнику, с тем же id и ссылкой на переписку.
select pg_temp.act('00000000-0000-4000-8000-000000008901');
set local role authenticated;
select pg_temp.ok(pg_temp.ring('00000000-0000-4000-8000-000000008931')->>'state' = 'ringing', 'вызов создан');
select pg_temp.ok((select count(*) from public.notifications where id='00000000-0000-4000-8000-000000008931') = 0, 'звонящий уведомления собеседника не видит');
select pg_temp.act('00000000-0000-4000-8000-000000008902');
select pg_temp.ok((select title||'|'||body||'|'||offer_id from public.notifications where id='00000000-0000-4000-8000-000000008931') = 'Входящий звонок|Анна звонит тебе. Открой ГИММИ, чтобы ответить.|00000000-0000-4000-8000-000000008921', 'собеседнику — «Входящий звонок» с именем и перепиской');
select pg_temp.act('00000000-0000-4000-8000-000000008903');
select pg_temp.ok((select count(*) from public.notifications where id='00000000-0000-4000-8000-000000008931') = 0, 'посторонний не видит');
-- Принят: уведомления нет.
select pg_temp.act('00000000-0000-4000-8000-000000008902');
select pg_temp.ok(pg_temp.call('accept','00000000-0000-4000-8000-000000008931','00000000-0000-4000-8000-0000000089a2')->>'state' = 'accepted', 'вызов принят');
select pg_temp.ok((select count(*) from public.notifications where id='00000000-0000-4000-8000-000000008931') = 0, 'после ответа уведомление убрано');
select pg_temp.call('end','00000000-0000-4000-8000-000000008931','00000000-0000-4000-8000-0000000089a2');
select pg_temp.ok((select count(*) from public.notifications where id='00000000-0000-4000-8000-000000008931') = 0, 'завершённый разговор пропущенным не становится');
-- Отклонён.
select pg_temp.act('00000000-0000-4000-8000-000000008901'); select pg_temp.ring('00000000-0000-4000-8000-000000008932');
select pg_temp.act('00000000-0000-4000-8000-000000008902'); select pg_temp.call('decline','00000000-0000-4000-8000-000000008932','00000000-0000-4000-8000-0000000089a2');
select pg_temp.ok((select count(*) from public.notifications where id='00000000-0000-4000-8000-000000008932') = 0, 'после отказа уведомление убрано');
-- Звонящий передумал: «Пропущенный звонок»; отметка просмотра закрывает и уведомление.
select pg_temp.act('00000000-0000-4000-8000-000000008901'); select pg_temp.ring('00000000-0000-4000-8000-000000008933'); select pg_temp.call('end','00000000-0000-4000-8000-000000008933','00000000-0000-4000-8000-0000000089a1');
select pg_temp.act('00000000-0000-4000-8000-000000008902');
select pg_temp.ok((select title = 'Пропущенный звонок' and body like 'Тебе звонил пользователь Анна.%' and read_at is null from public.notifications where id='00000000-0000-4000-8000-000000008933'), 'отменённый вызов — «Пропущенный звонок»');
select public.hochu_attention_calls_v53('seen','{"id":"00000000-0000-4000-8000-000000008933"}');
select pg_temp.ok((select read_at is not null from public.notifications where id='00000000-0000-4000-8000-000000008933'), 'просмотренный вызов — прочитанное уведомление');
-- Никто не ответил 45 секунд: завершает уборка (её запускает и любое обращение к звонкам).
reset role; delete from gimi_launch_private.rate_windows where actor='00000000-0000-4000-8000-000000008901'; set local role authenticated; -- лимит «3 звонка в минуту» здесь не проверяем
select pg_temp.act('00000000-0000-4000-8000-000000008901'); select pg_temp.ring('00000000-0000-4000-8000-000000008934');
reset role;
update hochu_calls_private.calls set created_at = clock_timestamp() - interval '1 minute' where id='00000000-0000-4000-8000-000000008934';
select hochu_calls_private.clean();
select pg_temp.ok((select state from hochu_calls_private.calls where id='00000000-0000-4000-8000-000000008934') = 'missed' and (select title from public.notifications where id='00000000-0000-4000-8000-000000008934') = 'Пропущенный звонок', 'без ответа — «Пропущенный звонок»');
select pg_temp.ok((select count(*) from hochu_calls_private.slots) = 0, 'линия свободна');
-- Отключённые входящие: ни вызова, ни уведомления.
insert into hochu_calls_private.preferences(user_id,incoming) values ('00000000-0000-4000-8000-000000008902',false) on conflict (user_id) do update set incoming=false;
delete from gimi_launch_private.rate_windows where actor='00000000-0000-4000-8000-000000008901';
do $$ begin perform pg_temp.act('00000000-0000-4000-8000-000000008901'); perform pg_temp.ring('00000000-0000-4000-8000-000000008935'); raise exception 'FAIL: вызов прошёл при отключённых входящих';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok отключённые входящие: %', sqlerrm; end $$;
select pg_temp.ok(not exists(select 1 from public.notifications where id='00000000-0000-4000-8000-000000008935'), 'уведомления о несостоявшемся вызове нет');
-- Тихие часы: вызов не ждёт утра. Обычное уведомление — ждёт.
insert into gimi_private.push_subscriptions_v67(user_id,endpoint,p256dh,auth) values ('00000000-0000-4000-8000-000000008902','https://push.example.test/089',repeat('k',40),repeat('a',16));
insert into gimmi_push.prefs(user_id,quiet,tz) values ('00000000-0000-4000-8000-000000008902',true,(select name from pg_timezone_names where extract(hour from now() at time zone name) = 23 and name not like 'posix%' limit 1)) on conflict (user_id) do update set quiet=true,tz=excluded.tz;
insert into public.notifications(recipient_id,title,body) values ('00000000-0000-4000-8000-000000008902','Входящий звонок','x'),('00000000-0000-4000-8000-000000008902','Проверка','x');
select pg_temp.ok((select string_agg(title,',') from gimmi_push.held where user_id='00000000-0000-4000-8000-000000008902') = 'Проверка', 'в тихие часы вызов на устройство не откладывается');
-- Права.
select pg_temp.ok(not has_function_privilege('authenticated','hochu_calls_private.gimmi_call_notice(hochu_calls_private.calls)','execute') and not has_function_privilege('anon','hochu_calls_private.gimmi_call_notice(hochu_calls_private.calls)','execute'), 'служебная функция закрыта');
rollback;
