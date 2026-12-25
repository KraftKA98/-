-- ГИММИ 158 (AUDIT-010, 011, 057, 058, 059, 063, 075, 116–119): безопасность и модерация.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/security_v158_test.sql
\set QUIET on
begin;
do $$
declare a uuid; b uuid; c uuid; r uuid; r2 uuid; ch uuid; n int; j jsonb; ok boolean; t text;
begin
  insert into auth.users (email) values ('a-s158@test.local') returning id into a;
  insert into auth.users (email) values ('b-s158@test.local') returning id into b;
  insert into auth.users (email) values ('c-s158@test.local') returning id into c;
  insert into public.profiles (id, display_name, city) values (a, 'Тест A', 'Москва'), (b, 'Тест B', 'Москва'), (c, 'Тест C', 'Москва')
    on conflict (id) do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  -- AUDIT-010: запрещённое в профиле и в городе желания отклоняется.
  begin update public.profiles set about = 'Продам патроны 12 калибра' where id = a; ok := false;
  exception when sqlstate '23514' then ok := true; end;
  if not ok then raise exception 'FAIL запрещённое в «о себе» сохранилось'; end if;
  update public.profiles set about = 'Люблю велосипеды' where id = a;
  begin insert into public.requests (buyer_id, title, description, category, city, budget)
        values (a, 'Куплю велосипед', 'Нужен городской велосипед', 'Спорт', 'Москва, патроны 12 калибра', 5000); ok := false;
  exception when sqlstate '23514' then ok := true; end;
  if not ok then raise exception 'FAIL запрещённое в городе желания прошло'; end if;
  raise notice 'ok  фильтр запрещённого: профиль и город желания';

  -- AUDIT-059: телефон в тексте — желание скрыто до проверки модератора.
  insert into public.requests (buyer_id, title, description, category, city, budget)
    values (a, 'Куплю велосипед', 'Звони +7 912 345-67-89', 'Спорт', 'Москва', 5000) returning id into r;
  if not (select is_hidden from public.requests where id = r) then raise exception 'FAIL желание с телефоном опубликовано открыто'; end if;
  insert into public.requests (buyer_id, title, description, category, city, budget)
    values (a, 'Куплю самокат', 'Нужен лёгкий самокат, бюджет 5000', 'Спорт', 'Москва', 5000) returning id into r2;
  if (select is_hidden from public.requests where id = r2) then raise exception 'FAIL обычное желание скрыто'; end if;
  raise notice 'ok  контакты в тексте желания уходят на проверку';

  -- AUDIT-058: дату регистрации профиля не изменить.
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin update public.profiles set created_at = '2012-01-01' where id = c; ok := false;
  exception when insufficient_privilege then ok := true; end;
  update public.profiles set display_name = 'Тест C2' where id = c;
  -- Аватар по-прежнему меняется из профиля (колонка avatar_path разрешена).
  if not has_column_privilege('authenticated', 'public.profiles', 'avatar_path', 'UPDATE') then raise exception 'аватар нельзя сменить'; end if;
  -- AUDIT-063: чужой профиль напрямую не читается, закрытое чужое желание — тоже.
  select count(*) into n from public.profiles;
  reset role;
  if not ok then raise exception 'FAIL created_at профиля изменён'; end if;
  if n <> 1 then raise exception 'FAIL видно чужих профилей: %', n - 1; end if;
  update public.requests set status = 'closed' where id = r2;
  set local role authenticated;
  select count(*) into n from public.requests where id = r2;
  reset role;
  if n <> 0 then raise exception 'FAIL закрытое чужое желание видно'; end if;
  raise notice 'ok  профиль: дата не меняется, чужие профили и закрытые желания закрыты';

  -- «Доверие» для гостя: дата до месяца, телефон не раскрывается.
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  j := public.hochu_workspace_v25('trust', jsonb_build_object('seller_id', a));
  if (j ->> 'registered_at')::timestamptz <> date_trunc('month', (j ->> 'registered_at')::timestamptz) then raise exception 'FAIL дата не округлена'; end if;
  if (j ->> 'phone_verified')::boolean then raise exception 'FAIL гостю виден подтверждённый телефон'; end if;
  raise notice 'ok  «Доверие»: дата до месяца, телефон — только вошедшим';

  -- AUDIT-057: номер в личном чате — после ответа собеседника.
  insert into public.hochu_direct_chats_v237 (user_low, user_high, opened_by) values (least(a, b), greatest(a, b), a) returning id into ch;
  insert into hochu_calls_private.phone_contacts (user_id, phone, hidden) values (b, '+79123456789', false)
    on conflict (user_id) do update set phone = excluded.phone, hidden = false;
  insert into public.hochu_direct_messages_v237 (chat_id, sender_id, body) values (ch, a, 'Здравствуй');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  j := hochu_calls_private.phone_api_v39('contact', jsonb_build_object('kind', 'direct', 'context_id', ch));
  if j ->> 'status' <> 'need_reply' then raise exception 'FAIL номер открыт до ответа: %', j; end if;
  insert into public.hochu_direct_messages_v237 (chat_id, sender_id, body) values (ch, b, 'Привет');
  j := hochu_calls_private.phone_api_v39('contact', jsonb_build_object('kind', 'direct', 'context_id', ch));
  if j ->> 'status' <> 'available' then raise exception 'FAIL номер не открылся после ответа: %', j; end if;
  raise notice 'ok  номер в личном чате — после ответа собеседника';

  -- AUDIT-116: push только на адреса push-сервисов, чужую подписку не перехватить.
  begin perform public.gimi_push_v67('subscribe', '{"endpoint":"https://evil.example.com/push/abcdef1234567890","p256dh":"BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA","auth":"tBHItJI5svbpez7KI4CCXg"}'); ok := false;
  exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'FAIL принят чужой адрес push'; end if;
  perform public.gimi_push_v67('subscribe', '{"endpoint":"https://fcm.googleapis.com/fcm/send/s158-test-endpoint","p256dh":"BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA","auth":"tBHItJI5svbpez7KI4CCXg"}');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  -- Новый аудит, п. 522: по одному адресу (ключи подписки не те) чужую подписку не забрать; тот же браузер с теми же
  -- ключами — это вошёл другой человек, устройство переходит к нему (push_device_v164_test.sql).
  begin perform public.gimi_push_v67('subscribe', '{"endpoint":"https://fcm.googleapis.com/fcm/send/s158-test-endpoint","p256dh":"BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA","auth":"AAAAAAAAAAAAAAAAAAAAAA"}'); ok := false;
  exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'FAIL чужая подписка перехвачена'; end if;
  raise notice 'ok  push: адреса push-сервисов, без перехвата';

  -- AUDIT-011: при включённом флаге администратор без кода (aal1) — не администратор.
  insert into public.hochu_admins (user_id) values (c) on conflict do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  if not public.hochu_is_admin() then raise exception 'FAIL администратор не узнан при выключенном флаге'; end if;
  insert into gimmi_v156_private.flags (key, enabled, description) values ('admin_mfa_required', true, 'тест')
    on conflict (key) do update set enabled = true;
  if public.hochu_is_admin() then raise exception 'FAIL флаг MFA: aal1 принят'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  if not public.hochu_is_admin() then raise exception 'FAIL флаг MFA: aal2 не принят'; end if;
  raise notice 'ok  двухфакторная защита для проверок администратора';

  -- AUDIT-075: фото предложений с неправильным именем не роняет запрос.
  set local role authenticated;
  select count(*) into n from storage.objects where bucket_id = 'hochu-offer-images' and name = 'не-uuid/и-это/x.jpg';
  reset role;
  raise notice 'ok  политики фото предложений терпят неверные имена';

  -- AUDIT-117, 118: лишние права и типы файлов.
  if has_table_privilege('authenticated', 'public.requests', 'TRUNCATE') or has_table_privilege('authenticated', 'public.hochu_reports', 'UPDATE')
     or has_table_privilege('authenticated', 'public.offer_images', 'DELETE') then raise exception 'FAIL лишние права остались'; end if;
  if exists (select 1 from storage.buckets where id = 'gimi-corp-files-v145' and 'image/svg+xml' = any(allowed_mime_types)) then
    raise exception 'FAIL SVG разрешён'; end if;
  raise notice 'ok  права и типы файлов';

  -- AUDIT-119: служебный адрес входа VK без ключа не регистрируется.
  begin insert into auth.users (email) values ('vk-fake@login.xn--c1akap.xn--p1ai'); ok := false;
  exception when sqlstate '23514' then ok := true; end;
  if not ok then raise exception 'FAIL зарегистрирован служебный адрес VK'; end if;
  insert into auth.users (email, raw_app_meta_data) values ('vk-real@login.xn--c1akap.xn--p1ai', '{"social_key":"vk:1"}');
  raise notice 'ok  служебные адреса VK';
end $$;
rollback;
