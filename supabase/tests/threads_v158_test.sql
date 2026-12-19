-- ГИММИ 158 (AUDIT-037): список переписок — у каждого предложения собеседник, последняя реплика и время;
-- посторонний и гость ничего не получают. Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/threads_v158_test.sql
\set QUIET on
begin;
create temp table ids_t158 (k text primary key, id uuid);
grant all on ids_t158 to anon, authenticated;
do $$
declare b uuid; s1 uuid; s2 uuid; x uuid; r uuid; o1 uuid; o2 uuid;
begin
  insert into auth.users (email) values ('b-t158@test.local') returning id into b;
  insert into auth.users (email) values ('s1-t158@test.local') returning id into s1;
  insert into auth.users (email) values ('s2-t158@test.local') returning id into s2;
  insert into auth.users (email) values ('x-t158@test.local') returning id into x;
  insert into public.profiles (id, display_name, city) values (b, 'Анна', 'Москва'), (s1, 'Велолавка', 'Москва'), (s2, '  ', 'Москва'), (x, 'Чужой', 'Москва')
    on conflict (id) do update set display_name = excluded.display_name;
  set local session_replication_role = replica;  -- подготовка без антиспама и уведомлений
  insert into public.requests (buyer_id, title, description, category, city, budget)
    values (b, 'Велосипед', 'Городской', 'Спорт', 'Москва', 15000) returning id into r;
  insert into public.offers (request_id, seller_id, price, description) values (r, s1, 14000, 'Есть') returning id into o1;
  insert into public.offers (request_id, seller_id, price, description) values (r, s2, 13000, 'Есть') returning id into o2;
  insert into public.messages (offer_id, sender_id, body, created_at) values
    (o1, b, 'Есть рама M?', now() - interval '2 hours'), (o1, s1, 'Да, есть. ' || repeat('я', 200), now() - interval '1 hour');
  set local session_replication_role = origin;
  insert into ids_t158 values ('b', b), ('s1', s1), ('x', x), ('o1', o1), ('o2', o2);
end $$;
set local role authenticated;
do $$
declare b uuid := (select id from ids_t158 where k = 'b'); s1 uuid := (select id from ids_t158 where k = 's1'); x uuid := (select id from ids_t158 where k = 'x');
  o1 uuid := (select id from ids_t158 where k = 'o1'); o2 uuid := (select id from ids_t158 where k = 'o2'); t record; n int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.gimmi_offer_threads_v158();
  if n <> 2 then raise exception 'FAIL покупатель видит % переписок, а не 2', n; end if;
  select * into t from public.gimmi_offer_threads_v158() limit 1;
  if t.offer_id <> o1 then raise exception 'FAIL первой должна идти переписка с последней репликой'; end if;
  if t.other_name <> 'Велолавка' or t.my_role <> 'buyer' or t.last_mine or t.last_at is null then raise exception 'FAIL строка покупателя: %', t; end if;
  if length(t.last_body) <> 140 then raise exception 'FAIL текст не обрезан до 140 символов: %', length(t.last_body); end if;
  select * into t from public.gimmi_offer_threads_v158() where offer_id = o2;
  if t.other_name is not null or t.last_body is not null then raise exception 'FAIL пустое имя и переписка без сообщений: %', t; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', s1, 'role', 'authenticated')::text, true);
  select * into t from public.gimmi_offer_threads_v158();
  if t.offer_id <> o1 or t.other_id <> b or t.my_role <> 'seller' or (select count(*) from public.gimmi_offer_threads_v158()) <> 1 then raise exception 'FAIL строка продавца: %', t; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.gimmi_offer_threads_v158()) then raise exception 'FAIL посторонний видит чужие переписки'; end if;
  perform set_config('request.jwt.claims', '', true);
end $$;
reset role;
set local role anon;
do $$ begin
  perform public.gimmi_offer_threads_v158();
  raise exception 'FAIL гостю функция доступна';
exception when insufficient_privilege then null;
end $$;
reset role;
select 'ok threads_v158: участники видят собеседника и последнюю реплику, посторонние и гости — нет';
rollback;
