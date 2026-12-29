-- Новый аудит, п. 485: о чём присылать на телефон (четыре переключателя) и «не присылать из этой переписки».
-- Колокольчик получает всё; деньги, спор, безопасность и незнакомые виды на телефон идут всегда.
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.ok(c boolean, n text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', n; end if; raise notice 'ok %', n; end $$;
create or replace function pg_temp.act(who uuid) returns void language sql as $$ select set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub', who, 'role', 'authenticated', 'aal', 'aal1')::text end, true) $$;
create table public.t_net (id bigint generated always as identity, body jsonb);
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into public.t_net (body) values ($2) returning id $$;
-- сколько раз уведомление с таким текстом ушло на устройство и сколько раз оно есть в колокольчике
create or replace function pg_temp.sent(t text) returns integer language sql as $$ select count(*)::integer from public.t_net where body ->> 'body' = t $$;
create or replace function pg_temp.bell(who uuid, t text) returns integer language sql as $$ select count(*)::integer from public.notifications where recipient_id = who and body = t $$;
insert into gimi_private.push_config_v67 (key, value) values ('hook_secret', 'test-secret-0123456789abcdef'), ('vapid_private', 'test-private'), ('vapid_public', 'test-public')
on conflict (key) do update set value = excluded.value;

insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000048501', 'pt-a@example.test'), ('00000000-0000-4000-8000-000000048502', 'pt-b@example.test'), ('00000000-0000-4000-8000-000000048503', 'pt-c@example.test') on conflict do nothing;
insert into public.profiles (id, display_name, city) values ('00000000-0000-4000-8000-000000048501', 'Анна', 'Пермь'), ('00000000-0000-4000-8000-000000048502', 'Борис', 'Пермь'), ('00000000-0000-4000-8000-000000048503', 'Вера', 'Пермь')
on conflict (id) do update set display_name = excluded.display_name;
select pg_temp.act('00000000-0000-4000-8000-000000048501');
insert into public.requests (id, buyer_id, title, description, category, city, budget) values ('00000000-0000-4000-8000-000000048511', '00000000-0000-4000-8000-000000048501', 'Стол', '', 'Мебель', 'Пермь', 5000);
select pg_temp.act('00000000-0000-4000-8000-000000048502');
insert into public.offers (id, request_id, seller_id, price, description) values ('00000000-0000-4000-8000-000000048521', '00000000-0000-4000-8000-000000048511', '00000000-0000-4000-8000-000000048502', 4500, 'Есть белый');
select pg_temp.act('00000000-0000-4000-8000-000000048503');
insert into public.offers (id, request_id, seller_id, price, description) values ('00000000-0000-4000-8000-000000048522', '00000000-0000-4000-8000-000000048511', '00000000-0000-4000-8000-000000048503', 4700, 'Есть чёрный');
select pg_temp.act(null);
insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth) values
  ('00000000-0000-4000-8000-000000048501', 'https://fcm.googleapis.com/fcm/send/pt-a', repeat('k', 40), repeat('a', 16)),
  ('00000000-0000-4000-8000-000000048502', 'https://fcm.googleapis.com/fcm/send/pt-b', repeat('k', 40), repeat('b', 16));
-- тихие часы выключены, чтобы ночью проверка не зависела от времени запуска (их сочетание с видами — в конце)
insert into gimmi_push.prefs (user_id, quiet) values ('00000000-0000-4000-8000-000000048501', false), ('00000000-0000-4000-8000-000000048502', false)
on conflict (user_id) do update set quiet = false;
delete from public.t_net;

-- 1. Сначала все четыре включены; прежний сайт зовёт настройку без четвёртого параметра.
select pg_temp.act('00000000-0000-4000-8000-000000048501');
select pg_temp.ok(public.gimmi_push_prefs() -> 'topics' = '{"deals": true, "chat": true, "meet": true, "news": true}'::jsonb, 'сначала все четыре вида включены');
select pg_temp.ok((public.gimmi_push_prefs(p_tz => 'Europe/Moscow', p_quiet => false) ->> 'quiet')::boolean is false and (public.gimmi_push_prefs(null, null, true) ->> 'weekly')::boolean, 'прежние вызовы настройки работают');

-- 2. Выключаем «Встречи и совместные покупки».
select pg_temp.ok(public.gimmi_push_prefs(p_topics => '{"meet": false, "деньги": false, "x": 1}') -> 'topics' = '{"deals": true, "chat": true, "meet": false, "news": true}'::jsonb, 'выключен только вид meet; незнакомые ключи пропущены');
select pg_temp.ok((select off from gimmi_push.prefs where user_id = '00000000-0000-4000-8000-000000048501') = array['meet'], 'в базе записан один выключенный вид');
select pg_temp.act(null);
insert into public.notifications (recipient_id, title, body) values
  ('00000000-0000-4000-8000-000000048501', 'Приглашение в совместную покупку', 'приглашение-1'),
  ('00000000-0000-4000-8000-000000048501', 'Что-то совсем новое', 'незнакомое-1'),
  ('00000000-0000-4000-8000-000000048501', 'Открыта претензия по сделке', 'спор-1');
insert into public.notifications (recipient_id, offer_id, title, body) values ('00000000-0000-4000-8000-000000048501', '00000000-0000-4000-8000-000000048521', 'Новое предложение по твоему желанию', 'предложение-1');
select pg_temp.ok(pg_temp.bell('00000000-0000-4000-8000-000000048501', 'приглашение-1') = 1 and pg_temp.sent('приглашение-1') = 0, 'приглашение: в колокольчике есть, на телефон не ушло');
select pg_temp.ok((select count(*) from public.t_net where body ->> 'title' like 'Новое предложение: 4 500%') = 1, 'предложение продавца ушло на телефон');
select pg_temp.ok(pg_temp.sent('незнакомое-1') = 1, 'незнакомый вид ушёл на телефон');
select pg_temp.ok(pg_temp.sent('спор-1') = 1, 'спор ушёл на телефон');

-- 3. Выключено всё, что можно: деньги, спор, безопасность и незнакомое всё равно идут.
select pg_temp.act('00000000-0000-4000-8000-000000048501');
select pg_temp.ok(public.gimmi_push_prefs(p_topics => '{"deals": false, "chat": false, "meet": false, "news": false}') -> 'topics' = '{"deals": false, "chat": false, "meet": false, "news": false}'::jsonb, 'выключены все четыре вида');
select pg_temp.act(null);
insert into public.notifications (recipient_id, title, body) values
  ('00000000-0000-4000-8000-000000048501', 'Новое сообщение', 'сообщение-2'), ('00000000-0000-4000-8000-000000048501', 'Подходящая заявка', 'новость-2'),
  ('00000000-0000-4000-8000-000000048501', 'Твоё предложение выбрано', 'сделка-2'), ('00000000-0000-4000-8000-000000048501', 'Как прошла встреча?', 'встреча-2'),
  ('00000000-0000-4000-8000-000000048501', 'Открыта претензия по сделке', 'спор-2'), ('00000000-0000-4000-8000-000000048501', 'Деньги за PRO возвращены', 'деньги-2'),
  ('00000000-0000-4000-8000-000000048501', 'Аккаунт ограничен', 'безопасность-2'), ('00000000-0000-4000-8000-000000048501', 'Срочная жалоба: возможное мошенничество', 'мошенничество-2'),
  ('00000000-0000-4000-8000-000000048501', 'Незнакомый вид', 'незнакомое-2');
select pg_temp.ok(pg_temp.sent('сообщение-2') + pg_temp.sent('новость-2') + pg_temp.sent('сделка-2') + pg_temp.sent('встреча-2') = 0, 'выключенные виды на телефон не идут');
select pg_temp.ok(pg_temp.sent('спор-2') = 1 and pg_temp.sent('деньги-2') = 1 and pg_temp.sent('безопасность-2') = 1 and pg_temp.sent('мошенничество-2') = 1 and pg_temp.sent('незнакомое-2') = 1, 'деньги, спор, безопасность и незнакомое идут всегда');
select pg_temp.ok((select count(*) from public.notifications where recipient_id = '00000000-0000-4000-8000-000000048501' and body like '%-2') = 9, 'в колокольчике есть все девять событий');
select pg_temp.ok(not exists (select 1 from gimmi_push.held where user_id = '00000000-0000-4000-8000-000000048501'), 'выключенное не копится в очереди «на потом»');

-- 4. Включаем обратно — снова приходит. У другого человека настройки свои.
select pg_temp.act('00000000-0000-4000-8000-000000048501');
select pg_temp.ok(public.gimmi_push_prefs(p_topics => '{"deals": true, "chat": true, "meet": true, "news": true}') -> 'topics' ->> 'meet' = 'true', 'виды включены обратно');
select pg_temp.act(null);
insert into public.notifications (recipient_id, title, body) values ('00000000-0000-4000-8000-000000048501', 'Приглашение в совместную покупку', 'приглашение-3');
select pg_temp.ok(pg_temp.sent('приглашение-3') = 1, 'после включения приглашение приходит на телефон');
select pg_temp.ok((select off from gimmi_push.prefs where user_id = '00000000-0000-4000-8000-000000048502') = '{}', 'чужие настройки не затронуты');
do $$ begin
  begin update gimmi_push.prefs set off = array['деньги'] where user_id = '00000000-0000-4000-8000-000000048501'; raise exception 'FAIL в базу записан незнакомый вид';
  exception when check_violation then raise notice 'ok незнакомый вид в базу не записать'; end;
end $$;

-- 4а. Вид по заголовку: не зависит от настроек сортировки базы, слова человека в кавычках вид не меняют.
select pg_temp.ok(gimmi_push.topic('Спор по сделке отозван' collate "C") is null and gimmi_push.topic('Модератор скрыл предложение по твоей сделке' collate "C") is null
  and gimmi_push.topic('Аккаунт ограничен' collate "C") is null and gimmi_push.topic('Деньги за PRO возвращены' collate "C") is null
  and gimmi_push.topic('Пропущенный звонок' collate "C") is null, 'спор, модерация, аккаунт, деньги и звонок — всегда, с любой сортировкой');
select pg_temp.ok(gimmi_push.topic('Желание опубликовано' collate "C") = 'deals' and gimmi_push.topic('Сделка завершена' collate "C") = 'deals'
  and gimmi_push.topic('Подходящая заявка' collate "C") = 'news' and gimmi_push.topic('Идём вместе: новый сбор' collate "C") = 'meet'
  and gimmi_push.topic('Новое сообщение' collate "C") = 'chat', 'виды узнаются по слову с большой буквы');
select pg_temp.ok(gimmi_push.topic('Срок желания «Встреча выпускников» истекает') = 'deals' and gimmi_push.topic('Предложение по желанию «Спортивный костюм»') = 'deals'
  and gimmi_push.topic('Желание «Сводка новостей') = 'deals', 'название желания в кавычках вид не меняет');
select pg_temp.ok(gimmi_push.topic(null) is null and gimmi_push.topic('') is null and gimmi_push.topic('Состояние ГИММИ') is null, 'пустой и незнакомый заголовок — без вида: отправляется всегда');

-- 5. «Не присылать на телефон» из одной переписки: 8 часов, неделя, навсегда, снять.
select pg_temp.act('00000000-0000-4000-8000-000000048501');
select pg_temp.ok(public.gimmi_push_mute('00000000-0000-4000-8000-000000048521') = '{"muted": false, "until": null, "forever": false}'::jsonb, 'переписка сначала не приглушена');
select pg_temp.ok((public.gimmi_push_mute('00000000-0000-4000-8000-000000048521', '8h') ->> 'until')::timestamptz between now() + interval '7 hours 59 minutes' and now() + interval '8 hours 1 minute', 'приглушена на 8 часов');
select pg_temp.act(null);
insert into public.notifications (recipient_id, offer_id, title, body) values
  ('00000000-0000-4000-8000-000000048501', '00000000-0000-4000-8000-000000048521', 'Новое сообщение', 'сообщение-5а'),
  ('00000000-0000-4000-8000-000000048501', '00000000-0000-4000-8000-000000048522', 'Новое сообщение', 'сообщение-5б'),
  ('00000000-0000-4000-8000-000000048502', '00000000-0000-4000-8000-000000048521', 'Новое сообщение', 'сообщение-5в'),
  ('00000000-0000-4000-8000-000000048501', '00000000-0000-4000-8000-000000048521', 'Открыта претензия по сделке', 'спор-5');
select pg_temp.ok(pg_temp.bell('00000000-0000-4000-8000-000000048501', 'сообщение-5а') = 1 and pg_temp.sent('сообщение-5а') = 0, 'приглушённая переписка: в колокольчике есть, на телефон не идёт');
select pg_temp.ok(pg_temp.sent('сообщение-5б') = 1, 'другая переписка приходит');
select pg_temp.ok(pg_temp.sent('сообщение-5в') = 1, 'собеседнику его уведомления приходят');
select pg_temp.ok(pg_temp.sent('спор-5') = 1, 'спор по той же сделке приходит');
select pg_temp.act('00000000-0000-4000-8000-000000048501');
select pg_temp.ok((public.gimmi_push_mute('00000000-0000-4000-8000-000000048521', 'week') ->> 'until')::timestamptz between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour', 'приглушена на неделю');
select pg_temp.ok(public.gimmi_push_mute('00000000-0000-4000-8000-000000048521', 'forever') = '{"muted": true, "until": null, "forever": true}'::jsonb, 'приглушена навсегда');
select pg_temp.ok((select count(*) from gimmi_push.muted where user_id = '00000000-0000-4000-8000-000000048501') = 1, 'одна запись на переписку');
-- срок вышел — снова приходит
select pg_temp.act(null);
update gimmi_push.muted set until = now() - interval '1 minute' where user_id = '00000000-0000-4000-8000-000000048501';
insert into public.notifications (recipient_id, offer_id, title, body) values ('00000000-0000-4000-8000-000000048501', '00000000-0000-4000-8000-000000048521', 'Новое сообщение', 'сообщение-5г');
select pg_temp.ok(pg_temp.sent('сообщение-5г') = 1, 'срок вышел — сообщения снова приходят');
select pg_temp.act('00000000-0000-4000-8000-000000048501');
select pg_temp.ok(public.gimmi_push_mute('00000000-0000-4000-8000-000000048521', 'forever') ->> 'forever' = 'true' and public.gimmi_push_mute('00000000-0000-4000-8000-000000048521', 'off') ->> 'muted' = 'false', 'приглушение снято');

-- 6. Отказы: чужую переписку приглушить нельзя; без входа — тоже. В базе ничего не меняется.
do $$
declare snap text; msg text; st text; ok boolean;
begin
  select coalesce(md5(string_agg(m::text, '|' order by m.user_id, m.offer_id)), '') into snap from gimmi_push.muted m;
  -- Вера — продавец другого предложения: к переписке 048521 отношения не имеет
  perform pg_temp.act('00000000-0000-4000-8000-000000048503');
  begin
    perform public.gimmi_push_mute('00000000-0000-4000-8000-000000048521', 'forever'); ok := false;
  exception when others then
    get stacked diagnostics msg = message_text, st = returned_sqlstate;
    ok := st = '42501' and msg = 'Приглушить можно только свою переписку';
  end;
  if not ok then raise exception 'FAIL чужая переписка: ожидался отказ «Приглушить можно только свою переписку», получено «%» (%)', msg, st; end if;
  begin
    perform public.gimmi_push_mute('00000000-0000-4000-8000-000000048521'); ok := false;
  exception when others then
    get stacked diagnostics msg = message_text, st = returned_sqlstate;
    ok := st = '42501' and msg = 'Приглушить можно только свою переписку';
  end;
  if not ok then raise exception 'FAIL чужая переписка (чтение): «%» (%)', msg, st; end if;
  perform pg_temp.act(null);
  begin
    perform public.gimmi_push_mute('00000000-0000-4000-8000-000000048521', 'forever'); ok := false;
  exception when others then
    get stacked diagnostics msg = message_text, st = returned_sqlstate;
    ok := st = '42501' and msg = 'Войди в аккаунт';
  end;
  if not ok then raise exception 'FAIL без входа: ожидался отказ «Войди в аккаунт», получено «%» (%)', msg, st; end if;
  if snap is distinct from (select coalesce(md5(string_agg(m::text, '|' order by m.user_id, m.offer_id)), '') from gimmi_push.muted m) then
    raise exception 'FAIL после отказов приглушения изменились';
  end if;
  -- то же действие без нарушения: своё предложение Вера приглушить может, и участник первой переписки — тоже
  perform pg_temp.act('00000000-0000-4000-8000-000000048503');
  if (public.gimmi_push_mute('00000000-0000-4000-8000-000000048522', 'forever') ->> 'muted')::boolean is not true then raise exception 'FAIL свою переписку приглушить не удалось'; end if;
  perform pg_temp.act('00000000-0000-4000-8000-000000048502');
  if (public.gimmi_push_mute('00000000-0000-4000-8000-000000048521', 'week') ->> 'muted')::boolean is not true then raise exception 'FAIL продавец не смог приглушить свою переписку'; end if;
  raise notice 'ok отказы: чужая переписка и вызов без входа — точный текст, база не изменилась; своя — можно';
end $$;

-- 7. Тихие часы работают как раньше: ночью разрешённое копится до утра, выключенное — нет.
do $$
declare night text; u constant uuid := '00000000-0000-4000-8000-000000048501';
begin
  select name into night from pg_catalog.pg_timezone_names where extract(hour from now() at time zone name) = 23 and name like 'Etc/%' limit 1;
  perform pg_temp.act(u);
  perform public.gimmi_push_prefs(night, true, null, '{"news": false}');
  perform pg_temp.act(null);
  delete from gimmi_push.held where user_id = u;
  insert into public.notifications (recipient_id, title, body) values (u, 'Твоё предложение выбрано', 'ночь-сделка'), (u, 'Неделя в твоих разделах', 'ночь-новость');
  if (select count(*) from gimmi_push.held where user_id = u) <> 1 or not exists (select 1 from gimmi_push.held where user_id = u and body = 'ночь-сделка') then
    raise exception 'FAIL ночью: в очереди должно быть одно разрешённое уведомление, а там %', (select string_agg(body, ',') from gimmi_push.held where user_id = u);
  end if;
  raise notice 'ok тихие часы не сломаны: разрешённое ждёт утра, выключенное не копится';
end $$;

-- 8. Права и удаление вместе с аккаунтом.
select pg_temp.ok(not has_function_privilege('anon', 'public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean, boolean)', 'execute') and not has_function_privilege('anon', 'public.gimmi_push_mute(uuid, text)', 'execute'), 'гостю настройки недоступны');
select pg_temp.ok(has_function_privilege('authenticated', 'public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean, boolean)', 'execute') and has_function_privilege('authenticated', 'public.gimmi_push_mute(uuid, text)', 'execute'), 'вошедшему настройки доступны');
select pg_temp.ok(not has_table_privilege('authenticated', 'gimmi_push.muted', 'select') and not has_table_privilege('anon', 'gimmi_push.muted', 'select')
  and not has_function_privilege('authenticated', 'gimmi_push.skip(uuid, text, uuid)', 'execute'), 'таблица и внутренняя проверка закрыты');
select pg_temp.ok(not exists (select 1 from gimmi_core.deletion_gaps()), 'deletion_gaps пуст');
delete from auth.users where id = '00000000-0000-4000-8000-000000048503';
select pg_temp.ok(not exists (select 1 from gimmi_push.muted where user_id = '00000000-0000-4000-8000-000000048503'), 'приглушения удаляются вместе с аккаунтом');
delete from auth.users where id = '00000000-0000-4000-8000-000000048501';
select pg_temp.ok(not exists (select 1 from gimmi_push.prefs where user_id = '00000000-0000-4000-8000-000000048501'), 'настройки видов удаляются вместе с аккаунтом');
select pg_temp.ok(true, 'push_topics_v164');
rollback;
