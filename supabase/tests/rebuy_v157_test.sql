-- ГИММИ 157.7 (CL2-UX-12): «Купить снова у продавца» — права и логика gimmi_rebuy_v157.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/rebuy_v157_test.sql
\set QUIET on
begin;
create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8157-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
create function pg_temp.as_admin() returns void language plpgsql as $$ begin
  perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;
create function pg_temp.fails(q text, code text) returns boolean language plpgsql as $$ begin
  execute q; return false;
exception when others then return sqlstate = code; end $$;
set session_replication_role = replica;
insert into auth.users (id, email) select pg_temp.u(n), 't157-' || n || '@example.invalid' from generate_series(1, 3) n;
insert into public.profiles (id, display_name, city) select pg_temp.u(n), 'Тест ' || n, 'Екатеринбург' from generate_series(1, 3) n on conflict (id) do nothing;
-- 1 — покупатель, 2 — продавец прошлой сделки, 3 — посторонний.
insert into public.requests (id, buyer_id, title, category, city, budget, status, expires_at) values
  (pg_temp.u(101), pg_temp.u(1), 'Кофе в зёрнах', 'Бакалея', 'Екатеринбург', 1000, 'closed', now() + interval '20 days'),
  (pg_temp.u(102), pg_temp.u(1), 'Кофе в зёрнах', 'Бакалея', 'Екатеринбург', 1000, 'open', now() + interval '20 days'),
  (pg_temp.u(103), pg_temp.u(1), 'Подсвечник латунный', 'Мебель', 'Екатеринбург', 1000, 'open', now() + interval '20 days'),
  (pg_temp.u(104), pg_temp.u(1), 'Чай листовой', 'Напитки', 'Екатеринбург', 1000, 'open', now() + interval '20 days');
insert into public.offers (id, request_id, seller_id, price, description) values (pg_temp.u(201), pg_temp.u(101), pg_temp.u(2), 900, 'Свежая обжарка');
insert into public.deals (id, request_id, offer_id, buyer_id, seller_id, status, completed_at) values (pg_temp.u(301), pg_temp.u(101), pg_temp.u(201), pg_temp.u(1), pg_temp.u(2), 'completed', now());
set session_replication_role = origin;
do $$ begin
  if has_function_privilege('anon', 'public.gimmi_rebuy_v157(uuid,uuid)', 'execute') then raise exception 'FAIL UX-12: гость может звать продавца'; end if;
  perform pg_temp.as_user(3);
  if not pg_temp.fails(format('select public.gimmi_rebuy_v157(%L, %L)', pg_temp.u(301), pg_temp.u(102)), 'P0002') then raise exception 'FAIL UX-12: посторонний позвал продавца по чужой сделке'; end if;
  perform pg_temp.as_user(1);
  if (public.gimmi_rebuy_v157(pg_temp.u(301), pg_temp.u(102))->>'ok')::boolean is not true then raise exception 'FAIL UX-12: покупатель не смог позвать продавца'; end if;
  if (public.gimmi_rebuy_v157(pg_temp.u(301), pg_temp.u(102))->>'already') is distinct from 'true' then raise exception 'FAIL UX-12: повторный вызов создал второе уведомление'; end if;
  if not pg_temp.fails(format('select public.gimmi_rebuy_v157(%L, %L)', pg_temp.u(301), pg_temp.u(101)), 'P0002') then raise exception 'FAIL UX-12: позвали к закрытому желанию'; end if;
  perform pg_temp.as_admin();
  if (select count(*) from public.notifications where recipient_id = pg_temp.u(2) and request_id = pg_temp.u(102)) <> 1 then raise exception 'FAIL UX-12: у продавца не одно уведомление'; end if;
  -- Аудит, п. 652: другое желание (другой раздел) продавцу не навязываем; соседняя категория того же раздела — то же самое.
  perform pg_temp.as_user(1);
  if public.gimmi_rebuy_v157(pg_temp.u(301), pg_temp.u(103)) is distinct from '{"ok": false, "reason": "other"}'::jsonb then raise exception 'FAIL п. 652: продавца кофе позвали к подсвечнику'; end if;
  if (public.gimmi_rebuy_v157(pg_temp.u(301), pg_temp.u(104))->>'ok')::boolean is not true then raise exception 'FAIL п. 652: соседняя категория того же раздела отклонена'; end if;
  perform pg_temp.as_admin();
  if exists (select 1 from public.notifications where recipient_id = pg_temp.u(2) and request_id = pg_temp.u(103)) then raise exception 'FAIL п. 652: уведомление о чужом разделе ушло'; end if;
  raise notice 'ok  UX-12: покупатель зовёт продавца своей сделки один раз; посторонний и гость — нет';
end $$;
rollback;
