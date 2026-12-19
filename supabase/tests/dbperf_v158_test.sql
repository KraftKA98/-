-- ГИММИ 158 (AUDIT-020, AUDIT-021): запись без пересчёта «Сообщества» и рассылка сохранённых поисков через диспетчер.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/dbperf_v158_test.sql
\set QUIET on
begin;
do $$
declare a uuid; b uuid; r uuid; n int;
begin
  if exists (select 1 from pg_trigger where tgname like 'gimi_population%') then raise exception 'FAIL триггеры пересчёта «Сообщества» остались'; end if;
  if not exists (select 1 from gimmi_ops_v151.tasks where name = 'gimi-population-v158' and enabled) then raise exception 'FAIL нет задачи пересчёта'; end if;
  raise notice 'ok  «Сообщество»: пересчёт — задача диспетчера, не триггер';

  insert into auth.users (email) values ('a-p158@test.local') returning id into a;
  insert into auth.users (email) values ('b-p158@test.local') returning id into b;
  insert into public.profiles (id, display_name, city) values (a, 'Тест A', 'Москва'), (b, 'Тест B', 'Москва') on conflict (id) do nothing;
  insert into public.saved_searches (user_id, name, query, query_keys) values (b, 'Велосипед', 'велосипед', '{велосипед}');
  -- Поиск сохранён раньше желания (триггер защиты ставит время вставки — сдвигаем без триггеров).
  set local session_replication_role = replica;
  update public.saved_searches set created_at = now() - interval '1 hour' where user_id = b;
  set local session_replication_role = origin;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.requests (buyer_id, title, description, category, city, budget)
    values (a, 'Велосипед городской', 'Нужен велосипед для города', 'Спорт', 'Москва', 20000) returning id into r;
  if not exists (select 1 from hochu_search_private.pending_v158 where request_id = r) then raise exception 'FAIL желание не в очереди'; end if;
  if exists (select 1 from public.notifications where recipient_id = b and request_id = r) then raise exception 'FAIL уведомление создано в транзакции автора'; end if;
  perform hochu_search_private.process_pending_v158();
  select count(*) into n from public.notifications where recipient_id = b and request_id = r;
  if n <> 1 then raise exception 'FAIL после диспетчера уведомлений: %', n; end if;
  if exists (select 1 from hochu_search_private.pending_v158 where request_id = r) then raise exception 'FAIL очередь не очищена'; end if;
  update public.requests set description = 'Нужен велосипед для города, можно б/у' where id = r;
  perform hochu_search_private.process_pending_v158();
  select count(*) into n from public.notifications where recipient_id = b and request_id = r;
  if n <> 1 then raise exception 'FAIL повторное уведомление после правки: %', n; end if;
  raise notice 'ok  сохранённый поиск: очередь, одно уведомление, без повторов';
end $$;
rollback;
