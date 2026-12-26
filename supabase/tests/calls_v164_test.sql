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
-- Новый аудит, п. 571: после «Отклонить» — пауза для пары: 10 минут. Отказ точным текстом, в базе ничего не изменилось.
reset role;
create or replace function pg_temp.try(who uuid, act text, data jsonb) returns text language plpgsql as $$
declare r jsonb;
begin
  delete from gimi_launch_private.rate_windows where actor = who; -- общий предел «3 звонка в минуту» здесь не проверяем
  perform pg_temp.act(who); perform set_config('role', 'authenticated', true);
  begin r := public.hochu_calls_v38(act, data); perform set_config('role', 'postgres', true); return 'ok:' || coalesce(r->>'state', r::text);
  exception when others then perform set_config('role', 'postgres', true); return sqlerrm; end;
end $$;
create or replace function pg_temp.snap() returns text language sql as $$
  select (select count(*) from hochu_calls_private.calls) || '|' || (select count(*) from hochu_calls_private.slots) || '|' || (select count(*) from public.notifications) || '|' || (select count(*) from hochu_calls_private.gimmi_no_calls) $$;
create temp table snap571 as select pg_temp.snap() as was;
select pg_temp.ok(pg_temp.try('00000000-0000-4000-8000-000000008901','start','{"id":"00000000-0000-4000-8000-000000008941","token":"00000000-0000-4000-8000-0000000089a1","kind":"offer","context_id":"00000000-0000-4000-8000-000000008921","sdp":"v=0 m=audio 9"}')
  = 'Собеседник отклонил звонок. Повторить можно через 10 минут после отказа', 'п. 571: сразу после отказа повторный звонок не проходит');
select pg_temp.ok(pg_temp.try('00000000-0000-4000-8000-000000008901','ice','{"kind":"offer","context_id":"00000000-0000-4000-8000-000000008921"}')
  = 'Собеседник отклонил звонок. Повторить можно через 10 минут после отказа', 'п. 571: отказ приходит ещё до вопроса о микрофоне');
select pg_temp.ok(pg_temp.snap() = (select was from snap571), 'п. 571: после отказа в базе ничего не изменилось');
select pg_temp.act('00000000-0000-4000-8000-000000008901');
select pg_temp.ok((select public.gimi_contact_v122('offer','00000000-0000-4000-8000-000000008921')->'call') @> '{"available":false,"reason":"declined"}'
  and (select (public.gimi_contact_v122('offer','00000000-0000-4000-8000-000000008921')->'call'->>'retry_at')::timestamptz) between clock_timestamp() + interval '9 minutes' and clock_timestamp() + interval '10 minutes',
  'п. 571: меню «Связаться» называет причину и время, когда можно снова');
update hochu_calls_private.calls set ended_at = ended_at - interval '11 minutes' where id = '00000000-0000-4000-8000-000000008932';
set local role authenticated;
-- Прошло 10 минут — звонок проходит. Звонящий передумал: «Пропущенный звонок»; отметка просмотра закрывает и уведомление.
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
-- ───── Новый аудит, п. 571: незнакомому — после ответа; «только от тех, кому отвечал»; «Больше не звонить» ─────
delete from hochu_calls_private.preferences where user_id in ('00000000-0000-4000-8000-000000008901','00000000-0000-4000-8000-000000008902');
delete from hochu_calls_private.calls;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000008904','cd@example.test');
insert into public.profiles(id,display_name,city) values ('00000000-0000-4000-8000-000000008904','Глеб','Пермь') on conflict (id) do update set display_name=excluded.display_name;
insert into public.hochu_direct_chats_v237(id,user_low,user_high,opened_by) values ('00000000-0000-4000-8000-000000008951','00000000-0000-4000-8000-000000008901','00000000-0000-4000-8000-000000008903','00000000-0000-4000-8000-000000008903');
insert into public.hochu_direct_messages_v237(chat_id,sender_id,body) values ('00000000-0000-4000-8000-000000008951','00000000-0000-4000-8000-000000008903','Здравствуйте, это Вера');
create or replace function pg_temp.dial(who uuid, id text, kind text, ctx text) returns text language sql as $$
  select pg_temp.try(who, 'start', jsonb_build_object('id', '00000000-0000-4000-8000-0000000089' || id, 'token', '00000000-0000-4000-8000-0000000089a1', 'kind', kind, 'context_id', ctx, 'sdp', 'v=0 m=audio 9')) $$;
create or replace function pg_temp.hang() returns void language sql as $$
  update hochu_calls_private.calls set state = 'ended', ended_at = clock_timestamp() where state in ('ringing','accepted'); delete from hochu_calls_private.slots $$;
-- 1) Вера открыла чат и написала сама, Анна не отвечала: звонка нет.
update snap571 set was = pg_temp.snap();
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008903','61','direct','00000000-0000-4000-8000-000000008951') = 'Позвонить можно, когда собеседник ответит', 'п. 571: незнакомец без ответа позвонить не может');
select pg_temp.ok(pg_temp.try('00000000-0000-4000-8000-000000008903','ice','{"kind":"direct","context_id":"00000000-0000-4000-8000-000000008951"}') = 'Позвонить можно, когда собеседник ответит', 'п. 571: и микрофон у него не спрашивают');
select pg_temp.ok(pg_temp.snap() = (select was from snap571), 'п. 571: отказ незнакомцу ничего не записал');
select pg_temp.act('00000000-0000-4000-8000-000000008903');
select pg_temp.ok((select public.gimi_contact_v122('chat','00000000-0000-4000-8000-000000008951')->'call') @> '{"available":false,"reason":"need_reply"}', 'п. 571: в меню звонок неактивен с причиной «когда собеседник ответит»');
insert into public.hochu_direct_messages_v237(chat_id,sender_id,body) values ('00000000-0000-4000-8000-000000008951','00000000-0000-4000-8000-000000008901','Здравствуйте, слушаю');
select pg_temp.ok((select public.gimi_contact_v122('chat','00000000-0000-4000-8000-000000008951')->'call') = '{"available":true}', 'п. 571: после ответа звонок в меню доступен');
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008903','61','direct','00000000-0000-4000-8000-000000008951') = 'ok:ringing', 'п. 571: после ответа собеседника звонок проходит');
-- 2) Два отказа подряд — сутки тишины; раньше не пройти, позже — можно.
select pg_temp.ok(pg_temp.try('00000000-0000-4000-8000-000000008901','decline','{"id":"00000000-0000-4000-8000-000000008961","token":"00000000-0000-4000-8000-0000000089a2"}') = 'ok:declined', 'первый отказ');
update hochu_calls_private.calls set ended_at = ended_at - interval '11 minutes' where id = '00000000-0000-4000-8000-000000008961';
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008903','62','direct','00000000-0000-4000-8000-000000008951') = 'ok:ringing', 'через 10 минут после первого отказа — можно');
select pg_temp.ok(pg_temp.try('00000000-0000-4000-8000-000000008901','decline','{"id":"00000000-0000-4000-8000-000000008962","token":"00000000-0000-4000-8000-0000000089a2"}') = 'ok:declined', 'второй отказ');
update hochu_calls_private.calls set ended_at = ended_at - interval '23 hours', created_at = created_at - interval '23 hours' where id = '00000000-0000-4000-8000-000000008962';
update hochu_calls_private.calls set ended_at = ended_at - interval '23 hours', created_at = created_at - interval '23 hours' where id = '00000000-0000-4000-8000-000000008961';
update snap571 set was = pg_temp.snap();
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008903','63','direct','00000000-0000-4000-8000-000000008951') = 'Собеседник дважды отклонил звонок. Повторить можно через сутки после отказа', 'п. 571: после второго отказа — сутки, через 23 часа ещё нельзя');
select pg_temp.ok(pg_temp.snap() = (select was from snap571), 'п. 571: отказ на паузе ничего не записал');
update hochu_calls_private.calls set ended_at = ended_at - interval '2 hours' where id = '00000000-0000-4000-8000-000000008962';
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008903','63','direct','00000000-0000-4000-8000-000000008951') = 'ok:ringing', 'п. 571: через сутки звонок снова проходит');
select pg_temp.hang();
-- Отказы забываются, когда собеседник перезвонил сам.
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008903','64','direct','00000000-0000-4000-8000-000000008951') = 'ok:ringing', 'ещё вызов');
select pg_temp.ok(pg_temp.try('00000000-0000-4000-8000-000000008901','decline','{"id":"00000000-0000-4000-8000-000000008964","token":"00000000-0000-4000-8000-0000000089a2"}') = 'ok:declined', 'и отказ');
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008901','65','direct','00000000-0000-4000-8000-000000008951') = 'ok:ringing', 'Анна перезванивает сама');
select pg_temp.hang();
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008903','66','direct','00000000-0000-4000-8000-000000008951') = 'ok:ringing', 'п. 571: после её звонка пауза снята');
select pg_temp.hang();
-- 3) «Только от тех, кому я отвечал»: у нового человека включено. Глеб прислал предложение, Анна ему не отвечала:
-- пока предложение действует, он дозванивается; срок предложения вышел — общего дела нет, звонок не проходит.
select pg_temp.act('00000000-0000-4000-8000-000000008904');
insert into public.offers(id,request_id,seller_id,price,description) values ('00000000-0000-4000-8000-000000008922','00000000-0000-4000-8000-000000008911','00000000-0000-4000-8000-000000008904',4700,'Есть серый');
select pg_temp.ok(pg_temp.try('00000000-0000-4000-8000-000000008901','preferences','{}')::text like '%"known": true%', 'п. 571: у нового человека — «только от тех, кому я отвечал»');
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008904','70','offer','00000000-0000-4000-8000-000000008922') = 'ok:ringing', 'п. 571: по действующему предложению продавец дозванивается и новому человеку');
select pg_temp.hang(); delete from hochu_calls_private.calls where id = '00000000-0000-4000-8000-000000008970';
select pg_temp.act('00000000-0000-4000-8000-000000008904');
select pg_temp.ok((select public.gimi_contact_v122('offer','00000000-0000-4000-8000-000000008922')->'call') = '{"available":true}', 'п. 571: и в меню «Связаться» звонок ему доступен');
set local session_replication_role = replica;
update public.offers set valid_until = clock_timestamp() - interval '1 day' where id = '00000000-0000-4000-8000-000000008922';
set local session_replication_role = origin;
select pg_temp.ok((select public.gimi_contact_v122('offer','00000000-0000-4000-8000-000000008922')->'call') @> '{"available":false,"reason":"known_only"}', 'п. 571: срок предложения вышел — причина в меню названа');
update snap571 set was = pg_temp.snap();
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008904','71','offer','00000000-0000-4000-8000-000000008922') = 'Собеседник принимает звонки только от тех, кому отвечал. Напиши ему сообщение', 'п. 571: продавец с истёкшим предложением, которому не отвечали, не дозвонится');
select pg_temp.ok(pg_temp.snap() = (select was from snap571), 'п. 571: этот отказ ничего не записал');
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008901','72','offer','00000000-0000-4000-8000-000000008922') = 'ok:ringing', 'п. 571: покупатель продавцу, приславшему предложение, звонит свободно');
select pg_temp.hang(); delete from hochu_calls_private.calls where id = '00000000-0000-4000-8000-000000008972';
-- Прежняя страница шлёт одно incoming: вторая настройка не меняется.
select pg_temp.ok(pg_temp.try('00000000-0000-4000-8000-000000008901','preferences','{"incoming":true}')::text like '%"known": true%', 'п. 571: прежний переключатель вторую настройку не трогает');
select pg_temp.ok(pg_temp.try('00000000-0000-4000-8000-000000008901','preferences','{"known":false}')::text like '%"known": false%', 'п. 571: «от всех» сохраняется');
select pg_temp.ok((select incoming and not known_only from hochu_calls_private.preferences where user_id='00000000-0000-4000-8000-000000008901'), 'п. 571: в базе — звонки включены, от всех');
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008904','71','offer','00000000-0000-4000-8000-000000008922') = 'ok:ringing', 'п. 571: «от всех» — дозванивается и по истёкшему предложению');
-- 4) Незнакомый на входящем: метка для кнопки «Больше не звонить».
select pg_temp.ok(pg_temp.try('00000000-0000-4000-8000-000000008901','inbox','{"token":"00000000-0000-4000-8000-0000000089a2"}')::text like '%"stranger": true%', 'п. 571: входящий от незнакомого помечен');
update snap571 set was = pg_temp.snap();
select pg_temp.ok(pg_temp.try('00000000-0000-4000-8000-000000008904','mute','{"id":"00000000-0000-4000-8000-000000008971","token":"00000000-0000-4000-8000-0000000089a1"}') = 'Запретить звонки может только тот, кому звонили', 'п. 571: звонящий запрет поставить не может');
select pg_temp.ok(pg_temp.snap() = (select was from snap571) and (select state from hochu_calls_private.calls where id='00000000-0000-4000-8000-000000008971') = 'ringing', 'п. 571: и вызов от этого не изменился');
select pg_temp.ok(pg_temp.try('00000000-0000-4000-8000-000000008901','mute','{"id":"00000000-0000-4000-8000-000000008971","token":"00000000-0000-4000-8000-0000000089a2"}') = 'ok:declined', 'п. 571: «Больше не звонить» отклоняет вызов');
select pg_temp.ok((select count(*) from hochu_calls_private.gimmi_no_calls where user_id='00000000-0000-4000-8000-000000008901' and peer_id='00000000-0000-4000-8000-000000008904') = 1 and (select count(*) from hochu_calls_private.slots) = 0, 'п. 571: запрет записан, линия свободна');
update hochu_calls_private.calls set ended_at = ended_at - interval '2 days', created_at = created_at - interval '2 days' where id = '00000000-0000-4000-8000-000000008971';
update snap571 set was = pg_temp.snap();
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008904','73','offer','00000000-0000-4000-8000-000000008922') = 'Собеседник попросил больше ему не звонить. Напиши сообщение', 'п. 571: после запрета этот человек не дозвонится и через два дня');
select pg_temp.ok(pg_temp.snap() = (select was from snap571), 'п. 571: отказ по запрету ничего не записал');
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008901','74','offer','00000000-0000-4000-8000-000000008922') = 'ok:ringing', 'п. 571: сама ему позвонить может');
select pg_temp.ok((select count(*) from hochu_calls_private.gimmi_no_calls) = 0, 'п. 571: сама позвонила — запрет снят');
select pg_temp.hang();
select pg_temp.ok(pg_temp.dial('00000000-0000-4000-8000-000000008904','73','offer','00000000-0000-4000-8000-000000008922') = 'ok:ringing', 'п. 571: и ему теперь можно звонить ей');
select pg_temp.ok(pg_temp.try('00000000-0000-4000-8000-000000008901','inbox','{"token":"00000000-0000-4000-8000-0000000089a2"}')::text like '%"stranger": false%', 'п. 571: тот, кому она звонила, уже не незнакомый');
select pg_temp.hang();
-- Запрет удаляется вместе с любым из двух аккаунтов; чужой запрет в «Скачать мои данные» не попадает.
insert into hochu_calls_private.gimmi_no_calls(user_id,peer_id) values ('00000000-0000-4000-8000-000000008901','00000000-0000-4000-8000-000000008904');
select pg_temp.ok((select count(*) from gimi_v144_private.other_columns() where t = 'gimmi_no_calls') = 1 and (select col from gimi_v144_private.other_columns() where t = 'gimmi_no_calls') = 'user_id', 'п. 571: в выгрузку идёт только свой запрет');
select pg_temp.ok(not exists(select 1 from gimmi_core.deletion_gaps() g where g::text like '%gimmi_no_calls%'), 'п. 571: запрет удаляется вместе с аккаунтом');
select pg_temp.ok(not has_table_privilege('authenticated','hochu_calls_private.gimmi_no_calls','select') and not has_function_privilege('authenticated','hochu_calls_private.gimmi_call_gate(uuid,uuid,text)','execute') and not has_function_privilege('anon','hochu_calls_private.gimmi_known(uuid,uuid)','execute'), 'п. 571: таблица и правила закрыты от клиентов');
-- Права.
select pg_temp.ok(not has_function_privilege('authenticated','hochu_calls_private.gimmi_call_notice(hochu_calls_private.calls)','execute') and not has_function_privilege('anon','hochu_calls_private.gimmi_call_notice(hochu_calls_private.calls)','execute'), 'служебная функция закрыта');
rollback;
