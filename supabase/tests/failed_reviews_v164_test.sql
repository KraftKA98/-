-- ГИММИ 164.3.79 (аудит, п. 289, шаг 2): отзыв о несостоявшейся сделке и срывы в оценке доверия. Одна транзакция, в конце откат.
\set QUIET on
begin;
create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8179-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
create function pg_temp.factor(p_seller uuid, k text) returns jsonb language sql as $$
  select f from jsonb_array_elements(gimmi_v151_trust.compute(p_seller)->'factors') f where f->>'key' = k $$;
create table pg_temp.d (n integer primary key, deal uuid);
grant select on pg_temp.d to authenticated;
set session_replication_role = replica;
-- 1 — продавец, 2–8 — покупатели, 9 — посторонний
do $$ declare n integer; begin
  for n in 1..9 loop
    insert into auth.users (id, email, email_confirmed_at, created_at) values (pg_temp.u(n), 't179-' || n || '@example.invalid', now(), now() - interval '90 days');
    insert into public.profiles (id, display_name, city) values (pg_temp.u(n), 'Тест ' || n, 'Екатеринбург') on conflict (id) do nothing;
  end loop;
end $$;
create function pg_temp.deal(p_n integer, p_buyer integer, p_status text) returns uuid language plpgsql as $$
declare r uuid; o uuid; v uuid; begin
  insert into public.requests (buyer_id, title, category, city, budget, expires_at) values (pg_temp.u(p_buyer), 'Желание ' || p_n, 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days') returning id into r;
  insert into public.offers (request_id, seller_id, price, description) values (r, pg_temp.u(1), 900, 'Хорошее состояние') returning id into o;
  insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at)
    values (r, o, pg_temp.u(p_buyer), pg_temp.u(1), p_status, now() - interval '5 days', case when p_status = 'completed' then now() - interval '3 days' end) returning id into v;
  insert into hochu_workspace_private.flow (deal_id, stage) values (v, case when p_status = 'selected' then 'selected' else p_status end) on conflict (deal_id) do nothing;
  insert into pg_temp.d values (p_n, v);
  return v; end $$;
select pg_temp.deal(1, 2, 'selected'), pg_temp.deal(2, 3, 'selected'), pg_temp.deal(3, 4, 'completed'), pg_temp.deal(4, 5, 'selected'), pg_temp.deal(5, 6, 'cancelled'), pg_temp.deal(6, 2, 'completed') \g /dev/null
-- сделка 5 отменена продавцом 40 дней назад
insert into hochu_workspace_private.events (deal_id, actor_id, stage, note, created_at) select deal, pg_temp.u(1), 'cancelled', 'давно', now() - interval '40 days' from pg_temp.d where n = 5;
set session_replication_role = origin;

do $$ begin
  if has_function_privilege('authenticated', 'gimmi_reviews.can_review(uuid,uuid)', 'execute') or has_function_privilege('anon', 'gimmi_reviews.broken_by_seller(uuid,interval)', 'execute') then
    raise exception 'FAIL внутренние функции доступны клиенту'; end if;
end $$;

-- Продавец отменяет сделку 1, покупатель — сделку 2 (тем же способом, что на сайте).
select pg_temp.as_user(1);
select public.hochu_workspace_v25('deal_step', jsonb_build_object('deal_id', (select deal from pg_temp.d where n = 1), 'step', 'cancel', 'revision', 0, 'reason', 'Товар продан другому')) \g /dev/null
select pg_temp.as_user(3);
select public.hochu_workspace_v25('deal_step', jsonb_build_object('deal_id', (select deal from pg_temp.d where n = 2), 'step', 'cancel', 'revision', 0, 'reason', 'Передумал покупать')) \g /dev/null

select pg_temp.as_user(3);
do $$ declare j jsonb; v uuid := (select deal from pg_temp.d where n = 2); begin
  j := public.hochu_workspace_v25('deal_get', jsonb_build_object('deal_id', v));
  if (j->>'can_review')::boolean is not false then raise exception 'FAIL покупатель, отменивший сам, может оставить отзыв: %', j; end if;
  begin perform public.hochu_review_seller_v8(v, 1, 'Мщу за собственную отмену'); raise exception 'FAIL отзыв после своей отмены принят';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user(6);
do $$ begin perform public.hochu_review_seller_v8((select deal from pg_temp.d where n = 5), 1, 'Прошло больше тридцати дней'); raise exception 'FAIL отзыв через 40 дней принят';
exception when insufficient_privilege then null; end $$;
select pg_temp.as_user(5);
do $$ begin perform public.hochu_review_seller_v8((select deal from pg_temp.d where n = 4), 1, 'Сделка ещё идёт, рано'); raise exception 'FAIL отзыв по идущей сделке принят';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end $$;
select pg_temp.as_user(9);
do $$ begin perform public.hochu_review_seller_v8((select deal from pg_temp.d where n = 1), 1, 'Я тут вообще ни при чём'); raise exception 'FAIL отзыв постороннего принят';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end $$;

select pg_temp.as_user(4);
select public.hochu_review_seller_v8((select deal from pg_temp.d where n = 3), 5, 'Всё отлично') \g /dev/null
select pg_temp.as_user(2);
do $$ declare j jsonb; v uuid := (select deal from pg_temp.d where n = 1); begin
  j := public.hochu_workspace_v25('deal_get', jsonb_build_object('deal_id', v));
  if (j->>'can_review')::boolean is not true then raise exception 'FAIL покупателю не предложен отзыв после отмены продавцом: %', j; end if;
  begin perform public.hochu_review_seller_v8(v, 1, 'Коротко'); raise exception 'FAIL отзыв без пояснения принят';
  exception when invalid_parameter_value then null; end;
  perform public.hochu_review_seller_v8(v, 1, 'Продавец отказался, когда я уже выехал за товаром');
  j := public.hochu_workspace_v25('deal_get', jsonb_build_object('deal_id', v));
  if (j->>'can_review')::boolean is not false then raise exception 'FAIL после отзыва его предлагают ещё раз'; end if;
  begin perform public.hochu_review_seller_v8(v, 1, 'Второй отзыв по той же сделке'); raise exception 'FAIL второй отзыв принят';
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.as_user(9);
do $$ declare j jsonb; r jsonb; begin
  j := public.hochu_seller_reputation_v18(pg_temp.u(1));
  select x into r from jsonb_array_elements(j->'recent_reviews') x where (x->>'failed')::boolean;
  if r is null or (r->>'counted')::boolean or (j->>'review_count')::int <> 1 or (j->>'average_rating')::numeric <> 5 or (j->>'unchecked_review_count')::int <> 0
    then raise exception 'FAIL отзыв о срыве попал в среднюю или не виден: %', j; end if;
  j := public.gimmi_review_extras(pg_temp.u(1));
  if (j->>'broken')::int <> 2 or (j->>'cancelled')::int <> 3 then raise exception 'FAIL счёт срывов: %', j; end if;
end $$;
select pg_temp.as_user(1);
do $$ declare j jsonb; begin
  j := public.hochu_workspace_v25('stats', '{}'::jsonb);
  if (j->>'reviews')::int <> 1 or (j->>'average_rating')::numeric <> 5 then raise exception 'FAIL в кабинете продавца средняя считает срывы: %', j; end if;
  -- продавец отвечает и на такой отзыв
  perform public.gimmi_review_reply((select id from public.seller_reviews where deal_id = (select deal from pg_temp.d where n = 1)), 'Товар купили раньше, извиняюсь.');
end $$;
reset role;

-- Доверие: один срыв за год — без штрафа, два от разных покупателей при доле от 20 % — штраф; старые срывы не считаются.
do $$ declare f jsonb; begin
  f := pg_temp.factor(pg_temp.u(1), 'broken');
  if f->>'value' <> 'Отменено продавцом: 2 из 4' or (f->>'points')::int >= 0 then raise exception 'FAIL доля срывов: %', f; end if;
  update hochu_workspace_private.events set created_at = now() - interval '400 days' where deal_id = (select deal from pg_temp.d where n = 5);
  f := pg_temp.factor(pg_temp.u(1), 'broken');
  if f->>'value' <> 'Отменено продавцом: 1 из 3' or (f->>'points')::int <> 0 then raise exception 'FAIL один срыв наказан или старый посчитан: %', f; end if;
end $$;

-- Встречная завершённая сделка той же пары: отзыв ждёт проверки.
set session_replication_role = replica;
do $$ declare r uuid; o uuid; begin
  insert into public.requests (buyer_id, title, category, city, budget, expires_at) values (pg_temp.u(1), 'Встречное', 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days') returning id into r;
  insert into public.offers (request_id, seller_id, price, description) values (r, pg_temp.u(4), 900, 'Хорошее состояние') returning id into o;
  insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at) values (r, o, pg_temp.u(1), pg_temp.u(4), 'completed', now() - interval '5 days', now() - interval '3 days');
end $$;
set session_replication_role = origin;
do $$ declare j jsonb; begin
  j := public.hochu_seller_reputation_v18(pg_temp.u(1));
  if (j->>'review_count')::int <> 0 or (j->>'unchecked_review_count')::int <> 1 then raise exception 'FAIL отзыв по встречной сделке учтён: %', j; end if;
  raise notice 'ok failed_reviews_v164';
end $$;

-- ГИММИ (новый аудит, п. 577): поздняя отмена продавцом и «худший отзыв пары».
-- 10 — продавец, 11–15 — покупатели. Сделки: 11 — отправлено, потом продавец отменил; 12 — отменена до отправки;
-- 13 — две завершённые (5, затем 1); 14 — две завершённые (5 и 5); 15 — получено, потом отменил ПОКУПАТЕЛЬ.
set session_replication_role = replica;
do $$ declare n integer; begin
  for n in 10..15 loop
    insert into auth.users (id, email, email_confirmed_at, created_at) values (pg_temp.u(n), 't179-' || n || '@example.invalid', now(), now() - interval '90 days');
    insert into public.profiles (id, display_name, city) values (pg_temp.u(n), 'Тест ' || n, 'Екатеринбург') on conflict (id) do nothing;
  end loop;
end $$;
create function pg_temp.deal2(p_n integer, p_buyer integer, p_status text, p_stage text) returns uuid language plpgsql as $$
declare r uuid; o uuid; v uuid; begin
  insert into public.requests (buyer_id, title, category, city, budget, expires_at) values (pg_temp.u(p_buyer), 'Желание ' || p_n, 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days') returning id into r;
  insert into public.offers (request_id, seller_id, price, description) values (r, pg_temp.u(10), 900, 'Хорошее состояние') returning id into o;
  insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at)
    values (r, o, pg_temp.u(p_buyer), pg_temp.u(10), p_status, now() - interval '5 days', case when p_status = 'completed' then now() - interval '3 days' end) returning id into v;
  insert into hochu_workspace_private.flow (deal_id, stage) values (v, p_stage) on conflict (deal_id) do update set stage = excluded.stage;
  if p_stage in ('shipped', 'received') then
    insert into hochu_workspace_private.events (deal_id, actor_id, stage, created_at) values (v, pg_temp.u(10), 'shipped', now() - interval '4 days');
  end if;
  if p_stage = 'received' then
    insert into hochu_workspace_private.events (deal_id, actor_id, stage, created_at) values (v, pg_temp.u(p_buyer), 'received', now() - interval '3 days');
  end if;
  insert into pg_temp.d values (p_n, v);
  return v; end $$;
select pg_temp.deal2(11, 11, 'selected', 'shipped'), pg_temp.deal2(12, 12, 'selected', 'agreed'), pg_temp.deal2(13, 13, 'completed', 'completed'), pg_temp.deal2(14, 13, 'completed', 'completed'),
       pg_temp.deal2(15, 14, 'completed', 'completed'), pg_temp.deal2(16, 14, 'completed', 'completed'), pg_temp.deal2(17, 15, 'selected', 'received') \g /dev/null
set session_replication_role = origin;
create function pg_temp.rep10() returns jsonb language plpgsql as $$
declare j jsonb; begin
  perform pg_temp.as_user(9);
  j := public.hochu_seller_reputation_v18(pg_temp.u(10));
  reset role;
  return j;
end $$;
-- Новый аудит, п. 457: после «Получил» отмена закрыта. Сделка 17 — из времени до этого правила: отмену записываем напрямую.
-- 1. Продавец отменяет после «Отправлено» (сделка 11) и до отправки (сделка 12) — тем же способом, что на сайте.
select pg_temp.as_user(10);
select public.hochu_workspace_v25('deal_step', jsonb_build_object('deal_id', (select deal from pg_temp.d where n = 11), 'step', 'cancel', 'revision', 0, 'reason', 'Передумал продавать')) \g /dev/null
select public.hochu_workspace_v25('deal_step', jsonb_build_object('deal_id', (select deal from pg_temp.d where n = 12), 'step', 'cancel', 'revision', 0, 'reason', 'Товар продан другому')) \g /dev/null
select pg_temp.as_user(15);
do $$ begin
  perform public.hochu_workspace_v25('deal_step', jsonb_build_object('deal_id', (select deal from pg_temp.d where n = 17), 'step', 'cancel', 'revision', 0, 'reason', 'Вернул товар, договорились'));
  raise exception 'FAIL сделка отменена после получения';
exception when insufficient_privilege then
  if sqlerrm <> 'Получение уже подтверждено: отменить сделку нельзя. Если что-то не так, открой «Спор по сделке»' then raise exception 'FAIL текст отказа: %', sqlerrm; end if;
end $$;
reset role;
do $$ declare v uuid := (select deal from pg_temp.d where n = 17); begin
  perform set_config('session_replication_role', 'replica', true);
  update public.deals set status = 'cancelled' where id = v;
  update hochu_workspace_private.flow set stage = 'cancelled', revision = revision + 1 where deal_id = v;
  insert into hochu_workspace_private.events (deal_id, actor_id, stage, note) values (v, pg_temp.u(15), 'cancelled', 'Вернул товар, договорились');
  perform set_config('session_replication_role', 'origin', true);
end $$;
-- 881: same data endpoint the review form reads, before the review is submitted.
select pg_temp.as_user(11);
do $$ declare j jsonb := public.hochu_workspace_v25('deal_get',jsonb_build_object('deal_id',(select deal from pg_temp.d where n=11))); begin
 if j->>'late_cancel' is distinct from 'true' or j->>'review_counts' is distinct from 'true' then raise exception 'FAIL поздняя отмена: %',j; end if;
end $$;
select pg_temp.as_user(12);
do $$ declare j jsonb := public.hochu_workspace_v25('deal_get',jsonb_build_object('deal_id',(select deal from pg_temp.d where n=12))); begin
 if j->>'late_cancel' is distinct from 'false' or j->>'review_counts' is distinct from 'false' then raise exception 'FAIL ранняя отмена: %',j; end if;
end $$;
select public.hochu_review_seller_v8((select deal from pg_temp.d where n = 12), 1, 'Продавец отказался ещё до отправки товара') \g /dev/null
do $$ declare j jsonb := pg_temp.rep10(); begin
  if (j->>'review_count')::int <> 0 or j->>'average_rating' is not null or (j->>'late_cancel_count')::int <> 0 then
    raise exception 'FAIL отмена до отправки повлияла на оценку: %', j; end if;
end $$;
select pg_temp.as_user(11);
select public.hochu_review_seller_v8((select deal from pg_temp.d where n = 11), 1, 'Деньги взял, отправил и отменил сделку') \g /dev/null
do $$ declare j jsonb := pg_temp.rep10(); r jsonb; begin
  select x into r from jsonb_array_elements(j->'recent_reviews') x where (x->>'late_cancel')::boolean;
  if (j->>'review_count')::int <> 1 or (j->>'average_rating')::numeric <> 1.0 or (j->>'late_cancel_count')::int <> 1
     or r is null or not (r->>'counted')::boolean or not (r->>'failed')::boolean or (j->'rating_distribution'->>'1')::int <> 1 then
    raise exception 'FAIL отзыв после поздней отмены не вошёл в оценку: %', j; end if;
  if not gimmi_reviews.late_cancel((select deal from pg_temp.d where n = 11)) or gimmi_reviews.late_cancel((select deal from pg_temp.d where n = 12))
     or gimmi_reviews.late_cancel((select deal from pg_temp.d where n = 17)) then raise exception 'FAIL признак поздней отмены'; end if;
  if has_function_privilege('authenticated', 'gimmi_reviews.late_cancel(uuid)', 'execute') or has_function_privilege('anon', 'gimmi_reviews.deal_counts(uuid)', 'execute') then
    raise exception 'FAIL внутренние функции доступны клиенту'; end if;
  raise notice 'ok failed_reviews_v164: 577 поздняя отмена продавцом — 1 звезда даёт среднюю 1,0; отмена до отправки не влияет';
end $$;
-- Скрытый модератором отзыв из оценки уходит, после возврата — снова считается.
update public.seller_reviews set hidden_at = now() where deal_id = (select deal from pg_temp.d where n = 11);
do $$ begin if (pg_temp.rep10()->>'review_count')::int <> 0 then raise exception 'FAIL скрытый отзыв считается'; end if; end $$;
update public.seller_reviews set hidden_at = null where deal_id = (select deal from pg_temp.d where n = 11);
-- 2. Пара за 30 дней: пятёрка, затем единица — считается единица.
set session_replication_role = replica;
insert into public.seller_reviews (deal_id, seller_id, buyer_id, rating, comment, created_at)
  select deal, pg_temp.u(10), pg_temp.u(13), 5, 'Чехол пришёл быстро', now() - interval '10 days' from pg_temp.d where n = 13;
set session_replication_role = origin;
do $$ declare j jsonb := pg_temp.rep10(); begin
  if (j->>'review_count')::int <> 2 or (j->>'average_rating')::numeric <> 3.0 then raise exception 'FAIL первая пятёрка пары не учтена: %', j; end if;
end $$;
set session_replication_role = replica;
insert into public.seller_reviews (deal_id, seller_id, buyer_id, rating, comment, created_at)
  select deal, pg_temp.u(10), pg_temp.u(13), 1, 'Ноутбук не включается', now() - interval '1 day' from pg_temp.d where n = 14;
set session_replication_role = origin;
do $$ declare j jsonb := pg_temp.rep10(); begin
  if (j->>'review_count')::int <> 2 or (j->>'average_rating')::numeric <> 1.0 or (j->>'unchecked_review_count')::int <> 1
     or (j->'rating_distribution'->>'5')::int <> 0 or (j->'rating_distribution'->>'1')::int <> 2 then
    raise exception 'FAIL пара «5, затем 1»: считается не худший отзыв: %', j; end if;
  raise notice 'ok failed_reviews_v164: 577 пара «5, затем 1» даёт 1,0';
end $$;
-- 3. Две пятёрки одной пары считаются одной (накрутка не проходит) — раньше учитывалась первая, так и осталось.
set session_replication_role = replica;
insert into public.seller_reviews (deal_id, seller_id, buyer_id, rating, comment, created_at)
  select deal, pg_temp.u(10), pg_temp.u(14), 5, case n when 15 then 'Первая пятёрка' else 'Вторая пятёрка' end, now() - (case n when 15 then 6 else 2 end) * interval '1 day' from pg_temp.d where n in (15, 16);
set session_replication_role = origin;
do $$ declare j jsonb := pg_temp.rep10(); r jsonb; begin
  if (j->>'review_count')::int <> 3 or (j->>'average_rating')::numeric <> 2.3 or (j->'rating_distribution'->>'5')::int <> 1 or (j->>'unchecked_review_count')::int <> 2 then
    raise exception 'FAIL две пятёрки пары: %', j; end if;
  select x into r from jsonb_array_elements(j->'recent_reviews') x where x->>'comment' = 'Первая пятёрка';
  if not (r->>'counted')::boolean then raise exception 'FAIL из двух пятёрок считается не первая: %', j; end if;
  -- Отзыв старше 30 дней от худшего снова считается сам по себе.
  update public.seller_reviews set created_at = now() - interval '45 days' where comment = 'Чехол пришёл быстро';
  j := pg_temp.rep10();
  if (j->>'review_count')::int <> 4 or (j->>'average_rating')::numeric <> 3.0 then raise exception 'FAIL отзывы пары с разницей больше 30 дней: %', j; end if;
  raise notice 'ok failed_reviews_v164: 577 две пятёрки пары считаются одной';
end $$;

-- 933: lost offer matching is private, not an automatic submission; watch is bounded/idempotent.
reset role;
create table pg_temp.reuse_fixture(k text primary key,id uuid);
grant select on pg_temp.reuse_fixture to authenticated;
set session_replication_role=replica;
do $$ declare r uuid; o uuid; win uuid; v uuid; begin
 insert into public.requests(buyer_id,title,category,city,budget,status,expires_at) values(pg_temp.u(2),'Тестовый чайник 933','Электроника','Екатеринбург',1000,'open',now()+interval '20 days') returning id into r;
 insert into public.offers(request_id,seller_id,price,description) values(r,pg_temp.u(1),900,'Условия предложения:'||E'\nПолучение товара: Самовывоз\n\nЧайник') returning id into o;
 insert into public.offers(request_id,seller_id,price,description) values(r,pg_temp.u(10),950,'Чайник') returning id into win;
 insert into public.deals(request_id,offer_id,buyer_id,seller_id,status) values(r,win,pg_temp.u(2),pg_temp.u(10),'selected');
 insert into pg_temp.reuse_fixture values('source',o);
 insert into public.requests(buyer_id,title,category,city,budget,status,expires_at) values(pg_temp.u(3),'Тестовый чайник 933','Электроника','Екатеринбург',1200,'open',now()+interval '20 days') returning id into v;
 insert into pg_temp.reuse_fixture values('target',v);
 insert into public.requests(buyer_id,title,category,city,budget,status,expires_at) values(pg_temp.u(4),'Тестовый чайник 933','Электроника','Казань',1200,'open',now()+interval '20 days') returning id into v;
 insert into pg_temp.reuse_fixture values('wrong_city',v);
end $$;
set session_replication_role=origin;
select pg_temp.as_user(1);
do $$ declare source uuid=(select id from pg_temp.reuse_fixture where k='source'); wanted uuid=(select id from pg_temp.reuse_fixture where k='target'); j jsonb; begin
 if not source=any(public.gimmi_reoffer_ready(array[source])) then raise exception 'FAIL проигранное предложение не доступно'; end if;
 j:=public.gimmi_reoffer('find',source,null);
 if jsonb_array_length(j->'items')<>1 or j#>>'{items,0,id}'<>wanted::text then raise exception 'FAIL подбор не по городу/товару: %',j; end if;
 j:=public.gimmi_reoffer('draft',source,wanted);
 if (j->>'price')::numeric<>900 or j->>'description' not like '%Самовывоз%' then raise exception 'FAIL черновик не сохранил условия: %',j; end if;
 if exists(select 1 from public.offers where request_id=wanted and seller_id=pg_temp.u(1)) then raise exception 'FAIL отправлено автоматически'; end if;
 perform public.gimmi_reoffer('watch',source,null); perform public.gimmi_reoffer('watch',source,null);
end $$;
reset role;
do $$ declare source uuid=(select id from pg_temp.reuse_fixture where k='source'); n public.requests%rowtype; begin
 if not exists(select 1 from gimmi_reoffer.stock where stock.source=(select id from pg_temp.reuse_fixture where k='source') and watch_until between now()+interval '59 days' and now()+interval '60 days') then raise exception 'FAIL подписка не на 60 дней'; end if;
 select * into n from public.requests where id=(select id from pg_temp.reuse_fixture where k='target');
 perform gimmi_reoffer.notify(n); perform gimmi_reoffer.notify(n);
 if (select count(*) from public.notifications x where x.offer_id=source and x.title='Появилось желание для твоей вещи')<>1 then raise exception 'FAIL дубль уведомления'; end if;
end $$;
select pg_temp.as_user(9);
do $$ begin
 perform public.gimmi_reoffer('find',(select id from pg_temp.reuse_fixture where k='source'),null);
 raise exception 'FAIL чужое предложение доступно';
 exception when insufficient_privilege then null;
end $$;
select pg_temp.as_user(1);
select public.gimmi_reoffer('sold',(select id from pg_temp.reuse_fixture where k='source'),null) \g /dev/null
do $$ begin
 if cardinality(public.gimmi_reoffer_ready(array[(select id from pg_temp.reuse_fixture where k='source')]))<>0 then raise exception 'FAIL проданное снова предлагается'; end if;
end $$;
reset role;
rollback;
