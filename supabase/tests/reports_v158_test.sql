-- ГИММИ 158 (AUDIT-035, AUDIT-086): жалоба из переписки и «Скрыть и закрыть жалобу».
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/reports_v158_test.sql
\set QUIET on
begin;
do $$
declare b uuid; s uuid; x uuid; adm uuid; r uuid; o uuid; m uuid; ch uuid; dm uuid; rep uuid; ok boolean; v record;
begin
  insert into auth.users (email) values ('b-r158@test.local') returning id into b;
  insert into auth.users (email) values ('s-r158@test.local') returning id into s;
  insert into auth.users (email) values ('x-r158@test.local') returning id into x;
  insert into auth.users (email) values ('a-r158@test.local') returning id into adm;
  insert into public.profiles (id, display_name, city) values (b, 'Покупатель', 'Москва'), (s, 'Продавец', 'Москва'), (x, 'Чужой', 'Москва'), (adm, 'Модератор', 'Москва')
    on conflict (id) do nothing;
  insert into public.hochu_admins (user_id) values (adm);
  set local session_replication_role = replica;  -- подготовка переписки без уведомлений и антиспама
  insert into public.requests (buyer_id, title, description, category, city, budget)
    values (b, 'Куплю велосипед', 'Нужен городской велосипед', 'Спорт', 'Москва', 5000) returning id into r;
  insert into public.offers (request_id, seller_id, price, description) values (r, s, 4500, 'Есть') returning id into o;
  insert into public.messages (offer_id, sender_id, body) values (o, s, 'Переведи 100% предоплату на карту') returning id into m;
  insert into public.messages (offer_id, sender_id, body) values (o, b, 'Нет, только при встрече');
  insert into public.hochu_direct_chats_v237 (user_low, user_high) values (least(b, s), greatest(b, s)) returning id into ch;
  insert into public.hochu_direct_messages_v237 (chat_id, sender_id, body) values (ch, s, 'Пиши мне в другой мессенджер') returning id into dm;
  set local session_replication_role = origin;

  -- Покупатель жалуется на сообщение продавца: сервер снимает текст и автора.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason, details, reported_user_id, evidence)
    values (b, 'message', m, 'prepay', 'Просит предоплату', b, 'подделка') returning id into rep;
  select reported_user_id, evidence into v from public.hochu_reports where id = rep;
  if v.reported_user_id <> s then raise exception 'FAIL автор сообщения не записан: %', v.reported_user_id; end if;
  if v.evidence <> 'Переведи 100% предоплату на карту' then raise exception 'FAIL текст сообщения: %', v.evidence; end if;
  raise notice 'ok  жалоба на сообщение: текст и автор снимает сервер';

  -- Жалоба на всю переписку по предложению: последние сообщения второй стороны, без своих.
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (b, 'offer', o, 'offsite') returning id into rep;
  select reported_user_id, evidence into v from public.hochu_reports where id = rep;
  if v.reported_user_id <> s or v.evidence not like '%предоплату%' or v.evidence like '%при встрече%' then raise exception 'FAIL жалоба на переписку: %', row_to_json(v); end if;
  -- Нельзя жаловаться на своё сообщение.
  begin insert into public.hochu_reports (reporter_id, target_type, target_id, reason)
    values (b, 'message', (select id from public.messages where offer_id = o and sender_id = b), 'spam'); ok := false;
  exception when others then ok := sqlerrm like '%на себя%'; end;
  if not ok then raise exception 'FAIL жалоба на своё сообщение прошла'; end if;
  raise notice 'ok  жалоба на переписку по предложению';

  -- Продавец жалуется на личный чат — получает автора-покупателя; чужой человек — отказ.
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (s, 'direct', ch, 'abuse') returning id into rep;
  if (select reported_user_id from public.hochu_reports where id = rep) <> b then raise exception 'FAIL личный чат: не та сторона'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  begin insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (x, 'direct_message', dm, 'spam'); ok := false;
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL посторонний пожаловался на чужой чат'; end if;
  begin insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (x, 'offer', o, 'spam'); ok := false;
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL посторонний пожаловался на чужое предложение'; end if;
  raise notice 'ok  личный чат: жалоба участника, посторонним — отказ';

  -- Жалоба на желание и «Скрыть и закрыть»: обычному пользователю — отказ, модератору — скрыто и закрыто.
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (x, 'request', r, 'prohibited') returning id into rep;
  if (select reported_user_id from public.hochu_reports where id = rep) <> b then raise exception 'FAIL жалоба на желание: автор'; end if;
  begin perform public.gimmi_report_hide_close_v158(rep, 'Нарушение правил размещения'); ok := false;
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL пользователь скрыл желание'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  -- Сайту функция закрыта (аудит 164.3.117, п. 780), поэтому без роли вошедшего: проверяем само действие.
  perform public.gimmi_report_hide_close_v158(rep, 'Нарушение правил размещения');
  if not (select is_hidden from public.requests where id = r) then raise exception 'FAIL желание не скрыто'; end if;
  if (select status from public.hochu_reports where id = rep) <> 'resolved' then raise exception 'FAIL жалоба не закрыта'; end if;
  if has_function_privilege('anon', 'public.gimmi_report_hide_close_v158(uuid,text)', 'execute') then raise exception 'FAIL anon может скрывать'; end if;
  raise notice 'ok  «Скрыть и закрыть жалобу» — одно действие модератора';

  -- Входящие модерации: десять очередей, обычному пользователю — отказ.
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  if jsonb_array_length(public.gimmi_moderation_inbox_v158()) <> 10 then raise exception 'FAIL очередей во входящих: %', public.gimmi_moderation_inbox_v158(); end if;
  if (select (q.e->>'open')::int from jsonb_array_elements(public.gimmi_moderation_inbox_v158()) q(e) where q.e->>'queue' = 'reports') < 3 then raise exception 'FAIL открытые жалобы не посчитаны'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  begin perform public.gimmi_moderation_inbox_v158(); ok := false;
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL входящие модерации доступны пользователю'; end if;
  raise notice 'ok  входящие модерации: очереди и доступ';
  perform set_config('request.jwt.claims', '', true);
end $$;
rollback;
