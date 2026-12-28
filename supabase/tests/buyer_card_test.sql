-- Аудит 643–741, п. 644: имя, фото и оценка покупателя — только вошедшему и только автора видимого желания; перебор номеров пуст.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d <база> -f supabase/tests/buyer_card_test.sql
\set QUIET on
begin;
create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8644-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
create function pg_temp.as_admin() returns void language plpgsql as $$ begin
  perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;
set session_replication_role = replica;
insert into auth.users (id, email, created_at) select pg_temp.u(n), 't644-' || n || '@example.invalid', now() from generate_series(1, 4) n;
insert into public.profiles (id, display_name, city, avatar_path) select pg_temp.u(n), 'Тест ' || n, 'Пермь', pg_temp.u(n) || '/a.jpg' from generate_series(1, 4) n
  on conflict (id) do update set display_name = excluded.display_name, avatar_path = excluded.avatar_path;
-- 1 — покупатель, 2 — продавец прошлой сделки, 3 — посторонний, 4 — человек без открытых желаний.
insert into public.requests (id, buyer_id, title, category, city, budget, status, is_hidden, expires_at) values
  (pg_temp.u(101), pg_temp.u(1), 'Плед шерстяной', 'Текстиль', 'Пермь', 1000, 'open', false, now() + interval '20 days'),
  (pg_temp.u(102), pg_temp.u(1), 'Плед льняной', 'Текстиль', 'Пермь', 1000, 'open', true, now() + interval '20 days'),
  (pg_temp.u(103), pg_temp.u(1), 'Плед детский', 'Текстиль', 'Пермь', 1000, 'closed', false, now() + interval '20 days'),
  (pg_temp.u(104), pg_temp.u(1), 'Плед дорожный', 'Текстиль', 'Пермь', 1000, 'open', false, now() - interval '1 day'),
  (pg_temp.u(105), pg_temp.u(4), 'Плед старый', 'Текстиль', 'Пермь', 1000, 'closed', false, now() + interval '20 days');
insert into public.offers (id, request_id, seller_id, price, description) values (pg_temp.u(201), pg_temp.u(103), pg_temp.u(2), 900, 'Есть в наличии');
insert into public.deals (id, request_id, offer_id, buyer_id, seller_id, status, completed_at) values (pg_temp.u(301), pg_temp.u(103), pg_temp.u(201), pg_temp.u(1), pg_temp.u(2), 'completed', now());
insert into hochu_growth_private.buyer_reviews (deal_id, seller_id, buyer_id, rating, comment) values (pg_temp.u(301), pg_temp.u(2), pg_temp.u(1), 4, 'Пришла вовремя');
set session_replication_role = origin;
do $$ declare v jsonb; begin
  if has_function_privilege('anon', 'public.gimmi_buyer_card(uuid)', 'execute') then raise exception 'FAIL: гость может узнать имя покупателя'; end if;
  perform pg_temp.as_user(3);
  v := public.gimmi_buyer_card(pg_temp.u(101));
  if v is distinct from jsonb_build_object('name', 'Тест 1', 'avatar_path', pg_temp.u(1) || '/a.jpg', 'completed', 1, 'review_count', 1, 'rating', 4.00) then raise exception 'FAIL: открытое желание — нет имени и оценки: %', v; end if;
  if public.gimmi_buyer_card(pg_temp.u(102)) is not null then raise exception 'FAIL: имя автора скрытого желания видно постороннему'; end if;
  if public.gimmi_buyer_card(pg_temp.u(103)) is not null then raise exception 'FAIL: имя автора закрытого желания видно постороннему'; end if;
  if public.gimmi_buyer_card(pg_temp.u(104)) is not null then raise exception 'FAIL: имя автора желания с истёкшим сроком видно постороннему'; end if;
  if public.gimmi_buyer_card(pg_temp.u(1)) is not null then raise exception 'FAIL: функция отвечает на номер человека'; end if;
  if public.gimmi_person_v157(pg_temp.u(1))->>'avatar_path' is null then raise exception 'FAIL: на странице автора открытого желания нет фото'; end if;
  if public.gimmi_person_v157(pg_temp.u(4))->>'avatar_path' is not null then raise exception 'FAIL: фото человека без открытых желаний отдано'; end if;
  perform pg_temp.as_user(2);
  if public.gimmi_buyer_card(pg_temp.u(103))->>'name' is distinct from 'Тест 1' then raise exception 'FAIL: продавец с предложением не видит, чьё желание'; end if;
  perform pg_temp.as_user(1);
  if public.gimmi_buyer_card(pg_temp.u(102))->>'name' is distinct from 'Тест 1' then raise exception 'FAIL: автор не видит себя'; end if;
  perform pg_temp.as_admin();
  insert into hochu_workspace_private.blocks (owner_id, other_id) values (pg_temp.u(1), pg_temp.u(3));
  perform pg_temp.as_user(3);
  if public.gimmi_buyer_card(pg_temp.u(101)) is not null then raise exception 'FAIL: имя видно тому, кого покупатель заблокировал'; end if;
  perform pg_temp.as_admin();
  raise notice 'ok  п. 644: имя и оценка — только автора видимого желания и только вошедшему';
end $$;
rollback;
