-- Аудит 643–741, п. 673: отклонённое желание исправляет только автор и только с повторной проверкой; до решения его не видит никто другой.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d <база> -f supabase/tests/wish_resubmit_test.sql
\set QUIET on
begin;
create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8673-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
create function pg_temp.as_admin() returns void language plpgsql as $$ begin
  perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;
-- Правка желания n от имени вошедшего; ответ — «ok» или точный текст отказа.
create function pg_temp.edit(n integer, p_title text, p_text text) returns text language plpgsql as $$ declare v bigint; begin
  select revision into v from public.requests where id = pg_temp.u(n);
  perform public.hochu_request_edit_v240(pg_temp.u(n), coalesce(v, 0), p_title, p_text, 'Кошки', 'Пермь', 1000, '{}');
  return 'ok';
exception when others then return sqlerrm; end $$;
create function pg_temp.mine(n integer) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.gimmi_safety_v151('mine')) x where x->>'target_id' = pg_temp.u(n)::text $$;
create function pg_temp.want(p_ok boolean, p_what text, p_got text default '') returns void language plpgsql as $$ begin
  if p_ok is not true then raise exception 'FAIL п. 673: % — %', p_what, p_got; end if; end $$;
-- Что в базе о желании: отказ не должен ничего изменить.
create function pg_temp.snap(n integer) returns text language sql security definer as $$
  select md5(to_jsonb(r)::text || coalesce(to_jsonb(q)::text, '')) from public.requests r left join gimmi_v151_safety.queue q on q.request_id = r.id where r.id = pg_temp.u(n) $$;
set session_replication_role = replica;
insert into auth.users (id, email) select pg_temp.u(n), 't673-' || n || '@example.invalid' from generate_series(1, 4) n;
insert into public.profiles (id, display_name, city) select pg_temp.u(n), 'Тест ' || n, 'Пермь' from generate_series(1, 4) n on conflict (id) do nothing;
insert into public.hochu_admins (user_id) values (pg_temp.u(4));
-- 1 — автор, 2 — посторонний продавец, 3 — автор, которого остановили, 4 — модератор.
insert into public.requests (id, buyer_id, title, description, category, city, budget, status, is_hidden, expires_at)
  select pg_temp.u(100 + n), pg_temp.u(case when n = 9 then 3 else 1 end), 'Котёнок к празднику ' || n, 'В подарок ребёнку', 'Кошки', 'Пермь', 1000,
         case when n = 8 then 'closed' else 'open' end, n = 10, now() + interval '20 days' from generate_series(1, 10) n;
set session_replication_role = origin;
do $$ declare v jsonb; v_was text; t text; n int; begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(4), 'role', 'authenticated')::text, true);
  for n in 1..9 loop perform gimmi_moderation.apply('request', pg_temp.u(100 + n), true, 'forbidden', 'Животное как подарок размещать нельзя'); end loop;
  update gimmi_v151_safety.queue set decided_at = now() - interval '1 hour' where user_id in (pg_temp.u(1), pg_temp.u(3));

  -- Автор видит причину, пункт правил и что желание можно исправить.
  perform pg_temp.as_user(1); v := pg_temp.mine(101);
  perform pg_temp.want(v->>'status' = 'rejected' and (v->>'can_fix')::boolean and v->'rule'->>'url' = 'prohibited.html' and v->'rule'->>'title' like '%раздел 2%', 'автор: можно исправить, пункт правил назван', v::text);
  perform pg_temp.want(not (pg_temp.mine(108)->>'can_fix')::boolean, 'закрытое желание исправить нельзя', pg_temp.mine(108)::text);

  -- Отказы: посторонний, остановленный автор, без изменений, закрытое, скрытое не решением о публикации.
  perform pg_temp.as_admin(); v_was := pg_temp.snap(101); perform pg_temp.as_user(2);
  begin perform public.hochu_request_edit_v240(pg_temp.u(101), 0, 'Чужая правка', 'Текст', 'Кошки', 'Пермь', 1000, '{}'); t := 'ok'; exception when others then t := sqlerrm; end;
  perform pg_temp.as_admin(); perform pg_temp.want(t = 'Можно изменить только своё желание' and pg_temp.snap(101) = v_was, 'посторонний не исправит', t);
  perform pg_temp.as_user(2); update public.requests set title = 'Чужая правка мимо функции' where id = pg_temp.u(101);
  perform pg_temp.as_admin(); perform pg_temp.want(pg_temp.snap(101) = v_was, 'посторонний не исправит и прямой записью');
  insert into public.hochu_suspensions (user_id, reason) values (pg_temp.u(3), 'Проверка'); v_was := pg_temp.snap(109); perform pg_temp.as_user(3);
  t := pg_temp.edit(109, 'Ищу котёнка в дом', 'Есть опыт ухода');
  perform pg_temp.as_admin(); perform pg_temp.want(t = 'Требуется активный аккаунт' and pg_temp.snap(109) = v_was, 'остановленный автор не исправит', t);
  v_was := pg_temp.snap(101); perform pg_temp.as_user(1); t := pg_temp.edit(101, 'Котёнок к празднику 1', 'В подарок ребёнку');
  perform pg_temp.as_admin(); perform pg_temp.want(t = 'Желание скрыто модератором. Измени его, чтобы отправить на проверку' and pg_temp.snap(101) = v_was, 'без изменений на проверку не уходит', t);
  v_was := pg_temp.snap(108); perform pg_temp.as_user(1); t := pg_temp.edit(108, 'Ищу котёнка в дом', 'Есть опыт ухода');
  perform pg_temp.as_admin(); perform pg_temp.want(t = 'Нельзя редактировать закрытое желание или желание с выбранным продавцом' and pg_temp.snap(108) = v_was, 'закрытое не исправить', t);
  v_was := pg_temp.snap(110); perform pg_temp.as_user(1); t := pg_temp.edit(110, 'Ищу котёнка в дом', 'Есть опыт ухода');
  perform pg_temp.as_admin(); perform pg_temp.want(t = 'Нельзя редактировать закрытое желание или желание с выбранным продавцом' and pg_temp.snap(110) = v_was, 'скрытое без решения модератора — прежний запрет', t);

  -- Исправил: желание скрыто и ждёт решения, продавец его не видит.
  perform pg_temp.as_user(1); t := pg_temp.edit(101, 'Ищу котёнка в дом', 'Есть опыт ухода, квартира с сетками');
  perform pg_temp.want(t = 'ok', 'автор исправил', t); v := pg_temp.mine(101);
  perform pg_temp.want(v->>'status' = 'pending' and (v->>'resent')::boolean and not (v->>'can_fix')::boolean, 'после правки — на проверке', v::text);
  perform pg_temp.want((select is_hidden from public.requests where id = pg_temp.u(101)), 'после правки желание остаётся скрытым');
  t := pg_temp.edit(101, 'Ищу котёнка в семью', 'Есть опыт ухода, квартира с сетками');
  perform pg_temp.want(t = 'ok', 'пока ждёт решения, текст можно поправить ещё', t);
  perform pg_temp.as_user(2);
  perform pg_temp.want(not exists (select 1 from public.requests where id = pg_temp.u(101)), 'до решения желание видно другим');
  perform pg_temp.want(not (public.gimi_catalog_v138('{"terms":["котёнка"]}'::jsonb, 0)::text like '%' || pg_temp.u(101) || '%'), 'до решения желание есть в каталоге');

  -- Модератор видит, что отклонил, что прислали и прошлую причину; вернул — желание снова у всех.
  perform pg_temp.as_admin(); perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(4), 'role', 'authenticated')::text, true);
  select x into v from jsonb_array_elements(public.gimmi_safety_admin_v151('queue', '{"filter":"listings"}')) x where x->>'target_id' = pg_temp.u(101)::text;
  perform pg_temp.want(v->'fixed'->>'was' like 'Котёнок к празднику 1%Кошки · Пермь' and v->'fixed'->>'now' like 'Ищу котёнка в семью%' and (v->'fixed'->>'times')::int = 1
    and v->>'reason' = 'Животное как подарок размещать нельзя', 'модератор видит было, стало и прошлое решение', v::text);
  perform public.gimmi_safety_admin_v151('decide', jsonb_build_object('id', v->'id', 'decision', 'approve'));
  perform pg_temp.as_user(2);
  perform pg_temp.want(exists (select 1 from public.requests where id = pg_temp.u(101) and title = 'Ищу котёнка в семью'), 'после одобрения желание вернулось в каталог');

  -- Предел за сутки: 5 отправок на человека (одна уже была).
  perform pg_temp.as_user(1);
  for n in 2..5 loop t := pg_temp.edit(100 + n, 'Ищу котёнка в дом ' || n, 'Есть опыт ухода'); perform pg_temp.want(t = 'ok', 'отправка ' || n, t); end loop;
  perform pg_temp.as_admin(); v_was := pg_temp.snap(106); perform pg_temp.as_user(1); t := pg_temp.edit(106, 'Ищу котёнка в дом 6', 'Есть опыт ухода');
  perform pg_temp.as_admin();
  perform pg_temp.want(t = 'За сутки на повторную проверку можно отправить не больше 5 исправленных желаний. Попробуй завтра.' and pg_temp.snap(106) = v_was, 'шестая отправка за сутки', t);
  update gimmi_v151_safety.decisions set created_at = now() - interval '25 hours' where actor = pg_temp.u(1) and action = 'resubmit';
  perform pg_temp.as_user(1); t := pg_temp.edit(106, 'Ищу котёнка в дом 6', 'Есть опыт ухода'); perform pg_temp.want(t = 'ok', 'на следующий день снова можно', t);
  perform pg_temp.as_admin();
  raise notice 'ok  п. 673: отклонённое желание исправляет автор, до решения оно скрыто, модератор видит было и стало';
end $$;
rollback;

-- Аудит 119, п. 832: продавцу, который ответил, — одно сообщение о скрытом желании и одно, когда его вернули.
begin;
create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8832-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated', 'aal', 'aal2')::text, true); end $$;
create function pg_temp.told(n integer) returns text language sql as $$
  select coalesce(string_agg(title, ' | ' order by id_no), '') from (select title, row_number() over (order by created_at, ctid) as id_no from public.notifications where recipient_id = pg_temp.u(n)) x $$;
create function pg_temp.want(p_ok boolean, p_what text, p_got text default '') returns void language plpgsql as $$ begin
  if p_ok is not true then raise exception 'FAIL п. 832: % — %', p_what, p_got; end if; end $$;
create function pg_temp.hidden(n integer) returns jsonb language plpgsql as $$ begin perform pg_temp.as_user(n); return public.gimi_states_v121()->'hidden'; end $$;
set local session_replication_role = replica;
insert into auth.users (id, email) select pg_temp.u(n), 't832-' || n || '@example.invalid' from generate_series(1, 5) n;
insert into public.profiles (id, display_name, city) select pg_temp.u(n), 'Тест ' || n, 'Пермь' from generate_series(1, 5) n on conflict (id) do nothing;
insert into public.hochu_admins (user_id) values (pg_temp.u(4));
-- 1 — автор, 2 и 3 — ответившие продавцы (3 — в чёрном списке автора), 4 — модератор, 5 — посторонний.
insert into public.requests (id, buyer_id, title, category, city, budget, expires_at) values (pg_temp.u(100), pg_temp.u(1), 'Кресло-качалка', 'Мебель', 'Пермь', 9000, now() + interval '20 days');
insert into public.offers (id, request_id, seller_id, price, description) select pg_temp.u(200 + n), pg_temp.u(100), pg_temp.u(n), 9000, 'Есть' from generate_series(2, 3) n;
insert into hochu_workspace_private.blocks (owner_id, other_id) values (pg_temp.u(1), pg_temp.u(3));
set local session_replication_role = origin;
do $$ declare q bigint; begin
  -- Автоматическая проверка (решения нет): молчим, в состояниях — «на проверке».
  insert into gimmi_v151_safety.queue (kind, request_id, user_id) values ('request', pg_temp.u(100), pg_temp.u(1)) returning id into q;
  update public.requests set is_hidden = true where id = pg_temp.u(100);
  perform gimmi_ops_v151.enqueue('outbox:requests', jsonb_build_object('t', 'requests', 'op', 'SEEN', 'id', pg_temp.u(100))); perform gimmi_outbox.drain();
  perform pg_temp.want(pg_temp.told(2) = '', 'на проверке продавцу не пишем', pg_temp.told(2));
  perform pg_temp.want(pg_temp.hidden(2) = jsonb_build_array(jsonb_build_object('request_id', pg_temp.u(100), 'title', 'Кресло-качалка', 'category', 'Мебель', 'check', true)), 'на проверке: check', pg_temp.hidden(2)::text);
  -- Отклонил в очереди.
  perform pg_temp.as_user(4); perform public.gimmi_safety_admin_v151('decide', jsonb_build_object('id', q, 'decision', 'reject', 'reason', 'Тайная причина'));
  perform gimmi_outbox.drain(); perform gimmi_outbox.drain();
  perform pg_temp.want(pg_temp.told(2) = 'Желание скрыто модератором', 'отклонил — одно сообщение', pg_temp.told(2));
  perform pg_temp.want(not exists (select 1 from public.notifications where recipient_id = pg_temp.u(2) and (body ~ 'Тайная' or body !~ 'отвечать не нужно')), 'причину не раскрываем');
  perform pg_temp.want((pg_temp.hidden(2)->0->>'check')::boolean is false, 'скрыто решением', pg_temp.hidden(2)::text);
  perform pg_temp.want(pg_temp.told(3) = '' and pg_temp.told(5) = '' and pg_temp.hidden(5) = '[]' and pg_temp.hidden(1) = '[]', 'чёрный список, посторонний и автор', pg_temp.told(3));
  -- Автор исправил и отправил снова: решение ещё не отменено — предложение остаётся в архиве, сообщений нет.
  update gimmi_v151_safety.queue set status = 'pending', resubmitted_at = now(), resubmits = 1 where id = q;
  perform gimmi_ops_v151.enqueue('outbox:requests', jsonb_build_object('t', 'requests', 'op', 'SEEN', 'id', pg_temp.u(100))); perform gimmi_outbox.drain();
  perform pg_temp.want((pg_temp.hidden(2)->0->>'check')::boolean is false and pg_temp.told(2) = 'Желание скрыто модератором', 'исправлено, ждёт решения', pg_temp.told(2));
  perform pg_temp.as_user(4); perform public.gimmi_safety_admin_v151('decide', jsonb_build_object('id', q, 'decision', 'approve')); perform gimmi_outbox.drain();
  perform pg_temp.want(pg_temp.told(2) = 'Желание скрыто модератором | Желание вернули — предложение снова действует' and pg_temp.hidden(2) = '[]', 'вернули — второе сообщение', pg_temp.told(2));
  -- Скрыл и сразу вернул, пока очередь не обработана: писать не о чем. Закрытое желание: тоже.
  perform pg_temp.as_user(4); perform gimmi_moderation.apply('request', pg_temp.u(100), true, 'forbidden', 'x'); perform gimmi_moderation.apply('request', pg_temp.u(100), false, null, null); perform gimmi_outbox.drain();
  perform pg_temp.want((select count(*) from public.notifications where recipient_id = pg_temp.u(2)) = 2, 'скрыл и тут же вернул', pg_temp.told(2));
  perform pg_temp.want(not has_function_privilege('authenticated', 'gimmi_outbox.request_seen(public.requests)', 'execute') and not has_function_privilege('authenticated', 'gimmi_outbox.wish_banned(uuid)', 'execute'), 'права');
  raise notice 'ok  п. 832: продавец узнаёт, что желание скрыли и вернули, по одному сообщению';
end $$;
rollback;
