-- ГИММИ (новый аудит, п. 564): предложение, не прошедшее проверку, не доходит до покупателя и до сделки.
-- Задержанное и отклонённое: нет цены, счётчик 0, скидка и сообщение не уходят, выбрать нельзя; после одобрения всё работает.
-- Модератор скрывает предложение и при начатой сделке: сделка остаётся, обе стороны предупреждены.
-- Всё в транзакции, откатывается.
\set QUIET on
begin;
create function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000564' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.as_user(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;
-- Вызов должен закончиться отказом с нужным текстом; другая ошибка или успех — провал теста.
create function pg_temp.refused(p_sql text, p_like text) returns boolean language plpgsql as $$
begin execute p_sql; return false;
exception when others then if sqlerrm like p_like then return true; end if; raise exception 'FAIL другая ошибка на «%»: %', p_sql, sqlerrm; end $$;
create temp table ids (name text primary key, id uuid not null);
grant select on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;

-- 1 — продавец, 2 — покупатель, 3 — модератор.
insert into auth.users (id, email, created_at) select pg_temp.u(n), 'p564-' || n || '@test.local', now() - interval '90 days' from generate_series(1, 3) n;
insert into public.profiles (id, display_name, city) select pg_temp.u(n), (array['Продавец', 'Покупатель', 'Модератор'])[n], 'Москва' from generate_series(1, 3) n
  on conflict (id) do update set display_name = excluded.display_name;
insert into public.hochu_admins (user_id) values (pg_temp.u(3));
update gimmi_v156_private.flags set enabled = true where key = 'moderate_items';
insert into ids values ('wish', gen_random_uuid()), ('offer', gen_random_uuid()), ('wish2', gen_random_uuid()), ('offer2', gen_random_uuid()),
  ('quote', gen_random_uuid());
set session_replication_role = replica;
insert into public.requests (id, buyer_id, title, category, city, budget, expires_at, status, created_at) values
  (pg_temp.id('wish'), pg_temp.u(2), 'Велосипед горный', 'Спорт', 'Москва', 50000, now() + interval '20 days', 'open', now() - interval '2 days'),
  (pg_temp.id('wish2'), pg_temp.u(2), 'Самокат детский', 'Спорт', 'Москва', 6000, now() + interval '20 days', 'open', now() - interval '2 days');
insert into public.offers (id, request_id, seller_id, price, description, created_at) values
  (pg_temp.id('offer'), pg_temp.id('wish'), pg_temp.u(1), 43219.87, 'МЕТКА-ОПИСАНИЯ запрещённый товар', now() - interval '1 day'),
  (pg_temp.id('offer2'), pg_temp.id('wish2'), pg_temp.u(1), 5000, 'Самокат в хорошем состоянии', now() - interval '1 day');
-- Проверка задержала первое предложение.
insert into gimmi_v151_safety.queue (kind, offer_id, user_id, status) values ('offer', pg_temp.id('offer'), pg_temp.u(1), 'pending');
-- Вариант со скидкой, согласованный обеими сторонами ещё до задержки (например, предложение задержали после правки).
insert into hochu_growth_private.quotes (id, offer_id, origin, price, base_price, expires_at, buyer_ok, seller_ok, status)
  values (pg_temp.id('quote'), pg_temp.id('offer'), 'discount', 40000, 43219.87, now() + interval '1 day', true, true, 'approved');
set session_replication_role = origin;

-- Один и тот же набор проверок — для «задержано» и для «отклонено».
create function pg_temp.closed(p_state text) returns void language plpgsql as $$
declare v jsonb; v_n integer; v_notes integer;
begin
  select count(*) into v_notes from public.notifications where recipient_id = pg_temp.u(2);
  -- Покупатель: ни строки, ни условий, ни счётчика, ни наличия, ни скидки.
  perform pg_temp.as_user(2);
  if exists (select 1 from public.offers where id = pg_temp.id('offer')) then raise exception 'FAIL %: покупатель видит предложение', p_state; end if;
  if not pg_temp.refused(format('select public.gimi_selection_v122(''terms'', %L)', jsonb_build_object('offer_id', pg_temp.id('offer'))), '%на проверке%') then
    raise exception 'FAIL %: покупателю отданы условия и цена', p_state; end if;
  select n into v_n from public.gimmi_offer_counts_v158(array[pg_temp.id('wish')]);
  if v_n <> 0 then raise exception 'FAIL %: счётчик предложений %', p_state, v_n; end if;
  v := public.hochu_guidance_v32('activity', jsonb_build_object('ids', jsonb_build_array(pg_temp.id('wish'))));
  if (v -> 0 ->> 'offer_count')::int <> 0 or v -> 0 ->> 'last_at' is not null then raise exception 'FAIL %: активность по желанию %', p_state, v; end if;
  v := public.gimi_offer_availability_v119('get', jsonb_build_object('offer_ids', jsonb_build_array(pg_temp.id('offer'))));
  if jsonb_array_length(v -> 'items') <> 0 then raise exception 'FAIL %: покупателю отдано наличие %', p_state, v; end if;
  v := public.hochu_growth_v26('quotes_list', '{}');
  if v::text like '%' || pg_temp.id('offer') || '%' then raise exception 'FAIL %: покупателю отдана скидка %', p_state, v; end if;
  -- Выбрать нельзя ни одним путём: обычный выбор, выбор с ценой, согласованная скидка.
  if not pg_temp.refused(format('select public.gimi_selection_v122(''select'', %L)', jsonb_build_object('offer_id', pg_temp.id('offer'), 'expected', '{}'::jsonb)), '%на проверке%')
     or not pg_temp.refused(format('select public.gimi_select_offer_v58(%L, 43219.87, %L)', pg_temp.id('offer'), 'МЕТКА-ОПИСАНИЯ запрещённый товар'), '%на проверке%')
     or not pg_temp.refused(format('select public.hochu_growth_v26(''quote_select'', %L)', jsonb_build_object('quote_id', pg_temp.id('quote'))), '%на проверке%')
     or not pg_temp.refused(format('select public.hochu_growth_v26(''quote_accept'', %L)', jsonb_build_object('quote_id', pg_temp.id('quote'))), '%на проверке%') then
    raise exception 'FAIL %: предложение можно выбрать', p_state; end if;
  if not pg_temp.refused(format('insert into public.messages (offer_id, sender_id, body) values (%L, %L, ''Вижу ваше предложение'')', pg_temp.id('offer'), pg_temp.u(2)), '%на проверке%') then
    raise exception 'FAIL %: покупатель написал по скрытому предложению', p_state; end if;
  -- Продавец: своё предложение видит, но скидка, автоторг и сообщение покупателю не уходят; отказ назван прямо.
  perform pg_temp.as_user(1);
  if not exists (select 1 from public.offers where id = pg_temp.id('offer')) then raise exception 'FAIL %: продавец не видит своё предложение', p_state; end if;
  if public.gimi_selection_v122('terms', jsonb_build_object('offer_id', pg_temp.id('offer'))) ->> 'offer_id' is null then raise exception 'FAIL %: продавцу не отданы его условия', p_state; end if;
  if not pg_temp.refused(format('select public.hochu_growth_v26(''discount_create'', %L)', jsonb_build_object('offer_id', pg_temp.id('offer'), 'price', 39000, 'hours', 24)), '%на проверке%после решения модератора%')
     or not pg_temp.refused(format('select public.hochu_growth_v26(''auto_compute'', %L)', jsonb_build_object('offer_id', pg_temp.id('offer'))), '%на проверке%')
     or not pg_temp.refused(format('insert into public.messages (offer_id, sender_id, body) values (%L, %L, ''Отдам дешевле, напишите'')', pg_temp.id('offer'), pg_temp.u(1)), '%на проверке%после решения модератора%') then
    raise exception 'FAIL %: скидка или сообщение продавца ушли', p_state; end if;
  -- Наличие продавец поправить может, но покупателю об этом не сообщается.
  perform public.gimi_offer_availability_v119('set', jsonb_build_object('offer_id', pg_temp.id('offer'), 'status', 'expected',
    'expected_from', (current_date + 5)::text, 'note', 'Жду поставку ' || p_state));
  perform pg_temp.as_service();
  perform gimmi_outbox.drain();
  -- Прямая запись уведомления автору желания (любая будущая функция) — тоже не создаётся; продавцу — создаётся.
  insert into public.notifications (recipient_id, request_id, offer_id, title, body)
    values (pg_temp.u(2), pg_temp.id('wish'), pg_temp.id('offer'), 'Продавец изменил предложение', 'Проверка ' || p_state),
           (pg_temp.u(1), pg_temp.id('wish'), pg_temp.id('offer'), 'Служебное продавцу', 'Проверка ' || p_state);
  if (select count(*) from public.notifications where recipient_id = pg_temp.u(2)) <> v_notes then
    raise exception 'FAIL %: покупатель получил уведомление: %', p_state, (select string_agg(title, ' | ') from public.notifications where recipient_id = pg_temp.u(2)); end if;
  if not exists (select 1 from public.notifications where recipient_id = pg_temp.u(1) and title = 'Служебное продавцу' and body = 'Проверка ' || p_state) then
    raise exception 'FAIL %: уведомление продавцу потеряно', p_state; end if;
  if exists (select 1 from public.deals where offer_id = pg_temp.id('offer')) or exists (select 1 from public.messages where offer_id = pg_temp.id('offer'))
     or (select count(*) from hochu_growth_private.quotes where offer_id = pg_temp.id('offer')) <> 1
     or (select status from hochu_growth_private.quotes where id = pg_temp.id('quote')) <> 'approved' then
    raise exception 'FAIL %: по скрытому предложению появились сделка, сообщение или скидка', p_state; end if;
  -- Прямая запись сделки (в обход функций выбора) тоже закрыта.
  if not pg_temp.refused(format('insert into public.deals (request_id, offer_id, buyer_id, seller_id) values (%L, %L, %L, %L)',
       pg_temp.id('wish'), pg_temp.id('offer'), pg_temp.u(2), pg_temp.u(1)), '%на проверке%') then
    raise exception 'FAIL %: сделка создана прямой записью', p_state; end if;
  raise notice 'ok  %: нет цены, счётчик 0, скидка и сообщение не уходят, выбрать нельзя', p_state;
end $$;

select pg_temp.closed('задержано');
update gimmi_v151_safety.queue set status = 'rejected', reason = 'Запрещённый товар', decided_by = pg_temp.u(3), decided_at = now() where offer_id = pg_temp.id('offer');
select pg_temp.closed('отклонено');
-- Отклонить свой вариант продавец может и во время проверки.
select pg_temp.as_user(1);
do $$ begin
  perform public.hochu_growth_v26('quote_decline', jsonb_build_object('quote_id', pg_temp.id('quote')));
  perform pg_temp.as_service();
  if (select status from hochu_growth_private.quotes where id = pg_temp.id('quote')) <> 'declined' then raise exception 'FAIL продавец не смог отозвать свой вариант'; end if;
end $$;

-- После одобрения всё работает.
select pg_temp.as_service();
update gimmi_v151_safety.queue set status = 'approved', reason = null, decided_at = now() where offer_id = pg_temp.id('offer');
select pg_temp.as_user(1);
do $$ declare v jsonb; begin
  v := public.hochu_growth_v26('discount_create', jsonb_build_object('offer_id', pg_temp.id('offer'), 'price', 39000, 'hours', 24));
  if not (v ->> 'matched')::boolean then raise exception 'FAIL после одобрения скидка не создана: %', v; end if;
  insert into public.messages (offer_id, sender_id, body) values (pg_temp.id('offer'), pg_temp.u(1), 'Добрый день, велосипед в наличии');
end $$;
select pg_temp.as_user(2);
do $$ declare v jsonb; v_n integer; begin
  v := public.gimi_selection_v122('terms', jsonb_build_object('offer_id', pg_temp.id('offer')));
  if v -> 'unit' is null or v ->> 'offer_id' is null then raise exception 'FAIL после одобрения покупателю не отданы условия: %', v; end if;
  select n into v_n from public.gimmi_offer_counts_v158(array[pg_temp.id('wish')]);
  if v_n <> 1 then raise exception 'FAIL после одобрения счётчик %', v_n; end if;
  if jsonb_array_length(public.gimi_offer_availability_v119('get', jsonb_build_object('offer_ids', jsonb_build_array(pg_temp.id('offer')))) -> 'items') <> 1 then
    raise exception 'FAIL после одобрения покупателю не отдано наличие'; end if;
  if public.hochu_growth_v26('quotes_list', '{}')::text not like '%' || pg_temp.id('offer') || '%' then raise exception 'FAIL после одобрения покупатель не видит скидку'; end if;
  if not exists (select 1 from public.notifications where recipient_id = pg_temp.u(2) and title = 'Персональная закрытая скидка')
     or not exists (select 1 from public.notifications where recipient_id = pg_temp.u(2) and offer_id = pg_temp.id('offer') and title like '%сообщени%') then
    raise exception 'FAIL после одобрения покупатель не получил уведомления: %', (select string_agg(title, ' | ') from public.notifications where recipient_id = pg_temp.u(2)); end if;
  insert into public.messages (offer_id, sender_id, body) values (pg_temp.id('offer'), pg_temp.u(2), 'Здравствуйте, беру');
  v := public.gimi_selection_v122('select', jsonb_build_object('offer_id', pg_temp.id('offer'), 'expected', v -> 'version'));
  if not (v ->> 'ok')::boolean or v ->> 'deal_id' is null then raise exception 'FAIL после одобрения предложение не выбрано: %', v; end if;
  raise notice 'ok  после одобрения: условия, счётчик, скидка, сообщения и выбор работают';
end $$;

-- Модератор скрывает предложение при начатой сделке: сделка остаётся, обе стороны предупреждены. Покупатель этой сделки
-- по-прежнему видит предложение и переписку; отменят сделку — предложение пропадает и выбрать его снова нельзя.
select pg_temp.as_service();
delete from public.notifications where recipient_id in (pg_temp.u(1), pg_temp.u(2));
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(3), 'role', 'authenticated')::text, true);
select public.gimmi_moderate('offer', pg_temp.id('offer'), true, 'forbidden', 'Запрещённый товар в предложении');
do $$ declare v_body text; v_n integer; begin
  if (select status from public.deals where offer_id = pg_temp.id('offer')) <> 'selected' then raise exception 'FAIL сделка изменилась после скрытия предложения'; end if;
  if public.gimmi_offer_visible_v151(pg_temp.id('offer')) then raise exception 'FAIL предложение со сделкой не скрыто'; end if;
  select body into v_body from public.notifications where recipient_id = pg_temp.u(2) and title = 'Модератор скрыл предложение по твоей сделке';
  if v_body is null or v_body not like '%Сделка не отменена%' or v_body not like '%спор%' then raise exception 'FAIL покупатель не предупреждён: %', v_body; end if;
  if not exists (select 1 from public.notifications where recipient_id = pg_temp.u(1) and title = 'Предложение скрыто модератором')
     or not exists (select 1 from public.notifications where recipient_id = pg_temp.u(1) and title = 'Сделка по скрытому предложению не отменена') then
    raise exception 'FAIL продавец не предупреждён: %', (select string_agg(title, ' | ') from public.notifications where recipient_id = pg_temp.u(1)); end if;
  perform pg_temp.as_user(2);
  if not exists (select 1 from public.offers where id = pg_temp.id('offer')) then raise exception 'FAIL покупатель потерял предложение своей сделки'; end if;
  select count(*) into v_n from public.messages where offer_id = pg_temp.id('offer');
  if v_n <> 2 then raise exception 'FAIL покупатель потерял переписку сделки: %', v_n; end if;
  if public.gimi_selection_v122('terms', jsonb_build_object('offer_id', pg_temp.id('offer'))) ->> 'deal_id' is null then raise exception 'FAIL покупателю не отданы условия его сделки'; end if;
  insert into public.messages (offer_id, sender_id, body) values (pg_temp.id('offer'), pg_temp.u(2), 'Что с моим заказом?');
  perform pg_temp.as_user(1);
  insert into public.messages (offer_id, sender_id, body) values (pg_temp.id('offer'), pg_temp.u(1), 'Отправлю завтра');
  perform pg_temp.as_service();
  if not exists (select 1 from public.notifications where recipient_id = pg_temp.u(2) and offer_id = pg_temp.id('offer') and title like '%сообщени%') then
    raise exception 'FAIL в начатой сделке покупатель не получил уведомление о сообщении'; end if;
  raise notice 'ok  скрытие при начатой сделке: сделка и переписка остаются, обе стороны предупреждены';
end $$;
-- Сделку отменили: скрытое предложение пропадает и у покупателя, второй раз его не выбрать.
set session_replication_role = replica;
update public.deals set status = 'cancelled' where offer_id = pg_temp.id('offer');
update public.requests set status = 'open' where id = pg_temp.id('wish');
set session_replication_role = origin;
select pg_temp.as_user(2);
do $$ begin
  if exists (select 1 from public.offers where id = pg_temp.id('offer')) then raise exception 'FAIL после отмены сделки покупатель видит скрытое предложение'; end if;
  if not pg_temp.refused(format('select public.gimi_selection_v122(''terms'', %L)', jsonb_build_object('offer_id', pg_temp.id('offer'))), '%на проверке%')
     or not pg_temp.refused(format('insert into public.messages (offer_id, sender_id, body) values (%L, %L, ''Ещё актуально?'')', pg_temp.id('offer'), pg_temp.u(2)), '%') then
    raise exception 'FAIL после отмены сделки скрытое предложение доступно покупателю'; end if;
  -- Модератор вернул предложение: покупатель снова его видит.
  perform pg_temp.as_service();
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(3), 'role', 'authenticated')::text, true);
  perform public.gimmi_moderate('offer', pg_temp.id('offer'), false);
  perform pg_temp.as_user(2);
  if not exists (select 1 from public.offers where id = pg_temp.id('offer')) then raise exception 'FAIL предложение не вернулось'; end if;
  raise notice 'ok  после отмены сделки скрытое предложение недоступно; модератор может вернуть';
end $$;
rollback;
