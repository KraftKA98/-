-- Аудит 164.3.136, DB-001: личная тема живых обновлений. Событие — только участникам и без содержимого; чужую тему не услышать.
\set QUIET on
begin;
create function pg_temp.ok(name text, yes boolean, more text default '') returns void language plpgsql as $$ begin
  if yes is not true then raise exception 'FAIL %: %', name, more; end if; raise notice 'ok  %', name; end $$;
-- На стенде realtime.send пустая: записываем строку, как настоящая.
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$
  insert into realtime.messages (payload, event, topic, private, extension) values (payload, event, topic, private, 'broadcast') $$;
grant usage on schema realtime to authenticated; grant select on realtime.messages to authenticated;
do $$ declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); w uuid := gen_random_uuid(); o uuid := gen_random_uuid(); chat uuid; n int; t text; begin
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at) select x, x || '@test.local', now() - interval '60 days' from unnest(array[a, b, c]) x;
  insert into public.profiles (id, display_name, city) select x, 'Ч', 'Пермь' from unnest(array[a, b, c]) x on conflict do nothing;
  insert into public.requests (id, buyer_id, title, category, city, budget, expires_at) values (w, a, 'Стол', 'Мебель', 'Пермь', 1000, now() + interval '9 days');
  insert into public.offers (id, request_id, seller_id, price, description) values (o, w, b, 777, 'Секретное описание');
  insert into public.hochu_direct_chats_v237 (user_low, user_high) values (least(a, b), greatest(a, b)) returning id into chat;
  delete from realtime.messages;
  set local session_replication_role = origin;
  insert into public.notifications (recipient_id, title, body) values (a, 'Тест', 'Тело');
  perform pg_temp.ok('выключатель выключен — событий нет', not exists (select 1 from realtime.messages where topic like 'user:%'));
  update gimmi_v156_private.flags set enabled = true where key = 'live_topic';

  insert into public.notifications (recipient_id, offer_id, title, body) values (a, o, 'Тест два', 'Тело письма');
  perform pg_temp.ok('уведомление — только получателю, закрытой темой, без текста', (select count(*) = 1 and bool_and(private and event = 'row' and topic = 'user:' || a and payload::text !~ 'Тест|Тело' and payload #>> '{row,offer_id}' = o::text) from realtime.messages where payload ->> 'table' = 'notifications'), (select jsonb_agg(payload)::text from realtime.messages));
  insert into public.notifications (recipient_id, title, body) values (b, 'Входящий звонок', 'Тело');
  perform pg_temp.ok('звонок узнаётся сразу', (select payload #>> '{row,title}' = 'Входящий звонок' from realtime.messages where topic = 'user:' || b and payload ->> 'table' = 'notifications'));
  update public.notifications set read_at = now() where recipient_id = a and title = 'Тест два';
  perform pg_temp.ok('прочитано на другом устройстве — событие UPDATE', exists (select 1 from realtime.messages where topic = 'user:' || a and payload ->> 'type' = 'UPDATE'));
  delete from realtime.messages;
  insert into public.hochu_direct_messages_v237 (chat_id, sender_id, body) values (chat, a, 'Личный текст');
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', b)::text, true);
  insert into public.messages (offer_id, sender_id, body) values (o, b, 'Текст сообщения');
  perform set_config('gimmi.offer_edit', o::text, true); update public.offers set price = 700, description = 'Секрет номер два' where id = o;
  for t in select unnest(array['hochu_direct_messages_v237', 'messages', 'offers']) loop
    select count(*) into n from realtime.messages where payload ->> 'table' = t and topic in ('user:' || a, 'user:' || b);
    perform pg_temp.ok(t || ' — обоим участникам', n >= 2 and not exists (select 1 from realtime.messages where topic = 'user:' || c), n::text);
  end loop;
  perform pg_temp.ok('в событиях нет текстов и цен', not exists (select 1 from realtime.messages where topic like 'user:%' and (payload::text ~ 'текст|Текст|Секрет' or payload -> 'row' ? 'price')));
  delete from realtime.messages;
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', a)::text, true);
  update public.requests set status = 'closed' where id = w;
  perform pg_temp.ok('желание — только автору', (select count(*) >= 1 from realtime.messages where payload ->> 'table' = 'requests' and topic = 'user:' || a) and not exists (select 1 from realtime.messages where payload ->> 'table' = 'requests' and topic <> 'user:' || a));
  insert into public.deals (request_id, offer_id, buyer_id, seller_id, status) values (w, o, a, b, 'selected');
  perform pg_temp.ok('сделка — обоим', (select count(distinct topic) = 2 from realtime.messages where payload ->> 'table' = 'deals'));

  -- Кто что слышит
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', a)::text, true);
  set local role authenticated;
  perform set_config('realtime.topic', 'user:' || a, true); select count(*) into n from realtime.messages;
  perform pg_temp.ok('своя тема слышна', n > 0);
  perform set_config('realtime.topic', 'user:' || b, true); select count(*) into n from realtime.messages;
  perform pg_temp.ok('чужая тема закрыта', n = 0);
  begin insert into realtime.messages (topic, extension, payload) values ('user:' || a, 'broadcast', '{}'); t := 'прошло'; exception when others then t := sqlstate; end;
  perform pg_temp.ok('с сайта в тему не написать', t = '42501', t);
  reset role;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon;
  begin select count(*) into n from realtime.messages; exception when insufficient_privilege then n := 0; end;
  reset role; perform pg_temp.ok('гостю личные темы закрыты', n = 0);

  delete from realtime.messages;
  update gimmi_v156_private.flags set enabled = false, updated_by = a, updated_at = now() where key = 'live_topic';
  perform pg_temp.ok('сутки после выключения события идут: открытые вкладки не глохнут', gimmi_live.active());
  update gimmi_v156_private.flags set updated_at = now() - interval '25 hours' where key = 'live_topic';
  perform pg_temp.ok('потом прекращаются', not gimmi_live.active());
  -- Сбой рассылки не отменяет запись
  update gimmi_v156_private.flags set enabled = true where key = 'live_topic';
  execute 'create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language plpgsql as $f$ begin raise exception ''нет связи''; end $f$';
  insert into public.notifications (recipient_id, title, body) values (a, 'Сбой', 'Тело');
  perform pg_temp.ok('рассылка сломалась — уведомление сохранено', exists (select 1 from public.notifications where recipient_id = a and title = 'Сбой'));
  perform pg_temp.ok('пробелов удаления нет', not exists (select 1 from gimmi_core.deletion_gaps()));
end $$;
rollback;
\echo live_topic: все проверки пройдены
