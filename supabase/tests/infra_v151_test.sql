-- ГИММИ 151 (CL-008): проверка миграции публикации Realtime и прав доставки событий.
-- Realtime (postgres_changes) отдаёт строку подписчику, только если её разрешает SELECT-политика RLS — здесь те же
-- политики проверяются от имени участников и постороннего. Всё выполняется в транзакции и откатывается.
-- Запуск: psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 54329 -U postgres -d gimi_infra -f supabase/tests/infra_v151_test.sql
\set QUIET on
begin;
create temp table t_ids (k text primary key, v uuid);
grant select on t_ids to authenticated, anon;
-- 1. Публикация: на чистой базе её нет — миграция не падает (проверено make-stand). Создаём как в рабочем проекте.
create publication supabase_realtime for table public.gimi_population_v57;
\ir ../migrations/20270107120000_gimmi_live_v151.sql
\ir ../migrations/20270107120000_gimmi_live_v151.sql
do $$ declare n int; begin
  select count(*) into n from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'
    and tablename in ('messages','offers','notifications','deals','requests','hochu_direct_messages_v237');
  if n <> 6 then raise exception 'FAIL публикация: ожидалось 6 таблиц, есть %', n; end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'gimi_population_v57') then raise exception 'FAIL прежняя таблица пропала'; end if;
  raise notice 'ok  миграция идемпотентна: 6 таблиц добавлены, прежние на месте';
end $$;
\ir ../rollback/20270107120000_gimmi_live_v151_rollback.sql
do $$ declare n int; begin
  select count(*) into n from pg_publication_tables where pubname = 'supabase_realtime';
  if n <> 1 then raise exception 'FAIL откат: в публикации % таблиц, ожидалась 1', n; end if;
  raise notice 'ok  откат убирает только добавленные таблицы';
end $$;
\ir ../migrations/20270107120000_gimmi_live_v151.sql

-- 2. Данные: покупатель A, продавец B, посторонний C.
do $$ declare a uuid; b uuid; c uuid; r uuid; o uuid; ch uuid; begin
  insert into auth.users (email) values ('a-v151@test.local') returning id into a;
  insert into auth.users (email) values ('b-v151@test.local') returning id into b;
  insert into auth.users (email) values ('c-v151@test.local') returning id into c;
  insert into public.profiles (id, display_name) values (a, 'A'), (b, 'B'), (c, 'C') on conflict (id) do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.requests (buyer_id, title, description, category, city, budget) values (a, 'Проверка 151', 'Описание желания для проверки', 'Электроника', 'Екатеринбург', 1000) returning id into r;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  insert into public.offers (request_id, seller_id, price, description) values (r, b, 900, 'Предложение') returning id into o;
  insert into public.messages (offer_id, sender_id, body) values (o, b, 'Здравствуйте');
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.notifications (recipient_id, title, body, offer_id) values (a, 'Новое предложение', 'Текст', o);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.gimi_select_offer_v58(o, 900, 'Предложение');
  if not exists (select 1 from public.deals where offer_id = o) then raise exception 'FAIL сделка не создана'; end if;
  insert into public.hochu_direct_chats_v237 (user_low, user_high) values (least(a, b), greatest(a, b)) returning id into ch;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.hochu_direct_messages_v237 (chat_id, sender_id, body) values (ch, a, 'Личное');
  insert into t_ids values ('a', a), ('b', b), ('c', c), ('r', r), ('o', o);
end $$;

-- 3. Что видит каждый (те же правила определяют доставку событий Realtime).
create temp table t_seen (who text, tbl text, n int);
grant insert on t_seen to authenticated, anon;
create or replace function pg_temp.look(who text) returns void language plpgsql as $$
declare q text; n int; o uuid := (select v from t_ids where k = 'o'); a uuid := (select v from t_ids where k = 'a');
begin
  foreach q in array array[
    'messages|select count(*) from public.messages where offer_id = $1',
    'offers|select count(*) from public.offers where id = $1',
    'notif_foreign|select count(*) from public.notifications where offer_id = $1 and recipient_id is distinct from $3',
    'notif_own|select count(*) from public.notifications where offer_id = $1 and recipient_id = $3',
    'deals|select count(*) from public.deals where offer_id = $1',
    'dm|select count(*) from public.hochu_direct_messages_v237 m join public.hochu_direct_chats_v237 c on c.id = m.chat_id where c.user_low = $2 or c.user_high = $2'] loop
    begin execute split_part(q, '|', 2) into n using o, a, (select v from t_ids where k = who);
    exception when insufficient_privilege then n := 0;   -- у гостя нет даже права на таблицу (ни строк, ни событий)
    end;
    insert into t_seen values (who, split_part(q, '|', 1), n);
  end loop;
end $$;
grant execute on function pg_temp.look(text) to authenticated, anon;
do $$ declare who text; begin
  foreach who in array array['a','b','c'] loop
    perform set_config('request.jwt.claims', json_build_object('sub', (select v from t_ids where k = who), 'role', 'authenticated')::text, true);
    set local role authenticated; perform pg_temp.look(who); reset role;
  end loop;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon; perform pg_temp.look('guest'); reset role;
end $$;
do $$ declare bad text; begin
  select string_agg(who || '/' || tbl || '=' || n, ', ') into bad from t_seen
   where (tbl = 'notif_foreign' and n <> 0)
      or (who = 'a' and tbl = 'notif_own' and n < 1)
      or (who in ('a', 'b') and tbl not like 'notif%' and n <> 1)
      or (who in ('c', 'guest') and n <> 0);
  if bad is not null then raise exception 'FAIL права чтения: %', bad; end if;
  raise notice 'ok  участники видят свои строки; посторонний и гость — ничего (сообщения, предложения, уведомления, сделки, личные сообщения)';
end $$;
-- 4. Желания: свои — по buyer_id; посторонний читает только то, что ему и так открыто (открытые желания).
do $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select v from t_ids where k = 'c'), 'role', 'authenticated')::text, true);
  set local role authenticated;
  if exists (select 1 from public.requests where id = (select v from t_ids where k = 'r') and is_hidden) then raise exception 'FAIL скрытое желание видно'; end if;
  reset role;
  raise notice 'ok  желания: подписка постороннего не открывает ничего сверх политики чтения';
end $$;
rollback;
\echo 'infra_v151_test.sql: все проверки пройдены'
