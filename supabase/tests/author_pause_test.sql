-- ГИММИ, новый аудит, п. 588: желания ограниченного автора — «на паузе», продавец ограничен — «недоступен».
-- Сценарий карточки: ограничить автора — желания нет в каталоге, предложение отклонено с понятным текстом;
-- ограничить продавца — выбрать его нельзя; снять — всё на месте, числа совпадают. Всё в транзакции, откатывается.
-- Запуск: psql -X -q -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/author_pause_test.sql
\set QUIET on
begin;
create function pg_temp.act(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when p_uid is null then '' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true) $$;
-- Что видит человек (или гость) по правилам доступа: число строк желания.
create function pg_temp.sees(p_uid uuid, p_request uuid) returns integer language plpgsql as $$
declare n integer;
begin
  if p_uid is null then perform set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon;
  else perform pg_temp.act(p_uid); set local role authenticated; end if;
  select count(*) into n from public.requests r where r.id = p_request and r.status = 'open';
  reset role;
  return n;
end $$;
-- Отправка предложения продавцом: текст отказа или 'ok'.
create function pg_temp.offer(p_seller uuid, p_request uuid, p_price numeric) returns text language plpgsql as $$
begin
  perform pg_temp.act(p_seller);
  begin
    insert into public.offers (request_id, seller_id, price, description) values (p_request, p_seller, p_price, 'Есть в наличии, новый, с гарантией');
  exception when others then return sqlerrm;
  end;
  return 'ok';
end $$;
create table pg_temp.ids (name text primary key, id uuid not null);

/* Данные: автор b с тремя желаниями (обычное, со сделкой, с истёкшим сроком), продавцы s1, s2, s4 ответили, s3 — нет. */
do $$
declare n text;
begin
  foreach n in array array['b', 'b2', 'c', 's1', 's2', 's3', 's4', 'adm', 'w1', 'w2', 'w3', 'w4', 'w5', 'o11', 'o14', 'o21', 'o42', 'o41', 'd2'] loop
    insert into pg_temp.ids values (n, md5('t588-' || n)::uuid);
  end loop;
  insert into auth.users (id, email, created_at)
  select id, 't588-' || name || '@test.local', now() - interval '120 days' from pg_temp.ids where name in ('b', 'b2', 'c', 's1', 's2', 's3', 's4', 'adm');
  insert into public.profiles (id, display_name, city)
  select id, 'Человек ' || name, 'Екатеринбург' from pg_temp.ids where name in ('b', 'b2', 'c', 's1', 's2', 's3', 's4', 'adm') on conflict (id) do nothing;
  insert into public.hochu_admins (user_id) select id from pg_temp.ids where name = 'adm';
  set local session_replication_role = replica;
  insert into public.requests (id, buyer_id, title, description, category, city, budget, status, valid_for_days, created_at, expires_at, last_confirmed_at)
  select w.id, u.id, x.title, 'Проверка 588', 'Проверка 588', 'Екатеринбург', 9000, x.status, 30, now() - interval '20 days', now() + x.left_, now() - interval '20 days'
    from (values ('w1', 'b', 'Куплю чайник со свистком', 'open', interval '10 days'),
                 ('w2', 'b', 'Куплю утюг дорожный', 'closed', interval '10 days'),
                 ('w3', 'b', 'Куплю тостер старый', 'open', interval '-2 days'),
                 ('w4', 'b2', 'Куплю миксер ручной', 'open', interval '12 days'),
                 ('w5', 'c', 'Куплю блендер походный', 'open', interval '5 days')) x(w, u, title, status, left_)
    join pg_temp.ids w on w.name = x.w join pg_temp.ids u on u.name = x.u;
  insert into public.offers (id, request_id, seller_id, price, description, created_at)
  select o.id, w.id, s.id, x.price, 'Есть в наличии', now() - interval '5 days'
    from (values ('o11', 'w1', 's1', 8000), ('o14', 'w1', 's4', 8500), ('o21', 'w2', 's1', 7000), ('o42', 'w4', 's2', 6000), ('o41', 'w4', 's1', 6500)) x(o, w, s, price)
    join pg_temp.ids o on o.name = x.o join pg_temp.ids w on w.name = x.w join pg_temp.ids s on s.name = x.s;
  insert into public.deals (id, request_id, offer_id, buyer_id, seller_id, status, selected_at, quantity, offer_price, offer_description)
  select d.id, w.id, o.id, b.id, s.id, 'selected', now() - interval '2 days', 1, 7000, 'Есть в наличии'
    from pg_temp.ids d, pg_temp.ids w, pg_temp.ids o, pg_temp.ids b, pg_temp.ids s
   where d.name = 'd2' and w.name = 'w2' and o.name = 'o21' and b.name = 'b' and s.name = 's1';
  insert into public.seller_subscriptions (seller_id, category, city, enabled)
  select id, 'Проверка 588', 'Екатеринбург', true from pg_temp.ids where name = 's3';
  set local session_replication_role = origin;
end $$;

do $$
declare
  b uuid := md5('t588-b')::uuid; b2 uuid := md5('t588-b2')::uuid; c uuid := md5('t588-c')::uuid; adm uuid := md5('t588-adm')::uuid;
  s1 uuid := md5('t588-s1')::uuid; s2 uuid := md5('t588-s2')::uuid; s3 uuid := md5('t588-s3')::uuid; s4 uuid := md5('t588-s4')::uuid;
  w1 uuid := md5('t588-w1')::uuid; w2 uuid := md5('t588-w2')::uuid; w3 uuid := md5('t588-w3')::uuid; w4 uuid := md5('t588-w4')::uuid; w5 uuid := md5('t588-w5')::uuid;
  o42 uuid := md5('t588-o42')::uuid; o41 uuid := md5('t588-o41')::uuid;
  t text; v jsonb; n integer; n0 integer; v_left interval; v_exp timestamptz; r public.requests;
begin
  /* 0. До ограничения: желание видно гостю и постороннему продавцу, счётчик — 2 предложения. */
  if pg_temp.sees(null, w1) <> 1 or pg_temp.sees(s3, w1) <> 1 then raise exception 'FAIL до ограничения желание должно быть в каталоге'; end if;
  perform pg_temp.act(s3);
  select c0.n into n0 from public.gimmi_offer_counts_v158(array[w1]) c0;
  if n0 is distinct from 2 then raise exception 'FAIL счётчик предложений до ограничения: %', n0; end if;

  /* 1. Модератор ограничил автора: желание «на паузе». */
  perform pg_temp.act(adm);
  perform public.gimmi_moderate('user', b, true, 'talk', 'Проверка 588: угрозы в переписке');
  select * into r from public.requests where id = w1;
  select p.expires_left into v_left from gimmi_market.paused_wishes p where p.request_id = w1;
  if r.status <> 'closed' or v_left is null or v_left not between interval '9 days 23 hours' and interval '10 days' then
    raise exception 'FAIL желание не на паузе: статус %, оставалось %', r.status, v_left; end if;
  -- желание со сделкой и желание с истёкшим сроком пауза не трогает
  if (select status from public.requests where id = w2) <> 'closed' or exists (select 1 from gimmi_market.paused_wishes where request_id in (w2, w3))
     or (select status from public.requests where id = w3) <> 'open' then raise exception 'FAIL пауза задела желание со сделкой или с истёкшим сроком'; end if;
  -- в каталоге его нет: ни гостю, ни постороннему продавцу; кто уже ответил и сам автор — видят строку (уже не открытую)
  if pg_temp.sees(null, w1) <> 0 or pg_temp.sees(s3, w1) <> 0 then raise exception 'FAIL желание ограниченного автора осталось в каталоге'; end if;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon;
  select count(*) into n from public.requests q where q.id = w1; reset role;
  if n <> 0 then raise exception 'FAIL гость видит желание на паузе'; end if;
  perform pg_temp.act(s3); set local role authenticated;
  select count(*) into n from public.requests q where q.id = w1; reset role;
  if n <> 0 then raise exception 'FAIL посторонний продавец видит желание на паузе'; end if;
  perform pg_temp.act(s1); set local role authenticated;
  select count(*) into n from public.requests q where q.id = w1; reset role;
  if n <> 1 then raise exception 'FAIL ответивший продавец не видит желание на паузе'; end if;
  perform pg_temp.act(s3);
  if exists (select 1 from public.gimmi_offer_counts_v158(array[w1])) then raise exception 'FAIL счётчик отдаёт желание на паузе'; end if;
  raise notice 'ok  п. 588: автор ограничен — желания нет в каталоге ни гостю, ни постороннему; ответивший его видит; срок запомнен (%)', v_left;

  /* 2. Рассылки: следующая волна приглашений по желанию на паузе никого не зовёт. */
  select count(*) into n0 from public.notifications where request_id = w1;
  perform gimmi_outbox.request_match(q, '{"wave": 2}'::jsonb) from public.requests q where q.id = w1;
  select count(*) into n from public.notifications where request_id = w1;
  if n <> n0 then raise exception 'FAIL по желанию на паузе ушли приглашения: %', n - n0; end if;
  if exists (select 1 from gimmi_outbox.wish_calls where request_id = w1) then raise exception 'FAIL по желанию на паузе записаны приглашения'; end if;

  /* 3. Новое предложение не принимается — с понятным текстом; в базе ничего не меняется. */
  select count(*) into n0 from public.offers where request_id = w1;
  t := pg_temp.offer(s3, w1, 7900);
  if t <> 'Автор желания пока не может отвечать. Предложение не отправлено — попробуй позже.' then raise exception 'FAIL отказ в предложении: %', t; end if;
  select count(*) into n from public.offers where request_id = w1;
  if n <> n0 or exists (select 1 from public.offers where seller_id = s3) then raise exception 'FAIL предложение на желание на паузе записано'; end if;
  if t ~* 'заблок|огранич|наруш|модерат' then raise exception 'FAIL отказ раскрывает причину: %', t; end if;
  raise notice 'ok  п. 588: предложение на желание ограниченного автора отклонено: «%»; в базе без изменений', t;

  /* 4. Кто уже ответил — узнаёт из статусов; идущая сделка — второй стороне уведомление, причина не раскрыта. */
  perform pg_temp.act(s1);
  v := public.gimi_states_v121();
  if not (v->'paused') @> to_jsonb(w1) or jsonb_array_length(v->'paused') <> 1 then raise exception 'FAIL статусы ответившего: %', v->'paused'; end if;
  if (select (e->>'other_off')::boolean from jsonb_array_elements(v->'deals') e where (e->>'request_id')::uuid = w2) is not true then
    raise exception 'FAIL в статусе сделки нет отметки «вторая сторона не может отвечать»: %', v->'deals'; end if;
  perform pg_temp.act(s3);
  v := public.gimi_states_v121();
  if jsonb_array_length(v->'paused') <> 0 then raise exception 'FAIL постороннему отданы желания на паузе: %', v->'paused'; end if;
  select count(*), max(body) into n, t from public.notifications where recipient_id = s1 and title = 'Вторая сторона сделки пока не может отвечать';
  if n <> 1 or t !~ 'Сделка не отменена' or t !~ 'Поддержк' or t ~* 'заблок|огранич|наруш|модерат|угроз' then raise exception 'FAIL уведомление второй стороне сделки: % «%»', n, t; end if;
  -- повторное ограничение (уточнили причину) ничего не дублирует
  perform pg_temp.act(adm);
  perform public.gimmi_moderate('user', b, true, 'talk', 'Проверка 588: угрозы повторились');
  if (select count(*) from public.notifications where recipient_id = s1 and title = 'Вторая сторона сделки пока не может отвечать') <> 1
     or (select count(*) from gimmi_market.paused_wishes) <> 1 then raise exception 'FAIL повторное ограничение задвоило уведомление или паузу'; end if;
  raise notice 'ok  п. 588: ответивший видит паузу в статусах; второй стороне сделки — одно уведомление без причины';

  /* 5. Срок не сгорает: пока желание на паузе, истечение срока его не трогает (даже когда прежний срок прошёл). */
  set local session_replication_role = replica;
  update public.requests set expires_at = now() - interval '1 hour' where id = w1;
  set local session_replication_role = origin;
  perform hochu_lifetime_private.expire_due();
  if (select expired_at from public.requests where id = w1) is not null then raise exception 'FAIL срок желания на паузе сгорел'; end if;

  /* 6. Ограничение сняли: желание само вернулось, срок — сколько оставалось, предложения на месте, числа совпадают. */
  perform pg_temp.act(adm);
  perform public.gimmi_moderate('user', b, false);
  select * into r from public.requests where id = w1;
  if r.status <> 'open' or r.expired_at is not null or r.expires_at not between now() + v_left - interval '1 minute' and now() + v_left + interval '1 minute' then
    raise exception 'FAIL желание не вернулось как было: статус %, срок до % (оставалось %)', r.status, r.expires_at, v_left; end if;
  if exists (select 1 from gimmi_market.paused_wishes) then raise exception 'FAIL отметка паузы осталась'; end if;
  if pg_temp.sees(null, w1) <> 1 or pg_temp.sees(s3, w1) <> 1 then raise exception 'FAIL после снятия желания нет в каталоге'; end if;
  perform pg_temp.act(s3);
  select c0.n into n from public.gimmi_offer_counts_v158(array[w1]) c0;
  if n is distinct from 2 or (select count(*) from public.offers where request_id = w1) <> 2 then raise exception 'FAIL после снятия числа не совпали: счётчик %', n; end if;
  if (select count(*) from public.notifications where recipient_id = s1 and title = 'Вторая сторона сделки снова на связи') <> 1 then
    raise exception 'FAIL второй стороне сделки не сказали, что всё вернулось'; end if;
  perform pg_temp.act(s1);
  v := public.gimi_states_v121();
  if jsonb_array_length(v->'paused') <> 0 or (select (e->>'other_off')::boolean from jsonb_array_elements(v->'deals') e where (e->>'request_id')::uuid = w2) is not false then
    raise exception 'FAIL статусы после снятия: %', v; end if;
  -- то же действие без нарушения: предложение принимается
  t := pg_temp.offer(s3, w1, 7900);
  if t <> 'ok' or (select count(*) from public.offers where request_id = w1 and seller_id = s3) <> 1 then raise exception 'FAIL после снятия предложение не принято: %', t; end if;
  raise notice 'ok  п. 588: ограничение снято — желание в каталоге, срок до % (сколько оставалось), 2 предложения на месте, новое принято', r.expires_at;

  /* 7. Ограничен продавец: покупателю он «недоступен», выбрать нельзя — нейтральный текст, в базе без изменений. */
  perform pg_temp.act(adm);
  perform public.gimmi_moderate('user', s2, true, 'talk', 'Проверка 588: продавец');
  perform pg_temp.act(b2);
  v := public.gimi_states_v121();
  if (select (e->>'seller_off')::boolean from jsonb_array_elements(v->'offers') e where (e->>'offer_id')::uuid = o42) is not true
     or (select (e->>'seller_off')::boolean from jsonb_array_elements(v->'offers') e where (e->>'offer_id')::uuid = o41) is not false then
    raise exception 'FAIL статусы покупателя: отметка «продавец недоступен»: %', v->'offers'; end if;
  begin
    perform public.hochu_select_offer_v8(o42);
    raise exception 'FAIL ограниченного продавца удалось выбрать';
  exception when others then
    if sqlerrm <> 'Продавец сейчас недоступен. Выбери другое предложение.' then raise exception 'FAIL отказ при выборе: %', sqlerrm; end if;
  end;
  if exists (select 1 from public.deals where request_id = w4) or (select status from public.requests where id = w4) <> 'open' then
    raise exception 'FAIL отказ в выборе изменил базу'; end if;
  -- то же действие с доступным продавцом проходит
  perform public.hochu_select_offer_v8(o41);
  if (select count(*) from public.deals where request_id = w4 and offer_id = o41 and seller_id = s1) <> 1 then raise exception 'FAIL доступного продавца выбрать не удалось'; end if;
  raise notice 'ok  п. 588: ограниченный продавец — «недоступен» в статусах, выбор отклонён нейтральным текстом, другого выбрать можно';

  /* 8. Перенос старых случаев: автор ограничен ещё до миграции (записью в таблицу) — предложения не принимаются сразу,
        а шаг миграции ставит его желания на паузу молча. */
  insert into public.hochu_suspensions (user_id, reason, rule) values (c, 'Проверка 588: старый случай', 'talk');
  t := pg_temp.offer(s4, w5, 5000);
  if t <> 'Автор желания пока не может отвечать. Предложение не отправлено — попробуй позже.' then raise exception 'FAIL предложение автору, ограниченному до миграции: %', t; end if;
  select count(*) into n0 from public.notifications;
  perform gimmi_market.pause_author(s.user_id, false) from public.hochu_suspensions s order by s.user_id;
  if (select status from public.requests where id = w5) <> 'closed' or not exists (select 1 from gimmi_market.paused_wishes where request_id = w5)
     or (select count(*) from public.notifications) <> n0 then raise exception 'FAIL перенос старых случаев'; end if;
  -- желание удалили — отметка паузы уходит вместе с ним (внешний ключ с каскадом)
  if not exists (select 1 from pg_constraint k where k.conrelid = 'gimmi_market.paused_wishes'::regclass and k.contype = 'f'
                    and k.confrelid = 'public.requests'::regclass and k.confdeltype = 'c') then
    raise exception 'FAIL отметка паузы не привязана к желанию'; end if;

  /* 8а. Волны приглашений (п. 549), пришедшиеся на паузу, после возврата продолжаются; повторов нет.
         По w5 первая волна прошла до паузы (позвали s4), вторая выпала на паузу и никого не позвала. */
  insert into gimmi_outbox.wish_calls (request_id, seller_id, wave, pro, called_at) values (w5, s4, 1, false, now() - interval '2 hours');
  perform gimmi_outbox.request_match(q, '{"wave": 2}'::jsonb) from public.requests q where q.id = w5;
  if exists (select 1 from gimmi_outbox.wish_calls where request_id = w5 and wave = 2) then raise exception 'FAIL волна прошла по желанию на паузе'; end if;
  delete from public.hochu_suspensions where user_id = c;
  perform gimmi_market.resume_author(c, false);
  select count(*) into n from gimmi_ops_v151.jobs j where j.kind = 'outbox:requests' and j.status = 'pending' and j.dedupe_key = 'wish-wave:' || w5 || ':2';
  if n <> 1 then raise exception 'FAIL после возврата следующая волна не поставлена: %', n; end if;
  -- по желанию w1 на него уже ответили — волна не нужна и не ставится
  if exists (select 1 from gimmi_ops_v151.jobs j where j.dedupe_key like 'wish-wave:' || w1 || ':%') then raise exception 'FAIL волна поставлена по желанию с ответами'; end if;
  perform gimmi_outbox.run(j.payload) from gimmi_ops_v151.jobs j where j.kind = 'outbox:requests' and j.dedupe_key = 'wish-wave:' || w5 || ':2';
  perform gimmi_outbox.run(j.payload) from gimmi_ops_v151.jobs j where j.kind = 'outbox:requests' and j.dedupe_key = 'wish-wave:' || w5 || ':2';
  select count(*) into n from public.notifications x where x.request_id = w5 and x.recipient_id = s3 and x.title = 'Подходящая заявка';
  if n <> 1 or (select count(*) from gimmi_outbox.wish_calls where request_id = w5 and seller_id = s3) <> 1
     or (select count(*) from public.notifications x where x.request_id = w5 and x.recipient_id = s4 and x.title = 'Подходящая заявка') <> 0 then
    raise exception 'FAIL волна после возврата: уведомлений s3 = % (ждали 1), s4 повторно звать нельзя', n; end if;
  raise notice 'ok  п. 588: волна приглашений, выпавшая на паузу, после возврата дошла до продавца один раз; уже позванного не звали снова';
  -- обратно: дальше проверяется перенос для ограниченного автора
  insert into public.hochu_suspensions (user_id, reason, rule) values (c, 'Проверка 588: старый случай', 'talk');
  perform gimmi_market.pause_author(c, false);

  /* 9. Права: служебное с сайта не вызвать и не прочитать. */
  if has_function_privilege('authenticated', 'gimmi_market.pause_author(uuid, boolean)', 'execute') or has_function_privilege('anon', 'gimmi_market.pause_author(uuid, boolean)', 'execute')
     or has_function_privilege('authenticated', 'gimmi_market.resume_author(uuid, boolean)', 'execute') or has_function_privilege('anon', 'gimmi_market.resume_author(uuid, boolean)', 'execute')
     or has_table_privilege('authenticated', 'gimmi_market.paused_wishes', 'select') or has_table_privilege('anon', 'gimmi_market.paused_wishes', 'select')
     or not (select relrowsecurity from pg_class where oid = 'gimmi_market.paused_wishes'::regclass) then
    raise exception 'FAIL служебные функции или отметки паузы доступны с сайта'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL столбец с id пользователя вне удаления аккаунта'; end if;
  raise notice 'ok  п. 588: ограниченные до миграции — тоже на паузе (молча); отметка уходит вместе с желанием; служебное закрыто от сайта';
end $$;

rollback;
