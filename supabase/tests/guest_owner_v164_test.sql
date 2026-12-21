-- ГИММИ 164.3.31 (аудит, п. 137): гость не получает идентификатор автора желания — ни из таблицы, ни из каталога и главной.
do $$
declare b uuid := gen_random_uuid(); s uuid := gen_random_uuid(); q uuid := gen_random_uuid(); j jsonb; ok boolean; n integer;
begin
  set local session_replication_role = replica;  -- без триггеров: проверяются только права и выдача
  insert into auth.users (id, email, created_at) values (b, 'go-b-' || b || '@example.test', now()), (s, 'go-s-' || s || '@example.test', now());
  insert into public.requests (id, buyer_id, title, description, category, city, budget, status, is_hidden)
  values (q, b, 'Проверка автора', 'Проверка выдачи автора гостю', 'Электроника', 'Москва', 1000, 'open', false);
  set local session_replication_role = origin;

  -- Гость: таблица без buyer_id, остальные столбцы читаются, RLS по-прежнему действует.
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  select count(*) into n from public.requests where id = q;
  if n <> 1 then raise exception 'FAIL гость не видит открытое желание'; end if;
  begin perform r.buyer_id from public.requests r where r.id = q; ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL гость прочитал buyer_id из таблицы'; end if;
  j := public.gimi_catalog_v138(jsonb_build_object('terms', jsonb_build_array('проверка автора')), 0);
  if jsonb_array_length(j -> 'items') < 1 then raise exception 'FAIL каталог гостя пуст: %', j; end if;
  if exists (select 1 from jsonb_array_elements(j -> 'items') i where coalesce(i ->> 'buyer_id', '-') <> '') then raise exception 'FAIL каталог отдал гостю автора'; end if;
  j := public.gimmi_home_bootstrap_v156(40);
  if exists (select 1 from jsonb_array_elements(j #> '{feed,rows}') i where coalesce(i ->> 'buyer_id', '-') <> '') then raise exception 'FAIL главная отдала гостю автора'; end if;
  if public.gimmi_request_owner(q) is not null then raise exception 'FAIL функция автора ответила гостю'; end if;
  -- Без права на buyer_id запрос гостя к хранилищу не падает (правило фото желаний не читает столбец от его имени).
  perform count(*) from storage.objects where bucket_id = 'hochu-request-images';
  reset role;

  -- Вошедший: автор есть в каталоге и на главной, фильтр «без своих» и блокировка работают.
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.gimi_catalog_v138(jsonb_build_object('terms', jsonb_build_array('проверка автора')), 0);
  if not exists (select 1 from jsonb_array_elements(j -> 'items') i where (i ->> 'buyer_id')::uuid = b) then raise exception 'FAIL вошедший не получил автора'; end if;
  j := public.gimi_catalog_v138(jsonb_build_object('terms', jsonb_build_array('проверка автора'), 'blocked', jsonb_build_array(b)), 0);
  if exists (select 1 from jsonb_array_elements(j -> 'items') i where i ->> 'id' = q::text) then raise exception 'FAIL блокировка автора не действует'; end if;
  j := public.gimmi_home_bootstrap_v156(40);
  if not exists (select 1 from jsonb_array_elements(j #> '{feed,rows}') i where (i ->> 'buyer_id')::uuid = b) then raise exception 'FAIL главная не отдала автора вошедшему'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.gimi_catalog_v138(jsonb_build_object('terms', jsonb_build_array('проверка автора'), 'seller', true), 0);
  if exists (select 1 from jsonb_array_elements(j -> 'items') i where i ->> 'id' = q::text) then raise exception 'FAIL продавцу показано своё желание'; end if;
  reset role;

  set local session_replication_role = replica;
  delete from public.requests where id = q;
  delete from auth.users where id in (b, s);
  raise notice 'ok guest_owner_v164';
end $$;
