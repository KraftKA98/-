-- Новый аудит, п. 522: два человека на одном устройстве. Вышел — уведомления на устройство не идут; вошёл другой и
-- включил — устройство его; по одному адресу чужую подписку не перехватить.
begin;
create table public.t_net (url text, body jsonb);
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into public.t_net values ($1, $2); select (select count(*) from public.t_net) $$;
insert into gimi_private.push_config_v67 (key, value) values ('hook_secret', 'test-secret-0123456789abcdef'), ('vapid_private', 'test-private'), ('vapid_public', 'test-public')
on conflict (key) do update set value = excluded.value;

do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  ep constant text := 'https://fcm.googleapis.com/fcm/send/g12-device-0001';
  ep2 constant text := 'https://fcm.googleapis.com/fcm/send/g12-device-0002';
  k constant text := 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA'; s constant text := 'tBHItJI5svbpez7KI4CCXg';
  dev jsonb := jsonb_build_object('endpoint', ep, 'p256dh', k, 'auth', s);
  refusal constant text := 'Подписка этого устройства принадлежит другому аккаунту. Выйди из него на этом устройстве и включи уведомления снова';
  ok boolean; msg text; st text; snap text; n integer;
begin
  insert into auth.users (id, email, created_at)
  values (a, 'pd-a-' || a || '@example.test', now()), (b, 'pd-b-' || b || '@example.test', now()), (c, 'pd-c-' || c || '@example.test', now());
  -- тихие часы к проверке не относятся: выключаем, чтобы ночью уведомление не откладывалось
  insert into gimmi_push.prefs (user_id, quiet) values (a, false), (b, false), (c, false);

  -- А включает уведомления на устройстве
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.gimi_push_v67('subscribe', dev);
  if not (public.gimi_push_v67('status', dev) ->> 'this_device')::boolean then raise exception 'FAIL А: устройство не привязано'; end if;

  -- 1. Запрещённое действие: В знает только адрес устройства (ключи не те) — отказ, в базе ничего не изменилось.
  select md5(string_agg(t::text, '|' order by t.id)) into snap from gimi_private.push_subscriptions_v67 t;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.gimi_push_v67('subscribe', jsonb_build_object('endpoint', ep, 'p256dh', k, 'auth', 'AAAAAAAAAAAAAAAAAAAAAA'));
    ok := false;
  exception when others then
    get stacked diagnostics msg = message_text, st = returned_sqlstate;
    ok := st = '42501' and msg = refusal;
  end;
  if not ok then raise exception 'FAIL чужой адрес с другими ключами: ожидался отказ «%», получено «%» (%)', refusal, msg, st; end if;
  if snap is distinct from (select md5(string_agg(t::text, '|' order by t.id)) from gimi_private.push_subscriptions_v67 t) then
    raise exception 'FAIL после отказа подписки изменились';
  end if;
  -- то же действие без нарушения: свой адрес
  perform public.gimi_push_v67('subscribe', jsonb_build_object('endpoint', ep2, 'p256dh', k, 'auth', 'AAAAAAAAAAAAAAAAAAAAAA'));
  if not exists (select 1 from gimi_private.push_subscriptions_v67 where user_id = c and endpoint = ep2) then raise exception 'FAIL свой адрес не записан'; end if;
  raise notice 'ok  чужую подписку по одному адресу не перехватить; свой адрес записывается';

  -- 2. Выход: страница убирает привязку без входа — по адресу и ключу подписки.
  perform set_config('request.jwt.claims', '', true);
  if public.gimmi_push_device(ep, 'не-тот-ключ') then raise exception 'FAIL привязка снята по неверному ключу'; end if;
  if not exists (select 1 from gimi_private.push_subscriptions_v67 where user_id = a and endpoint = ep) then raise exception 'FAIL неверный ключ удалил запись'; end if;
  if not public.gimmi_push_device(ep, s) then raise exception 'FAIL привязка не снята по верному ключу'; end if;
  if exists (select 1 from gimi_private.push_subscriptions_v67 where endpoint = ep) then raise exception 'FAIL запись осталась после выхода'; end if;
  insert into public.notifications (recipient_id, title, body) values (a, 'Новое предложение', 'после выхода');
  if exists (select 1 from public.t_net where url like '%/gimi-push-v67') then raise exception 'FAIL после выхода уведомление ушло на устройство'; end if;
  if not exists (select 1 from public.notifications where recipient_id = a and body = 'после выхода') then raise exception 'FAIL уведомления нет в колокольчике'; end if;
  raise notice 'ok  после выхода событие остаётся в колокольчике, на устройство не уходит';

  -- 3. Выход без сети: запись А осталась. Б вошёл на том же устройстве (тот же браузер — те же ключи) и включил.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.gimi_push_v67('subscribe', dev);
  update gimi_private.push_subscriptions_v67 set last_test_at = now() where user_id = a and endpoint = ep;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if public.gimi_push_v67('subscribe', dev) is distinct from '{"subscribed": true}'::jsonb then raise exception 'FAIL Б не смог включить уведомления'; end if;
  select count(*) into n from gimi_private.push_subscriptions_v67 where endpoint = ep;
  if n <> 1 or not exists (select 1 from gimi_private.push_subscriptions_v67 where endpoint = ep and user_id = b and last_test_at is null) then
    raise exception 'FAIL устройство не перешло к Б (записей %)', n;
  end if;
  delete from public.t_net;
  insert into public.notifications (recipient_id, title, body) values (a, 'Новое предложение', 'для А'), (b, 'Новое предложение', 'для Б');
  select count(*) into n from public.t_net where url like '%/gimi-push-v67';
  if n <> 1 or not exists (select 1 from public.t_net where body ->> 'body' = 'для Б' and body -> 'subs' -> 0 ->> 'endpoint' = ep) then
    raise exception 'FAIL на устройство должно уйти только уведомление Б (запросов %)', n;
  end if;
  raise notice 'ok  устройство перешло к вошедшему: уведомления прежнего человека на него не идут';

  -- 4. Браузер сменил адрес: запись обновляется по прежнему адресу и ключу; чужой сервис и неверный ключ не проходят.
  perform set_config('request.jwt.claims', '', true);
  select md5(string_agg(t::text, '|' order by t.id)) into snap from gimi_private.push_subscriptions_v67 t;
  if public.gimmi_push_device(ep, s, jsonb_build_object('endpoint', 'https://evil.example.com/push/abcdef1234567890', 'p256dh', k, 'auth', s)) then raise exception 'FAIL принят адрес не службы доставки'; end if;
  if public.gimmi_push_device(ep, 'не-тот-ключ', jsonb_build_object('endpoint', 'https://fcm.googleapis.com/fcm/send/g12-device-0003', 'p256dh', k, 'auth', s)) then raise exception 'FAIL адрес сменён по неверному ключу'; end if;
  if snap is distinct from (select md5(string_agg(t::text, '|' order by t.id)) from gimi_private.push_subscriptions_v67 t) then
    raise exception 'FAIL отклонённая смена адреса изменила подписки';
  end if;
  if not public.gimmi_push_device(ep, s, jsonb_build_object('endpoint', 'https://fcm.googleapis.com/fcm/send/g12-device-0003', 'p256dh', k || 'x', 'auth', 'BBBBBBBBBBBBBBBBBBBBBB')) then raise exception 'FAIL адрес не сменён'; end if;
  if not exists (select 1 from gimi_private.push_subscriptions_v67 where user_id = b and endpoint like '%0003' and auth = 'BBBBBBBBBBBBBBBBBBBBBB')
     or exists (select 1 from gimi_private.push_subscriptions_v67 where endpoint = ep) then raise exception 'FAIL запись после смены адреса неверна'; end if;
  -- новый адрес уже записан страницей: прежняя запись просто уходит
  insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth) values (b, ep, k, s);
  if not public.gimmi_push_device(ep, s, jsonb_build_object('endpoint', 'https://fcm.googleapis.com/fcm/send/g12-device-0003', 'p256dh', k || 'x', 'auth', 'BBBBBBBBBBBBBBBBBBBBBB')) then raise exception 'FAIL прежняя запись не убрана'; end if;
  select count(*) into n from gimi_private.push_subscriptions_v67 where user_id = b;
  if n <> 1 then raise exception 'FAIL у Б должно остаться одно устройство, а их %', n; end if;
  raise notice 'ok  смена адреса браузером: по прежнему адресу и ключу, только адреса служб доставки';

  -- права
  if not has_function_privilege('anon', 'public.gimmi_push_device(text, text, jsonb)', 'execute') then raise exception 'FAIL страница после выхода не может снять привязку'; end if;
  if has_function_privilege('anon', 'public.gimi_push_v67(text, jsonb)', 'execute') then raise exception 'FAIL гость может управлять подписками'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL deletion_gaps не пуст'; end if;
  raise notice 'ok push_device_v164';
end $$;
rollback;
