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
rollback;
