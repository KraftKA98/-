-- ГИММИ 164 (новый аудит, п. 420): состояние своего аккаунта — ограничение, причина, правило, срок пересмотра.
-- Всё в одной транзакции и откатывается.
\set QUIET on
begin;
create function pg_temp.u(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8420-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
set session_replication_role = replica;
do $$ declare n integer; begin
  for n in 1..3 loop
    insert into auth.users (id, email, email_confirmed_at, created_at) values (pg_temp.u(n), 't420-' || n || '@example.invalid', now(), now() - interval '90 days');
    insert into public.profiles (id, display_name, city) values (pg_temp.u(n), 'Тест ' || n, 'Екатеринбург') on conflict (id) do nothing;
  end loop;
  insert into public.hochu_admins (user_id) values (pg_temp.u(3)) on conflict do nothing;
end $$;
set session_replication_role = origin;

do $$ begin
  if has_function_privilege('anon', 'public.gimmi_account_state()', 'execute') then raise exception 'FAIL гостю доступно состояние аккаунта'; end if;
  if not has_function_privilege('authenticated', 'public.gimmi_account_state()', 'execute') then raise exception 'FAIL вошедшему состояние недоступно'; end if;
  if has_table_privilege('authenticated', 'public.hochu_suspensions', 'select') and exists (select 1 from pg_policies where tablename = 'hochu_suspensions' and cmd in ('SELECT', 'ALL') and permissive = 'PERMISSIVE')
    then raise exception 'FAIL таблица ограничений читается напрямую'; end if;
end $$;

-- 1. Обычный аккаунт: ограничения нет, лишних сведений нет.
select pg_temp.as_user(1);
do $$ declare j jsonb := public.gimmi_account_state(); begin
  if j <> '{"restricted": false}'::jsonb then raise exception 'FAIL обычный аккаунт: %', j; end if;
end $$;

-- 2. Модератор ограничил аккаунт 1 с пунктом правил и пояснением.
select pg_temp.as_user(3);
select public.gimmi_moderate('user', pg_temp.u(1), true, 'talk', 'Оскорбления в переписке');
select pg_temp.as_user(1);
do $$ declare j jsonb := public.gimmi_account_state(); n integer; begin
  if (j->>'restricted')::boolean is not true then raise exception 'FAIL ограничение не видно владельцу: %', j; end if;
  if j->>'reason' <> 'Оскорбления в переписке' then raise exception 'FAIL нет пояснения: %', j; end if;
  if j->>'rule' not like '%Общение%' or coalesce(j->>'rule_url', '') = '' then raise exception 'FAIL нет пункта правил: %', j; end if;
  if (j->>'review_at')::timestamptz <> (j->>'since')::timestamptz + interval '90 days' then raise exception 'FAIL срок пересмотра не 90 дней: %', j; end if;
  -- ни модератора, ни жалобщика: только шесть известных полей
  if (select array_agg(k order by k) from jsonb_object_keys(j) k) <> array['reason', 'restricted', 'review_at', 'rule', 'rule_url', 'since'] then raise exception 'FAIL лишние сведения: %', j; end if;
  if j::text like '%' || pg_temp.u(3)::text || '%' then raise exception 'FAIL в ответе есть модератор'; end if;
  -- уведомление по-русски осталось
  select count(*) into n from public.notifications where recipient_id = pg_temp.u(1) and title = 'Аккаунт ограничен';
  if n <> 1 then raise exception 'FAIL уведомление об ограничении: %', n; end if;
end $$;

-- 3. Чужое состояние не видно: аккаунт 2 получает только своё.
select pg_temp.as_user(2);
do $$ declare j jsonb := public.gimmi_account_state(); begin
  if j <> '{"restricted": false}'::jsonb then raise exception 'FAIL посторонний видит чужое ограничение: %', j; end if;
end $$;

-- 4. Ограниченный не публикует (прежний отказ базы), но возразить может: обращение в поддержку создаётся.
select pg_temp.as_user(1);
do $$ declare n integer; begin
  begin
    insert into public.requests (buyer_id, title, category, city, budget) values (pg_temp.u(1), 'Желание ограниченного', 'Электроника', 'Екатеринбург', 1000);
    raise exception 'FAIL ограниченный опубликовал желание';
  exception when insufficient_privilege then
    if sqlerrm <> 'Account is restricted' then raise exception 'FAIL другой отказ: %', sqlerrm; end if;
  end;
  select count(*) into n from public.requests where buyer_id = pg_temp.u(1);
  if n <> 0 then raise exception 'FAIL желание всё же создано'; end if;
  perform public.hochu_service_v30('ticket_create', jsonb_build_object('id', pg_temp.u(700), 'subject', 'Возражение на ограничение аккаунта', 'category', 'account', 'body', 'Прошу пересмотреть ограничение: нарушения не было.'));
end $$;
reset role;
do $$ begin
  if not exists (select 1 from hochu_service_private.tickets where id = pg_temp.u(700) and owner_id = pg_temp.u(1) and category = 'account') then raise exception 'FAIL обращение ограниченного не создано'; end if;
end $$;

-- 5. Повторное решение модератора сдвигает срок пересмотра; снятие — ограничения нет.
select pg_temp.as_user(3);
select public.gimmi_moderate('user', pg_temp.u(1), true, 'talk', 'Оставлено после пересмотра');
select pg_temp.as_user(1);
do $$ declare j jsonb := public.gimmi_account_state(); begin
  if j->>'reason' <> 'Оставлено после пересмотра' or (j->>'review_at')::timestamptz < now() + interval '89 days' then raise exception 'FAIL пересмотр не сдвинул срок: %', j; end if;
end $$;
select pg_temp.as_user(3);
select public.gimmi_moderate('user', pg_temp.u(1), false, null, 'Снято после возражения');
select pg_temp.as_user(1);
do $$ declare j jsonb := public.gimmi_account_state(); begin
  if j <> '{"restricted": false}'::jsonb then raise exception 'FAIL после снятия ограничение осталось: %', j; end if;
end $$;
reset role;
select 'account_state_v164: ok' as result;
rollback;
