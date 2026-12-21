-- ГИММИ 164.3.11 (аудит, п. 289, шаг 1): ответ продавца на отзыв. Всё в одной транзакции и откатывается.
\set QUIET on
begin;
create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8164-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
set session_replication_role = replica;
do $$ declare n integer; r uuid; o uuid; d uuid; begin
  for n in 1..3 loop
    insert into auth.users (id, email, email_confirmed_at, created_at) values (pg_temp.u(n), 't164r-' || n || '@example.invalid', now(), now() - interval '90 days');
    insert into public.profiles (id, display_name, city) values (pg_temp.u(n), 'Тест ' || n, 'Екатеринбург') on conflict (id) do nothing;
  end loop;
  -- 1 — продавец, 2 — покупатель, 3 — посторонний; одна завершённая сделка с отзывом и одна отменённая
  insert into public.requests (buyer_id, title, category, city, budget, expires_at) values (pg_temp.u(2), 'Тестовое желание', 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days') returning id into r;
  insert into public.offers (request_id, seller_id, price, description) values (r, pg_temp.u(1), 900, 'Хорошее состояние') returning id into o;
  insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at) values (r, o, pg_temp.u(2), pg_temp.u(1), 'completed', now() - interval '5 days', now() - interval '3 days') returning id into d;
  insert into public.seller_reviews (id, deal_id, buyer_id, seller_id, rating, comment) values (pg_temp.u(900), d, pg_temp.u(2), pg_temp.u(1), 2, 'Долго ждал');
  insert into public.requests (buyer_id, title, category, city, budget, expires_at) values (pg_temp.u(2), 'Второе желание', 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days') returning id into r;
  insert into public.offers (request_id, seller_id, price, description) values (r, pg_temp.u(1), 900, 'Хорошее состояние') returning id into o;
  insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at) values (r, o, pg_temp.u(2), pg_temp.u(1), 'cancelled', now() - interval '5 days');
end $$;
set session_replication_role = origin;

do $$ begin
  if has_function_privilege('anon', 'public.gimmi_review_reply(uuid,text)', 'execute') or has_function_privilege('anon', 'public.gimmi_review_extras(uuid)', 'execute') then raise exception 'FAIL гостю доступны функции ответов'; end if;
  if has_table_privilege('authenticated', 'gimmi_reviews.replies', 'select') then raise exception 'FAIL таблица ответов читается напрямую'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL есть столбцы с пользователем вне правил удаления'; end if;
end $$;

select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('role', 'anon', true);
do $$ declare j jsonb; begin
  j := public.hochu_seller_reputation_v18(pg_temp.u(1));
  if j#>>'{recent_reviews,0,id}' is not null then raise exception 'FAIL гостю отдан id отзыва'; end if;
end $$;
reset role;
select pg_temp.as_user(3);
do $$ begin
  perform public.gimmi_review_reply(pg_temp.u(900), 'Чужой ответ');
  raise exception 'FAIL посторонний ответил на отзыв';
exception when insufficient_privilege then null; end $$;
select pg_temp.as_user(2);
do $$ begin
  perform public.gimmi_review_reply(pg_temp.u(900), 'Автор отзыва отвечает сам себе');
  raise exception 'FAIL автор отзыва ответил вместо продавца';
exception when insufficient_privilege then null; end $$;

select pg_temp.as_user(1);
do $$ declare j jsonb; begin
  begin perform public.gimmi_review_reply(pg_temp.u(900), 'Звоните 8 912 345-67-89'); raise exception 'FAIL телефон в ответе принят';
  exception when invalid_parameter_value then null; end;
  begin perform public.gimmi_review_reply(pg_temp.u(900), 'Смотрите на сайте shop.ru'); raise exception 'FAIL ссылка в ответе принята';
  exception when invalid_parameter_value then null; end;
  begin perform public.gimmi_review_reply(pg_temp.u(900), ' '); raise exception 'FAIL пустой ответ принят';
  exception when invalid_parameter_value then null; end;
  j := public.gimmi_review_reply(pg_temp.u(900), '  Задержка была из-за доставки, 12.03.2026 вернули 1500 рублей.  ');
  if j->>'body' <> 'Задержка была из-за доставки, 12.03.2026 вернули 1500 рублей.' then raise exception 'FAIL ответ не сохранён: %', j; end if;
  begin perform public.gimmi_review_reply(pg_temp.u(900), 'Второй ответ'); raise exception 'FAIL второй ответ принят';
  exception when unique_violation then null; end;
end $$;

select pg_temp.as_user(3);
do $$ declare j jsonb; begin
  j := public.hochu_seller_reputation_v18(pg_temp.u(1));
  if j#>>'{recent_reviews,0,id}' is distinct from pg_temp.u(900)::text then raise exception 'FAIL в профиле продавца нет id отзыва: %', j->'recent_reviews'; end if;
  j := public.gimmi_review_extras(pg_temp.u(1));
  if jsonb_array_length(j->'replies') <> 1 or j#>>'{replies,0,review_id}' <> pg_temp.u(900)::text or (j->>'completed')::int <> 1 or (j->>'cancelled')::int <> 1 then
    raise exception 'FAIL сводка ответов и сделок: %', j; end if;
end $$;
reset role;
-- удаление отзыва убирает и ответ
delete from public.seller_reviews where id = pg_temp.u(900);
do $$ begin
  if exists (select 1 from gimmi_reviews.replies) then raise exception 'FAIL ответ остался после удаления отзыва'; end if;
  raise notice 'ok reviews_v164';
end $$;
rollback;
