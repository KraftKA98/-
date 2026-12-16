-- ГИММИ 156 (AUD-013): права gimmi_home_bootstrap_v156. Синтетические данные, только локальный стенд.
-- Каждая часть ответа сравнивается с прямым вызовом исходной функции (или выборкой под RLS) от той же роли:
-- гость, автор, посторонний пользователь, аккаунт в процессе удаления. Гость и посторонний не получают личных полей.
begin;
set client_min_messages = notice;

create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8156-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.mk_user(n integer) returns uuid language plpgsql as $$ begin
  insert into auth.users (id, email, email_confirmed_at, created_at) values (pg_temp.u(n), 't156-' || n || '@example.invalid', now(), now() - interval '100 days');
  insert into public.profiles (id, display_name, city) values (pg_temp.u(n), 'Тест ' || n, 'Тестоград') on conflict (id) do nothing;
  return pg_temp.u(n); end $$;
create function pg_temp.mk_wish(n integer, buyer uuid, age interval, hidden boolean default false, status text default 'open',
                                expires interval default interval '20 days') returns uuid language plpgsql as $$ begin
  insert into public.requests (id, buyer_id, title, description, category, city, budget, created_at, expires_at, status, is_hidden)
  values (pg_temp.u(n), buyer, 'Желание ' || n, 'Состояние: Новое', 'Канцтовары', 'Тестоград', 500, now() - age, now() + expires, status, hidden);
  return pg_temp.u(n); end $$;
create function pg_temp.as_anon() returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true); end $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
-- Та же выборка, что делает клиент (firstRequestsV138), — под RLS текущей роли.
create function pg_temp.client_feed() returns jsonb language sql as $$
  select coalesce(jsonb_agg(to_jsonb(x.id) order by x.created_at desc, x.id desc), '[]'::jsonb) from (
    select r.id, r.created_at from public.requests r
    where r.status = 'open' and r.is_hidden = false and r.expired_at is null and (r.expires_at is null or r.expires_at > now())
    order by r.created_at desc, r.id desc limit 40) x $$;
create function pg_temp.client_total() returns bigint language sql as $$
  select count(*) from public.requests r
  where r.status = 'open' and r.is_hidden = false and r.expired_at is null and (r.expires_at is null or r.expires_at > now()) $$;
create function pg_temp.boot_feed(b jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(e->'id' order by i), '[]'::jsonb) from jsonb_array_elements(b->'feed'->'rows') with ordinality x(e, i) $$;
-- Прямой вызов от текущей роли; ошибка прямого вызова = null в ответе. Поле now (время ответа) не сравнивается.
create function pg_temp.same(part jsonb, direct_sql text) returns boolean language plpgsql as $$
declare d jsonb;
begin
  begin execute direct_sql into d; exception when others then d := 'null'::jsonb; end;
  if jsonb_typeof(part) = 'object' then part := part - 'now'; end if;
  if jsonb_typeof(d) = 'object' then d := d - 'now'; end if;
  return coalesce(part, 'null'::jsonb) = coalesce(d, 'null'::jsonb);
end $$;
-- Сравнить все части ответа с прямыми вызовами от той же роли.
create function pg_temp.same_as_direct(who text) returns void language plpgsql as $$
declare b jsonb := public.gimmi_home_bootstrap_v156(); act jsonb; cf jsonb; ct bigint;
begin
  -- Динамический SQL: план выборки строится заново под текущую роль (RLS), без кэша планов PL/pgSQL.
  execute 'select pg_temp.client_feed(), pg_temp.client_total()' into cf, ct;
  assert b->>'v' = '156', who || ': версия';
  assert pg_temp.boot_feed(b) = cf, who || ': лента отличается от выборки под RLS ' || pg_temp.boot_feed(b)::text || ' ' || cf::text;
  assert (b->'feed'->>'total')::bigint = ct, who || ': total';
  assert pg_temp.same(b->'trust', 'select public.gimi_trust_stats_v142()'), who || ': trust';
  assert pg_temp.same(b->'corp', 'select public.gimi_corp_list_v145(null)'), who || ': corp';
  assert pg_temp.same(b->'crowd', $q$select public.hochu_crowd_v43('feed', '{"offset":0}'::jsonb)$q$), who || ': crowd';
  assert b->'activity' = 'null'::jsonb or pg_temp.same(b->'activity'->'rows', format('select case when jsonb_array_length(%L::jsonb) > 0 then public.hochu_guidance_v32(''activity'', jsonb_build_object(''ids'', %L::jsonb)) else ''[]''::jsonb end', b->'activity'->'ids', b->'activity'->'ids')), who || ': activity';
  assert b->'activity'->'ids' = pg_temp.boot_feed(b), who || ': activity ids';
end $$;

set session_replication_role = replica;
select count(pg_temp.mk_user(n)) from generate_series(1, 4) n;
select pg_temp.mk_wish(101, pg_temp.u(1), interval '1 hour');                       -- открытое
select pg_temp.mk_wish(102, pg_temp.u(1), interval '2 hours', true);                -- скрытое: видно только автору (но не в ленте)
select pg_temp.mk_wish(103, pg_temp.u(2), interval '3 hours');                      -- корпоративное, компания скрыта
select pg_temp.mk_wish(104, pg_temp.u(2), interval '4 hours', false, 'closed');     -- закрытое
select pg_temp.mk_wish(105, pg_temp.u(2), interval '5 hours', false, 'open', interval '-1 day'); -- истёкшее
insert into gimi_v145_private.corp_requests (request_id, buyer_id, quantity, budget_mode, need_by, company_name, hide_company, inn, contact_name, contact_role)
values (pg_temp.u(103), pg_temp.u(2), 10, 'total', current_date + 30, 'ООО Тайная', true, '7707083893', 'Иван Секретов', 'Закупщик');
insert into public.offers (request_id, seller_id, price, description) values (pg_temp.u(101), pg_temp.u(3), 900, 'Есть в наличии');
insert into hochu_deletion_private.markers (user_id) select pg_temp.u(4) where exists (select 1 from information_schema.columns where table_schema = 'hochu_deletion_private' and table_name = 'markers' and column_name = 'user_id') on conflict do nothing;
set session_replication_role = origin;

-- Гость
select pg_temp.as_anon();
select pg_temp.same_as_direct('гость');
do $$ declare b jsonb := public.gimmi_home_bootstrap_v156(); t text := b::text; begin
  assert b->'roles' = 'null'::jsonb or b->'roles' is null, 'гость: роли';
  assert pg_temp.boot_feed(b) @> to_jsonb(array[pg_temp.u(101)::text]), 'гость: открытое желание в ленте';
  assert not pg_temp.boot_feed(b) @> to_jsonb(array[pg_temp.u(102)::text]), 'гость: скрытое желание в ленте';
  assert not pg_temp.boot_feed(b) @> to_jsonb(array[pg_temp.u(104)::text]), 'гость: закрытое желание в ленте';
  assert not pg_temp.boot_feed(b) @> to_jsonb(array[pg_temp.u(105)::text]), 'гость: истёкшее желание в ленте';
  assert strpos(t, '7707083893') = 0 and strpos(t, 'Иван Секретов') = 0 and strpos(t, 'ООО Тайная') = 0, 'гость получил личные данные корпоративного желания';
  assert not exists (select 1 from jsonb_array_elements(b->'corp') e where e ? 'inn' or e ? 'contact_name' or e ? 'files' or e ? 'mine'), 'гость: личные поля corp';
end $$;

-- Автор корпоративного желания видит свои данные полностью
select pg_temp.as_user(2);
select pg_temp.same_as_direct('автор');
do $$ declare b jsonb := public.gimmi_home_bootstrap_v156(); begin
  assert b->'roles' = '{"admin":false,"owner":false}'::jsonb, 'автор: роли ' || coalesce(b->>'roles', 'null');
  assert exists (select 1 from jsonb_array_elements(b->'corp') e where e->>'id' = pg_temp.u(103)::text and e->>'inn' = '7707083893' and (e->>'mine')::boolean), 'автор: свои поля corp';
end $$;

-- Посторонний пользователь не видит чужое
select pg_temp.as_user(1);
select pg_temp.same_as_direct('посторонний');
do $$ declare b jsonb := public.gimmi_home_bootstrap_v156(); t text := b::text; begin
  assert not pg_temp.boot_feed(b) @> to_jsonb(array[pg_temp.u(102)::text]), 'автор скрытого: скрытое не попадает в ленту';
  assert strpos(t, '7707083893') = 0 and strpos(t, 'Иван Секретов') = 0 and strpos(t, 'ООО Тайная') = 0, 'посторонний получил чужие данные';
end $$;

-- Аккаунт в процессе удаления: как прямая выборка (правило account_deletion_guard_v31)
select pg_temp.as_user(4);
select pg_temp.same_as_direct('удаляемый');

-- Права на функцию: только anon и authenticated, без public
reset role;
do $$ begin
  assert has_function_privilege('anon', 'public.gimmi_home_bootstrap_v156(integer)', 'execute'), 'anon: execute';
  assert has_function_privilege('authenticated', 'public.gimmi_home_bootstrap_v156(integer)', 'execute'), 'authenticated: execute';
  assert (select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid = 'public.gimmi_home_bootstrap_v156(integer)'::regprocedure), 'security definer + search_path';
end $$;
\echo 'home_bootstrap_v156: все проверки пройдены'
rollback;
