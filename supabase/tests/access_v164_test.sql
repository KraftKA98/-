-- ГИММИ (новый аудит, пп. 567, 574, 575, 587, 593): проверка входа для каждого запроса и события безопасности.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/access_v164_test.sql
\set QUIET on
begin;
-- Запрос «как PostgREST»: роль и ключ входа, затем проверка перед запросом. Возвращает 'ok' или подсказку отказа.
create function pg_temp.gate(p_role text, p_claims text, p_path text default '/rpc/gimmi_account_snapshot') returns text
language plpgsql as $f$
declare v text := 'ok'; h text;
begin
  perform set_config('request.jwt.claims', coalesce(p_claims, ''), true), set_config('request.path', p_path, true);
  execute format('set local role %I', p_role);
  begin
    perform gimmi_access.pre_request();
  exception when insufficient_privilege then
    get stacked diagnostics h = pg_exception_hint; v := coalesce(nullif(h, ''), '42501');
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v;
end $f$;
create function pg_temp.claims(p_user uuid, p_session uuid, p_aal text default 'aal1') returns text language sql as $f$
  select (jsonb_build_object('iss', 'https://x.supabase.co/auth/v1', 'aud', 'authenticated', 'role', 'authenticated', 'sub', p_user,
    'email', 'x@test.local', 'aal', p_aal, 'is_anonymous', false)
    || case when p_session is null then '{}'::jsonb else jsonb_build_object('session_id', p_session) end)::text
$f$;
-- Сколько строк таблицы видит вошедший (правила RLS, как у Realtime и Storage).
create function pg_temp.sees(p_claims text, p_sql text) returns bigint language plpgsql as $f$
declare n bigint;
begin
  perform set_config('request.jwt.claims', p_claims, true);
  set local role authenticated;
  execute p_sql into n;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return n;
end $f$;

do $$
declare
  a uuid; b uuid; m uuid; adm uuid; sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid(); sm uuid := gen_random_uuid();
  f1 uuid := gen_random_uuid(); f2 uuid := gen_random_uuid(); r uuid; o uuid; n int; n0 int; t text; j jsonb; v_tz text; v_job bigint; x bigint;
begin
  /* ---------- 1. Устройство ---------- */
  j := gimmi_access.selfcheck();
  if not (j->>'reads_sessions')::boolean or not (j->>'reads_factors')::boolean then raise exception 'FAIL проверка не читает таблицы входа: %', j; end if;
  if (j->>'policies')::int <> 8 then raise exception 'FAIL правил gimmi_access_gate %, ожидалось 8', j->>'policies'; end if;
  if (j->>'event_triggers')::int <> 3 then raise exception 'FAIL триггеров событий %, ожидалось 3', j->>'event_triggers'; end if;
  if j->>'pre_request' is distinct from 'gimmi_access.pre_request' or not (j->>'flag')::boolean then
    raise exception 'FAIL проверка не включена: %', j; end if;
  foreach t in array array['anon', 'authenticated', 'service_role'] loop
    if not has_function_privilege(t, 'gimmi_access.pre_request()', 'execute') or not has_schema_privilege(t, 'gimmi_access', 'usage') then
      raise exception 'FAIL роль % не может вызвать проверку — её запросы получили бы отказ', t; end if;
  end loop;
  if has_function_privilege('anon', 'public.gimmi_password_check(text)', 'execute') or has_function_privilege('anon', 'public.gimmi_mfa_reset(text, jsonb)', 'execute')
     or has_function_privilege('authenticated', 'gimmi_access.notify(jsonb)', 'execute') or has_function_privilege('authenticated', 'gimmi_access.selfcheck()', 'execute')
     or has_table_privilege('authenticated', 'gimmi_access.mfa_resets', 'select') or has_table_privilege('anon', 'gimmi_access.password_checks', 'select') then
    raise exception 'FAIL лишние права на служебные функции или таблицы'; end if;
  if (select prosecdef and provolatile = 's' from pg_proc where oid = 'gimmi_access.pre_request()'::regprocedure) is not true then
    raise exception 'FAIL pre_request должна быть security definer и stable (GET идёт в транзакции «только чтение»)'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL deletion_gaps не пуст'; end if;
  raise notice 'ok  устройство: проверка включена, права ролей API на месте, служебное закрыто';

  insert into auth.users (email, encrypted_password) values ('a-acc@test.local', extensions.crypt('старый-пароль-1', extensions.gen_salt('bf', 4))) returning id into a;
  insert into auth.users (email) values ('b-acc@test.local') returning id into b;
  insert into auth.users (email) values ('m-acc@test.local') returning id into m;
  insert into auth.users (email) values ('adm-acc@test.local') returning id into adm;
  insert into public.profiles (id, display_name) values (a, 'А'), (b, 'Б'), (m, 'М'), (adm, 'Поддержка') on conflict (id) do nothing;
  insert into public.hochu_admins (user_id) values (adm) on conflict do nothing;
  insert into auth.sessions (id, user_id, aal, created_at) values (sa, a, 'aal1', now()), (sb, b, 'aal1', now()), (sm, m, 'aal1', now());

  /* ---------- 2. Кого проверка не трогает ---------- */
  if pg_temp.gate('anon', '{"role":"anon","iss":"supabase"}') <> 'ok' or pg_temp.gate('anon', null) <> 'ok' or pg_temp.gate('anon', '') <> 'ok'
     or pg_temp.gate('service_role', '{"role":"service_role","iss":"supabase"}') <> 'ok' then raise exception 'FAIL гость или служебный ключ получили отказ'; end if;
  if pg_temp.gate('authenticated', 'это не json authenticated') <> 'ok' then raise exception 'FAIL неразборчивый ключ кладёт запрос'; end if;
  if pg_temp.gate('authenticated', '{"role":"authenticated","sub":"не-uuid","session_id":"мусор"}') <> 'ok' then raise exception 'FAIL ключ с мусором кладёт запрос'; end if;
  if pg_temp.gate('authenticated', pg_temp.claims(a, null)) <> 'ok' then raise exception 'FAIL ключ без номера сеанса получил отказ'; end if;
  raise notice 'ok  гость, служебный ключ, пустой и неразборчивый ключ проходят без отказа';

  /* ---------- 3. 587: закрытый сеанс ---------- */
  if pg_temp.gate('authenticated', pg_temp.claims(a, sa)) <> 'ok' then raise exception 'FAIL живой сеанс без защиты получил отказ'; end if;
  if pg_temp.gate('authenticated', pg_temp.claims(a, gen_random_uuid())) <> 'session_ended' then raise exception 'FAIL ключ несуществующего сеанса принят'; end if;
  delete from auth.sessions where id = sb;  -- так «Выйти» и смена пароля закрывают сеанс
  if pg_temp.gate('authenticated', pg_temp.claims(b, sb)) <> 'session_ended' then raise exception 'FAIL после выхода прежний ключ принят'; end if;
  if pg_temp.gate('authenticated', pg_temp.claims(b, sb), '/rpc/gimi_mfa_status_v144') <> 'session_ended' then raise exception 'FAIL у закрытого сеанса нет исключений'; end if;
  update auth.sessions set not_after = now() - interval '1 minute' where id = sa;
  if pg_temp.gate('authenticated', pg_temp.claims(a, sa)) <> 'session_ended' then raise exception 'FAIL сеанс с истёкшим сроком принят'; end if;
  update auth.sessions set not_after = now() + interval '1 hour' where id = sa;
  if pg_temp.gate('authenticated', pg_temp.claims(a, sa)) <> 'ok' then raise exception 'FAIL сеанс с будущим сроком получил отказ'; end if;
  update auth.sessions set not_after = null where id = sa;
  insert into auth.sessions (id, user_id, aal, created_at) values (sb, b, 'aal1', now());
  raise notice 'ok  587: закрытый и просроченный сеанс — «Сеанс завершён», живой работает';

  /* ---------- 4. 567: второй код ---------- */
  insert into auth.mfa_factors (id, user_id, factor_type, status, created_at) values (gen_random_uuid(), b, 'totp', 'unverified', now());
  if pg_temp.gate('authenticated', pg_temp.claims(b, sb)) <> 'ok' then raise exception 'FAIL неподтверждённое приложение считается защитой'; end if;
  insert into auth.mfa_factors (id, user_id, factor_type, status, created_at) values (f1, m, 'totp', 'verified', now());
  if pg_temp.gate('authenticated', pg_temp.claims(m, sm)) <> 'mfa_required' then raise exception 'FAIL вход без кода при включённой защите принят'; end if;
  if pg_temp.gate('authenticated', pg_temp.claims(m, null)) <> 'mfa_required' then raise exception 'FAIL ключ без сеанса обходит второй код'; end if;
  foreach t in array array['/rpc/gimi_mfa_status_v144', '/rpc/gimmi_consent_status_v157', '/rpc/gimmi_consent_accept_v157', '/rpc/gimmi_consent_seen'] loop
    if pg_temp.gate('authenticated', pg_temp.claims(m, sm), t) <> 'ok' then raise exception 'FAIL исключение % не работает', t; end if;
  end loop;
  foreach t in array array['/messages', '/notifications', '/requests', '/rpc/gimmi_account_snapshot', '/rpc/gimmi_batch', '/rpc/gimi_mfa_status_v144x', '/'] loop
    if pg_temp.gate('authenticated', pg_temp.claims(m, sm), t) <> 'mfa_required' then raise exception 'FAIL без кода открыт путь %', t; end if;
  end loop;
  if pg_temp.gate('authenticated', pg_temp.claims(m, sm, 'aal2')) <> 'ok' then raise exception 'FAIL вход с кодом получил отказ'; end if;
  if pg_temp.gate('authenticated', pg_temp.claims(a, sa)) <> 'ok' then raise exception 'FAIL у человека без защиты что-то изменилось'; end if;
  raise notice 'ok  567: без кода — отказ на всё, кроме состояния защиты и принятия документов; с кодом и без защиты — работает';

  /* ---------- 5. Файлы и живые обновления: то же условие правилом RLS ---------- */
  perform set_config('request.jwt.claims', pg_temp.claims(m, sm, 'aal2'), true);
  insert into public.requests (buyer_id, title, description, category, city, budget) values (m, 'Проверка доступа', 'Описание желания для проверки', 'Электроника', 'Екатеринбург', 1000) returning id into r;
  perform set_config('request.jwt.claims', pg_temp.claims(a, sa), true);
  insert into public.offers (request_id, seller_id, price, description) values (r, a, 900, 'Предложение А') returning id into o;
  insert into public.messages (offer_id, sender_id, body) values (o, a, 'Здравствуйте');
  perform set_config('request.jwt.claims', '', true);
  insert into public.notifications (recipient_id, title, body) values (m, 'Проверка', 'Текст');
  insert into storage.objects (bucket_id, name, owner) values ('hochu-avatars', m || '/a.png', m);
  if pg_temp.sees(pg_temp.claims(m, sm, 'aal2'), 'select count(*) from public.messages') <> 1
     or pg_temp.sees(pg_temp.claims(m, sm, 'aal2'), 'select count(*) from public.notifications') < 1
     or pg_temp.sees(pg_temp.claims(m, sm, 'aal2'), 'select count(*) from public.offers') <> 1
     or pg_temp.sees(pg_temp.claims(m, sm, 'aal2'), format('select count(*) from storage.objects where name = %L', m || '/a.png')) <> 1 then
    raise exception 'FAIL с кодом человек не видит своих сообщений, уведомлений, предложений или файла'; end if;
  foreach t in array array['public.messages', 'public.notifications', 'public.offers', 'public.deals', 'public.requests', 'storage.objects',
                           'public.hochu_direct_messages_v237', 'public.hochu_direct_chats_v237'] loop
    if pg_temp.sees(pg_temp.claims(m, sm), 'select count(*) from ' || t) <> 0 then raise exception 'FAIL без кода видны строки %', t; end if;
  end loop;
  delete from auth.sessions where id = sm;
  if pg_temp.sees(pg_temp.claims(m, sm, 'aal2'), 'select count(*) from public.messages') <> 0
     or pg_temp.sees(pg_temp.claims(m, sm, 'aal2'), 'select count(*) from storage.objects') <> 0 then raise exception 'FAIL закрытый сеанс видит сообщения или файлы'; end if;
  insert into auth.sessions (id, user_id, aal, created_at) values (sm, m, 'aal2', now());
  -- Гость читает открытые желания как раньше.
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon;
  select count(*) into n from public.requests where id = r; reset role;
  if n <> 1 then raise exception 'FAIL гость перестал видеть открытое желание'; end if;
  begin  -- запись без кода тоже закрыта
    perform set_config('request.jwt.claims', pg_temp.claims(m, sm), true); set local role authenticated;
    insert into public.messages (offer_id, sender_id, body) values (o, m, 'без кода');
    reset role; raise exception 'FAIL без кода принято сообщение';
  exception when insufficient_privilege then reset role;
  end;
  raise notice 'ok  файлы и живые обновления: без кода и с закрытым сеансом строк нет, с кодом есть; гость читает как раньше';

  /* ---------- 6. Выключатель ---------- */
  update gimmi_v156_private.flags set enabled = false where key = 'auth_gate';
  if pg_temp.gate('authenticated', pg_temp.claims(m, sm)) <> 'ok' or pg_temp.gate('authenticated', pg_temp.claims(b, gen_random_uuid())) <> 'ok'
     or pg_temp.sees(pg_temp.claims(m, sm), 'select count(*) from public.messages') <> 1 then raise exception 'FAIL выключатель auth_gate не выключает проверку'; end if;
  update gimmi_v156_private.flags set enabled = true where key = 'auth_gate';
  raise notice 'ok  выключатель auth_gate: выключен — пропускает всех, включён — проверяет';

  /* ---------- 7. 575: уведомления о событиях ---------- */
  perform gimmi_outbox.drain();
  select count(*) into n from public.notifications where recipient_id = m and title = 'Безопасность: включён вход с кодом';
  if n <> 1 then raise exception 'FAIL включение защиты: уведомлений %, ожидалось 1', n; end if;
  select count(*) into n0 from public.notifications where recipient_id = a;
  update auth.users set last_sign_in_at = now(), raw_user_meta_data = '{"name":"Анна"}', updated_at = now() where id = a;  -- вход и правка профиля
  update public.profiles set display_name = 'Анна' where id = a;
  perform gimmi_outbox.drain();
  if (select count(*) from public.notifications where recipient_id = a) <> n0 then raise exception 'FAIL обычный вход или правка профиля дали уведомление'; end if;
  -- Тихие часы включены и сейчас «ночь»: обычное уведомление ждёт утра, о безопасности — нет.
  select name into v_tz from pg_timezone_names where name ~ '^Etc/GMT[+-]\d+$'
    and (extract(hour from now() at time zone name) >= 23 or extract(hour from now() at time zone name) < 7) limit 1;
  insert into gimmi_push.prefs (user_id, tz, quiet) values (a, v_tz, true);
  insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth) values (a, 'https://push.example.test/' || a, repeat('k', 40), repeat('s', 16));
  insert into public.notifications (recipient_id, title, body) values (a, 'Обычное событие', 'Текст');
  if (select count(*) from gimmi_push.held where user_id = a) <> 1 then raise exception 'FAIL обычное уведомление ночью не отложено — проверка тихих часов не работает'; end if;
  update auth.users set encrypted_password = extensions.crypt('новый-пароль-22', extensions.gen_salt('bf', 4)) where id = a;
  select count(*) into n from gimmi_ops_v151.jobs where kind = 'outbox:account' and payload->>'user' = a::text and status = 'pending';
  if n <> 1 then raise exception 'FAIL смена пароля: заданий %, ожидалось 1 (уведомление — заданием, не в транзакции входа)', n; end if;
  if (select count(*) from public.notifications where recipient_id = a and title like 'Безопасность:%') <> 0 then raise exception 'FAIL уведомление записано в транзакции смены пароля'; end if;
  perform gimmi_outbox.drain();
  select count(*) into n from public.notifications where recipient_id = a and title = 'Безопасность: пароль изменён' and body like '%Вернуть доступ%';
  if n <> 1 then raise exception 'FAIL смена пароля: уведомлений %, ожидалось 1', n; end if;
  if (select count(*) from gimmi_push.held where user_id = a) <> 1 then raise exception 'FAIL уведомление о пароле отложено до утра (тихие часы)'; end if;
  update auth.users set email_change = 'a-new@test.local' where id = a;
  perform gimmi_outbox.drain();
  select count(*) into n from public.notifications where recipient_id = a and title = 'Безопасность: запрошена смена почты' and body like '%a***@test.local%' and body not like '%a-new@%';
  if n <> 1 then raise exception 'FAIL запрос смены почты: уведомлений %, ожидалось 1 с адресом, скрытым звёздочками', n; end if;
  update auth.users set email = 'a-new@test.local', email_change = '' where id = a;
  perform gimmi_outbox.drain();
  select count(*) into n from public.notifications where recipient_id = a and title = 'Безопасность: почта изменена';
  if n <> 1 then raise exception 'FAIL смена почты: уведомлений %, ожидалось 1', n; end if;
  if (select count(*) from public.notifications where recipient_id = a and title like 'Безопасность:%') <> 3 then raise exception 'FAIL лишние уведомления о безопасности'; end if;
  -- Второе приложение, удаление одного, отключение защиты.
  insert into auth.mfa_factors (id, user_id, factor_type, status, created_at) values (f2, m, 'totp', 'unverified', now());
  update auth.mfa_factors set status = 'verified' where id = f2;
  perform gimmi_outbox.drain();
  delete from auth.mfa_factors where id = f2;
  perform gimmi_outbox.drain();
  delete from auth.mfa_factors where id = f1;
  perform gimmi_outbox.drain();
  select string_agg(title, ' | ' order by created_at, title) into t from public.notifications where recipient_id = m and title like 'Безопасность:%';
  if (select count(*) from public.notifications where recipient_id = m and title like 'Безопасность:%') <> 4
     or t not like '%добавлено устройство%' or t not like '%удалено устройство%' or t not like '%вход с кодом отключён%' then
    raise exception 'FAIL события второго кода: %', t; end if;
  -- Добавленный способ входа (первый, при регистрации, не считается).
  insert into auth.identities (id, user_id, provider, provider_id) values (gen_random_uuid(), b, 'email', 'b1');
  insert into auth.identities (id, user_id, provider, provider_id) values (gen_random_uuid(), b, 'google', 'b2');
  perform gimmi_outbox.drain();
  if (select count(*) from public.notifications where recipient_id = b and title = 'Безопасность: добавлен способ входа' and body like '%google%') <> 1 then
    raise exception 'FAIL добавленный способ входа не дал уведомления'; end if;
  raise notice 'ok  575: пароль, почта, вход с кодом, способ входа — по одному уведомлению заданием; вход и профиль — ни одного; тихие часы не задерживают';

  /* ---------- 8. 574: проверка текущего пароля ---------- */
  perform set_config('request.jwt.claims', pg_temp.claims(a, sa), true);
  if public.gimmi_password_check('неверный') or not public.gimmi_password_check('новый-пароль-22') or public.gimmi_password_check('старый-пароль-1') then
    raise exception 'FAIL проверка текущего пароля ошибается'; end if;
  perform set_config('request.jwt.claims', pg_temp.claims(b, sb), true);
  if public.gimmi_password_check('любой') then raise exception 'FAIL аккаунт без пароля прошёл проверку'; end if;
  perform set_config('request.jwt.claims', pg_temp.claims(a, sa), true);
  for i in 1..3 loop perform public.gimmi_password_check('перебор-' || i); end loop;
  begin
    perform public.gimmi_password_check('новый-пароль-22');
    raise exception 'FAIL после пяти неверных попыток проверка не остановлена';
  exception when raise_exception then
    if sqlerrm not like 'Слишком много попыток%' then raise; end if;
  end;
  perform set_config('request.jwt.claims', '', true);
  begin
    perform public.gimmi_password_check('x'); raise exception 'FAIL проверка пароля без входа';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok  574: текущий пароль проверяется, после пяти неверных попыток — пауза';

  /* ---------- 9. 593: снятие защиты через поддержку — через 72 часа ---------- */
  insert into auth.mfa_factors (id, user_id, factor_type, status, created_at) values (f1, m, 'totp', 'verified', now()), (f2, m, 'totp', 'verified', now());
  perform gimmi_outbox.drain();
  perform set_config('request.jwt.claims', pg_temp.claims(a, sa), true);
  begin
    perform public.gimmi_mfa_reset('request', jsonb_build_object('user', m)); raise exception 'FAIL обычный человек попросил снять чужую защиту';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', pg_temp.claims(adm, null), true);
  begin
    perform public.gimmi_mfa_reset('request', jsonb_build_object('user', m, 'note', 'модератор')); raise exception 'FAIL модератор попросил снять чужую защиту';
  exception when insufficient_privilege then
    if sqlerrm not like '%только владелец площадки%' then raise; end if;
  end;
  if jsonb_array_length(public.gimmi_mfa_reset('list')) <> 0 then raise exception 'FAIL отказанная просьба записана'; end if;
  insert into public.hochu_owners (user_id) values (adm) on conflict do nothing; -- дальше adm — владелец площадки
  begin
    perform public.gimmi_mfa_reset('request', jsonb_build_object('user', b)); raise exception 'FAIL просьба для аккаунта без защиты принята';
  exception when invalid_parameter_value then null;
  end;
  j := public.gimmi_mfa_reset('request', jsonb_build_object('user', m, 'note', 'обращение №1'));
  if not (j->>'changed')::boolean or (j->>'due_at')::timestamptz not between now() + interval '71 hours 59 minutes' and now() + interval '72 hours 1 minute' then
    raise exception 'FAIL срок снятия защиты не 72 часа: %', j; end if;
  if (public.gimmi_mfa_reset('request', jsonb_build_object('user', m))->>'changed')::boolean then raise exception 'FAIL вторая просьба создала второй срок'; end if;
  if jsonb_array_length(public.gimmi_mfa_reset('list')) <> 1 then raise exception 'FAIL поддержка не видит открытую просьбу'; end if;
  perform gimmi_outbox.drain();
  if (select count(*) from public.notifications where recipient_id = m and title = 'Безопасность: попросили снять вход с кодом' and body like '%Отменить%') <> 1 then
    raise exception 'FAIL о просьбе снять защиту хозяин не узнал'; end if;
  -- Поддержка видит, что недавно меняли в аккаунте (названия и даты), сам человек такого списка не получает.
  j := public.gimmi_mfa_reset('state', jsonb_build_object('user', m));
  if not (j->>'pending')::boolean or not exists (select 1 from jsonb_array_elements(j->'recent') e where e->>'title' = 'попросили снять вход с кодом')
     or exists (select 1 from jsonb_array_elements(j->'recent') e where e ? 'body' or e->>'title' like 'Безопасность%') then
    raise exception 'FAIL поддержка не видит недавние события аккаунта: %', j; end if;
  select id into v_job from gimmi_ops_v151.jobs where kind = 'access:mfa_reset' and status = 'pending' order by id desc limit 1;
  if v_job is null or (select run_at from gimmi_ops_v151.jobs where id = v_job) < now() + interval '71 hours' then raise exception 'FAIL задание снятия защиты не отложено на 72 часа'; end if;
  perform gimmi_ops_v151.run_job(v_job, now());  -- раньше срока: ничего не снимается
  if (select count(*) from auth.mfa_factors where user_id = m and status = 'verified') <> 2 then raise exception 'FAIL защита снята раньше срока'; end if;
  -- Хозяин отменяет: без кода нельзя, с кодом можно.
  perform set_config('request.jwt.claims', pg_temp.claims(m, sm), true);
  begin
    perform public.gimmi_mfa_reset('cancel'); raise exception 'FAIL просьбу отменили без кода';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', pg_temp.claims(m, sm, 'aal2'), true);
  if not (public.gimmi_mfa_reset('state')->>'pending')::boolean or public.gimmi_mfa_reset('state') ? 'recent' then raise exception 'FAIL хозяин не видит просьбу'; end if;
  if not (public.gimmi_mfa_reset('cancel')->>'changed')::boolean or (public.gimmi_mfa_reset('state')->>'pending')::boolean then raise exception 'FAIL отмена не сработала'; end if;
  update gimmi_access.mfa_resets set due_at = now() - interval '1 minute' where user_id = m;
  for x in select id from gimmi_ops_v151.jobs where kind = 'access:mfa_reset' and status = 'pending' loop perform gimmi_ops_v151.run_job(x, now()); end loop;
  if (select count(*) from auth.mfa_factors where user_id = m and status = 'verified') <> 2 then raise exception 'FAIL отменённая просьба сняла защиту'; end if;
  -- Новая просьба, срок прошёл, никто не отменил: защита снята, хозяину — уведомление.
  perform set_config('request.jwt.claims', pg_temp.claims(adm, null), true);
  perform public.gimmi_mfa_reset('request', jsonb_build_object('user', m));
  update gimmi_access.mfa_resets set due_at = now() - interval '1 minute' where user_id = m and cancelled_at is null;
  perform set_config('request.jwt.claims', '', true);
  for x in select id from gimmi_ops_v151.jobs where kind = 'access:mfa_reset' and status = 'pending' loop perform gimmi_ops_v151.run_job(x, now()); end loop;
  if exists (select 1 from auth.mfa_factors where user_id = m) or (select done_at from gimmi_access.mfa_resets where user_id = m and cancelled_at is null) is null then
    raise exception 'FAIL после срока защита не снята'; end if;
  select count(*) into n0 from public.notifications where recipient_id = m and title = 'Безопасность: вход с кодом отключён';
  perform gimmi_outbox.drain();
  if (select count(*) from public.notifications where recipient_id = m and title = 'Безопасность: вход с кодом отключён') <> n0 + 1 then
    raise exception 'FAIL о снятой защите хозяин не узнал'; end if;
  if pg_temp.gate('authenticated', pg_temp.claims(m, sm)) <> 'ok' then raise exception 'FAIL после снятия защиты вход по паролю не работает'; end if;
  raise notice 'ok  593: снять защиту просит только владелец площадки; срок 72 часа; хозяин отменяет с кодом; без отмены — снята с уведомлением';
  raise notice 'ok access_v164';
end $$;
rollback;
