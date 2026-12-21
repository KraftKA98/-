-- ГИММИ 164.3.1 (аудит, п. 263): число подходящих подписок продавцов видит только автор желания.
do $$
declare b uuid := gen_random_uuid(); s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); x uuid := gen_random_uuid(); r uuid := gen_random_uuid(); n integer;
begin
  insert into auth.users (id, email, created_at) values (b, 'wr-b-' || b || '@example.test', now()), (s1, 'wr-1-' || s1 || '@example.test', now()),
    (s2, 'wr-2-' || s2 || '@example.test', now()), (x, 'wr-x-' || x || '@example.test', now());
  set local session_replication_role = replica;  -- без триггеров: проверяется только подсчёт и доступ
  insert into public.requests (id, buyer_id, title, description, category, city, budget, status, is_hidden)
  values (r, b, 'Охват', 'Проверка охвата', 'Электроника', 'Екатеринбург', 1000, 'open', false);
  insert into public.seller_subscriptions (seller_id, category, city, enabled) values
    (s1, 'Электроника', '', true), (s2, 'Электроника', 'екатеринбург', true), (x, 'Электроника', 'Москва', true), (b, 'Электроника', '', true);
  set local session_replication_role = origin;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  n := public.gimmi_wish_reach(r);
  if n is distinct from 2 then raise exception 'FAIL автор видит %, ожидалось 2', n; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  if public.gimmi_wish_reach(r) is not null then raise exception 'FAIL посторонний видит охват чужого желания'; end if;

  if has_function_privilege('anon', 'public.gimmi_wish_reach(uuid)', 'execute') then raise exception 'FAIL anon может вызвать'; end if;
  if not has_function_privilege('authenticated', 'public.gimmi_wish_reach(uuid)', 'execute') then raise exception 'FAIL authenticated не может вызвать'; end if;
  raise notice 'ok wish_reach_v164';
end $$;
