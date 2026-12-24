-- ГИММИ 164.3.90 (аудит, п. 290 и 292): уведомления в Telegram и суточный предел «Заполнить по фото».
-- Запуск: psql -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/messenger_v164_test.sql (всё откатывается)
begin;
create function pg_temp.ok(p boolean, t text) returns void language plpgsql as $$ begin if p is not true then raise exception 'не пройдено: %', t; end if; raise notice ' ok  %', t; end $$;
create function pg_temp.act(u uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;
create function pg_temp.fails(q text) returns text language plpgsql as $$ begin execute q; return ''; exception when others then return sqlerrm; end $$;
-- Вместо сети — журнал обращений.
create table public.t_net (url text, headers jsonb, body jsonb);
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ insert into public.t_net values ($1, $4, $2); select 1::bigint $$;
create temp table u as select gen_random_uuid() as a, gen_random_uuid() as b;
insert into auth.users (id, email) select a, 'tg-a@example.test' from u union all select b, 'tg-b@example.test' from u;
insert into public.profiles (id, display_name) select a, 'Анна' from u union all select b, 'Борис' from u on conflict (id) do nothing;
create function pg_temp.hook(p_own text, p_action text, p_data jsonb default '{}') returns jsonb language sql as $$ select public.gimmi_messenger_hook((select case p_own when 'token' then token when 'hook' then hook_secret else 'чужой' end from gimmi_messenger.settings), p_action, p_data) $$;
create function pg_temp.notice(p_user uuid, p_title text, p_body text) returns void language sql as $$ insert into public.notifications (recipient_id, title, body) values (p_user, p_title, p_body) $$;
insert into gimmi_push.prefs (user_id, quiet) select a, false from u union all select b, false from u;

-- 1. Выключено.
select pg_temp.act(a) from u;
select pg_temp.ok(public.gimmi_messenger() = '{"on": false, "links": []}' and pg_temp.fails('select public.gimmi_messenger(''code'')') like '%пока не подключены%', 'выключено: кода нет');
select pg_temp.notice(a, 'Новое сообщение', 'Привет') from u;
select pg_temp.ok(not exists (select 1 from public.t_net) and not exists (select 1 from gimmi_messenger.queue), 'выключено: наружу ничего не уходит');

-- 2. Включение: база сама узнаёт имя бота и секрет.
update gimmi_v156_private.flags set enabled = true, needs_edition = false where key = 'messenger_notify';
select gimmi_messenger.sweep();
select pg_temp.ok((select count(*) from public.t_net where url like '%/gimmi-telegram' and body = '{"action": "setup"}') = 1, 'первый запуск просит функцию настроить бота');
select pg_temp.ok(pg_temp.hook('hook', 'setup') ->> 'ok' = 'false' and pg_temp.hook('token', 'setup') ? 'hook_secret', 'настройка — только с пропуском базы');
select pg_temp.hook('token', 'bot', '{"bot": "gimmi_test_bot"}');

-- 3. Привязка кодом.
create temp table c as select public.gimmi_messenger('code') as j;
select pg_temp.ok((select j ->> 'url' from c) ~ '^https://t\.me/gimmi_test_bot\?start=[0-9a-f]{32}$', 'ссылка с одноразовым кодом');
select pg_temp.ok(not exists (select 1 from gimmi_messenger.codes x, c where j ->> 'url' like '%' || x.code_hash || '%'), 'в базе — только отпечаток кода');
select pg_temp.ok(pg_temp.hook('token', 'link', jsonb_build_object('chat', '777', 'code', (select split_part(j ->> 'url', '=', 2) from c))) ->> 'reason' = 'secret', 'привязка — только с секретом Telegram');
select pg_temp.ok(pg_temp.hook('hook', 'link', '{"chat": "777", "code": "неверный"}') ->> 'reason' = 'code', 'неверный код не подходит');
select pg_temp.ok((pg_temp.hook('hook', 'link', jsonb_build_object('chat', '777', 'code', (select split_part(j ->> 'url', '=', 2) from c))) ->> 'ok')::boolean, 'чат привязан');
select pg_temp.ok(pg_temp.hook('hook', 'link', jsonb_build_object('chat', '888', 'code', (select split_part(j ->> 'url', '=', 2) from c))) ->> 'reason' = 'code', 'второй раз код не действует');
select pg_temp.ok(jsonb_array_length(public.gimmi_messenger() -> 'links') = 1 and not public.gimmi_messenger()::text like '%777%', 'пользователь видит привязку, но не номер чата');
do $$ begin for i in 1..5 loop perform public.gimmi_messenger('code'); end loop; end $$;
select pg_temp.ok(pg_temp.fails('select public.gimmi_messenger(''code'')') like 'Слишком много попыток%', 'не больше пяти кодов за 15 минут');

-- 4. Отправка: вид события вместо текста.
delete from public.t_net;
select pg_temp.notice(a, 'Новое предложение по твоему желанию', 'Пётр предложил iPhone за 45 000 ₽, +7 912 345-67-89') from u;
select pg_temp.notice(a, 'Новое сообщение', 'Встретимся на Ленина, 5') from u;
select pg_temp.notice(a, 'Новое сообщение', 'Ау') from u;
select pg_temp.notice(a, 'Входящий звонок', '') from u;
select pg_temp.notice(b, 'Новое сообщение', 'Не привязан') from u;
select pg_temp.ok((select array_agg(body order by id) from gimmi_messenger.queue) = array['Новое предложение по твоему желанию', 'Новое сообщение'], 'в очереди виды событий; повтор и звонок не добавлены');
select pg_temp.ok((select count(*) from public.t_net) = 2 and not exists (select 1 from public.t_net where body::text ~ 'Пётр|Ленина|777|45'), 'запрос к функции — без данных уведомления');
create temp table t as select pg_temp.hook('token', 'take') as j;
select pg_temp.ok((select jsonb_array_length(j -> 'items') from t) = 2 and (select j #>> '{items,0,chat}' from t) = '777' and not (select j::text from t) ~ 'Пётр|Ленина|₽', 'функция получает чат и вид события');
select pg_temp.ok(jsonb_array_length(pg_temp.hook('token', 'take') -> 'items') = 0, 'взятое второй раз не отдаётся');
select pg_temp.hook('token', 'done', jsonb_build_object('sent', (select jsonb_agg(i -> 'id') from t, jsonb_array_elements(j -> 'items') i)));
select pg_temp.ok(not exists (select 1 from gimmi_messenger.queue), 'отправленное убрано из очереди');

-- 5. Тихие часы — общие с уведомлениями на устройство.
update gimmi_push.prefs set quiet = true, tz = (select name from pg_timezone_names where extract(hour from now() at time zone name) = 23 and name like 'Etc/%' limit 1) where user_id = (select a from u);
select pg_temp.notice(a, 'Новое сообщение', 'Ночью') from u;
select pg_temp.ok(not exists (select 1 from gimmi_messenger.queue) and exists (select 1 from gimmi_push.held), 'ночью уведомление ждёт утра');
update gimmi_push.prefs set quiet = false;
select gimmi_push.flush();
select pg_temp.ok((select body from gimmi_messenger.queue) = 'Новое сообщение', 'утром уходит');

-- 6. Отключение: на сайте, командой, блокировкой бота; чат переходит к другому аккаунту.
select pg_temp.hook('token', 'done', '{"gone": ["777"]}');
select pg_temp.ok(not exists (select 1 from gimmi_messenger.links) and not exists (select 1 from gimmi_messenger.queue), 'бот заблокирован — привязка и очередь удалены');
delete from gimmi_messenger.codes;
do $$ declare v text; w uuid; begin for w in select a from u union all select b from u loop perform pg_temp.act(w); v := split_part(public.gimmi_messenger('code') ->> 'url', '=', 2);
  perform pg_temp.hook('hook', 'link', jsonb_build_object('chat', '777', 'code', v)); end loop; end $$;
select pg_temp.ok((select array_agg(user_id) from gimmi_messenger.links) = (select array[b] from u), 'один чат — один аккаунт');
select pg_temp.ok((pg_temp.hook('hook', 'stop', '{"chat": "777"}') ->> 'was')::boolean, '/stop находит привязку');
select pg_temp.ok(not exists (select 1 from gimmi_messenger.links), '/stop отключает');

-- 7. «Заполнить по фото»: предел за сутки.
select pg_temp.act(a) from u;
select pg_temp.ok(pg_temp.fails('select public.gimmi_photo_draft_claim()') like '%пока не подключено', 'фото: выключено');
update gimmi_v156_private.flags set enabled = true, needs_edition = false where key = 'photo_draft';
select pg_temp.ok((select array_agg(public.gimmi_photo_draft_claim()) from generate_series(1, 10)) = array[9, 8, 7, 6, 5, 4, 3, 2, 1, 0], 'фото: десять обращений в сутки');
select pg_temp.ok(pg_temp.fails('select public.gimmi_photo_draft_claim()') like 'На сегодня хватит%', 'фото: одиннадцатое — отказ');
update gimmi_photo.calls set at = at - interval '25 hours';
select pg_temp.ok(public.gimmi_photo_draft_claim() = 9, 'фото: на следующий день счёт заново');
select pg_temp.ok((select count(*) from gimmi_photo.calls) = 1, 'фото: старые отметки удалены');

-- 8. Права.
select pg_temp.ok(not has_function_privilege('anon', 'public.gimmi_messenger(text,text)', 'execute') and not has_function_privilege('authenticated', 'public.gimmi_messenger_hook(text,text,jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.gimmi_photo_draft_claim()', 'execute') and not has_schema_privilege('authenticated', 'gimmi_messenger', 'usage') and not has_schema_privilege('authenticated', 'gimmi_photo', 'usage'), 'права: служебное закрыто');
select pg_temp.ok(not exists (select 1 from gimmi_core.deletion_gaps()), 'данные удаляются вместе с аккаунтом');
rollback;
