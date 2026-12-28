-- Аудит 643–741, п. 664: сводка для продавцов — срединный бюджет открытых желаний; одно желание на миллиард его не двигает.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d <база> -f supabase/tests/seller_numbers_test.sql
\set QUIET on
begin;
create function pg_temp.sum_of(p_cats text[]) returns jsonb language sql as $$
  select public.gimi_catalog_v138(jsonb_build_object('seller', true, 'sort', 'new', 'categories', to_jsonb(p_cats)), 0) -> 'summary' $$;
set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-4000-8664-000000000001', 't664@example.invalid');
insert into public.profiles (id, display_name, city) values ('00000000-0000-4000-8664-000000000001', 'Тест', 'Пермь') on conflict (id) do nothing;
insert into public.requests (buyer_id, title, category, city, budget, status, is_hidden, expires_at)
  select '00000000-0000-4000-8664-000000000001', 'Проверка ' || b, case when b <= 5000 then 'Туризм и походы' else 'Диваны и кресла' end, 'Пермь', b, 'open', false, now() + interval '20 days'
    from unnest(array[1000, 2000, 5000, 15500, 20000, 30000, 40000]) b;
insert into public.requests (buyer_id, title, category, city, budget, status, is_hidden, expires_at)
  values ('00000000-0000-4000-8664-000000000001', 'Скрытое желание', 'Туризм и походы', 'Пермь', 900000, 'open', true, now() + interval '20 days');
set session_replication_role = origin;
do $$ declare v jsonb; begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true);
  v := pg_temp.sum_of(array['Туризм и походы', 'Диваны и кресла']);
  if (v->>'usual')::numeric is distinct from 15500 then raise exception 'FAIL: срединный бюджет семи желаний — 15 500: %', v; end if;
  if (v->>'budget')::numeric is distinct from 113500 then raise exception 'FAIL: прежняя сумма нужна уже выложенному сайту: %', v; end if;
  v := pg_temp.sum_of(array['Туризм и походы']);
  if (v->>'usual')::numeric is distinct from 2000 then raise exception 'FAIL: по категории — своя середина, скрытое желание не считается: %', v; end if;
  perform set_config('role', 'postgres', true); perform set_config('session_replication_role', 'replica', true);
  insert into public.requests (buyer_id, title, category, city, budget, status, is_hidden, expires_at)
    values ('00000000-0000-4000-8664-000000000001', 'Миллиард', 'Диваны и кресла', 'Пермь', 999999999, 'open', false, now() + interval '20 days');
  perform set_config('session_replication_role', 'origin', true); perform set_config('role', 'anon', true);
  v := pg_temp.sum_of(array['Туризм и походы', 'Диваны и кресла']);
  if (v->>'usual')::numeric > 20000 then raise exception 'FAIL: желание на миллиард сдвинуло обычный бюджет: %', v; end if;
  perform set_config('role', 'postgres', true);
  raise notice 'ok  п. 664: срединный бюджет — общий и по категории, миллиард его не двигает';
end $$;
rollback;
