-- ГИММИ 164.3.89 (аудит, п. 159): статус продавца. Проверяется: статус берётся из сверки модератора или со слов продавца;
-- самозанятый подаёт заявку без ОГРН и с профилем «Частное лицо»; наружу не уходят ИНН и имя; значок «Проверенная компания» ему не положен.
do $$
declare
  a uuid := gen_random_uuid(); c uuid := gen_random_uuid(); i uuid := gen_random_uuid(); f uuid := gen_random_uuid(); g uuid := gen_random_uuid(); n uuid := gen_random_uuid();
  b uuid := gen_random_uuid(); r uuid := gen_random_uuid(); u uuid; j jsonb; ok boolean;
  c_inn12 constant text := '500100732259'; c_inn10 constant text := '7707083893'; c_ogrn13 constant text := '1027700132195'; c_ogrn15 constant text := '304500116000157';
begin
  if has_function_privilege('anon', 'gimmi_core.seller_status(uuid)', 'execute') or has_function_privilege('authenticated', 'gimmi_core.seller_status(uuid)', 'execute') then
    raise exception 'FAIL внутренняя функция открыта'; end if;
  foreach u in array array[a, c, i, f, g, n, b] loop
    insert into auth.users (id, email, created_at) values (u, 'ss-' || u || '@example.test', now());
    insert into public.profiles (id, display_name, city, seller_type) values (u, 'Имя', 'Екатеринбург', case when u in (c, i, g) then 'business' else 'individual' end)
      on conflict (id) do update set seller_type = excluded.seller_type;
  end loop;
  set local session_replication_role = replica;
  insert into public.hochu_admins (user_id) values (a) on conflict do nothing;
  insert into public.requests (id, buyer_id, title, description, category, city, budget, status, is_hidden) values (r, b, 'Велосипед', 'Городской', 'Спорт', 'Екатеринбург', 20000, 'open', false);
  insert into public.offers (request_id, seller_id, price, description) select r, x, 1000, 'Есть' from unnest(array[c, i, f, g]) x;
  set local session_replication_role = origin;

  -- 1. До проверки — со слов продавца; у кого нет предложений, того в ответе нет.
  j := public.gimmi_seller_status(array[c, i, f, g, n, b]);
  if j -> c::text ->> 's' <> 'business' or j -> f::text ->> 's' <> 'individual' or j ? n::text or j ? b::text then raise exception 'FAIL статус до проверки: %', j; end if;
  if jsonb_typeof(j -> f::text -> 'at') <> 'null' then raise exception 'FAIL дата сверки у непроверенного'; end if;
  if public.gimmi_seller_status(null) <> '{}'::jsonb then raise exception 'FAIL пустой список'; end if;

  -- 2. Заявки: компания, ИП и самозанятый с профилем «Частное лицо».
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  perform public.hochu_verification_submit_v181('company', 'ООО «Пример»', c_inn10, c_ogrn13);
  perform set_config('request.jwt.claims', json_build_object('sub', i, 'role', 'authenticated')::text, true);
  perform public.hochu_verification_submit_v181('ip', 'ИП Пример', c_inn12, c_ogrn15);
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  ok := false; begin perform public.hochu_verification_submit_v181('ip', 'ИП Пример', c_inn12, c_ogrn15); exception when invalid_parameter_value then ok := sqlerrm like '%Магазин / компания%'; end;
  if not ok then raise exception 'FAIL ИП с профилем «Частное лицо»'; end if;
  ok := false; begin perform public.hochu_verification_submit_v181('self', 'Имя Фамилия', c_inn10, ''); exception when invalid_parameter_value then ok := true; end;
  if not ok then raise exception 'FAIL самозанятый с ИНН организации'; end if;
  ok := false; begin perform public.hochu_verification_submit_v181('self', 'Имя Фамилия', '500100732250', ''); exception when invalid_parameter_value then ok := true; end;
  if not ok then raise exception 'FAIL неверная контрольная цифра'; end if;
  perform public.hochu_verification_submit_v181('self', 'Имя Фамилия', c_inn12, 'лишнее');
  if (select ogrn from public.hochu_business_verifications_v181 where seller_id = f) <> '' then raise exception 'FAIL у самозанятого записан ОГРН'; end if;
  if public.gimmi_seller_status(array[f]) -> f::text ->> 's' <> 'individual' then raise exception 'FAIL статус показан до решения модератора'; end if;

  -- 3. Решение модератора.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if not public.hochu_is_admin() then raise exception 'FAIL стенд: модератор не назначен'; end if;
  foreach u in array array[c, i, f] loop perform public.hochu_verification_review_v181(u, 'approve', 'Сверено с открытым реестром', 'ИП и самозанятый — один человек'); end loop; -- п. 569: ИНН повторяется, нужно пояснение
  j := public.gimmi_seller_status(array[c, i, f, g]);
  if j -> c::text ->> 's' <> 'company' or j -> i::text ->> 's' <> 'ip' or j -> f::text ->> 's' <> 'self' or j -> g::text ->> 's' <> 'business' then raise exception 'FAIL статусы: %', j; end if;
  if (j -> f::text ->> 'at')::date <> (now() at time zone 'Europe/Moscow')::date then raise exception 'FAIL дата сверки: %', j; end if;
  if j::text ~ (c_inn10 || '|' || c_inn12 || '|' || c_ogrn13 || '|' || c_ogrn15 || '|Пример|Фамилия') then raise exception 'FAIL в ответе есть реквизиты'; end if;

  -- 4. Значок «Проверенная компания» — только ИП и компании; профиль отдаёт тот же статус, но не ИНН самозанятого.
  if public.gimi_verified_sellers_v140(array[c, i, f, g]) @> array[f] or cardinality(public.gimi_verified_sellers_v140(array[c, i, f, g])) <> 2 then raise exception 'FAIL значок компании'; end if;
  j := public.hochu_seller_reputation_v18(f);
  if j ->> 'seller_status' <> 'self' or (j ->> 'business_verified')::boolean or j::text ~ c_inn12 then raise exception 'FAIL профиль самозанятого: %', j; end if;
  if public.hochu_seller_reputation_v18(c) ->> 'seller_status' <> 'company' then raise exception 'FAIL профиль компании'; end if;

  -- 5. Смена типа профиля отзывает проверку ИП и компании, самозанятого не трогает; отзыв модератора снимает статус.
  update public.profiles set seller_type = 'individual' where id = i;
  if public.gimmi_seller_status(array[i]) -> i::text ->> 's' <> 'individual' or (select status from public.hochu_business_verifications_v181 where seller_id = i) <> 'revoked' then raise exception 'FAIL ИП после смены типа'; end if;
  update public.profiles set seller_type = 'business' where id = f; update public.profiles set seller_type = 'individual' where id = f;
  if public.gimmi_seller_status(array[f]) -> f::text ->> 's' <> 'self' then raise exception 'FAIL самозанятый после смены типа'; end if;
  perform public.hochu_verification_review_v181(f, 'revoke', 'Статус больше не действует');
  if public.gimmi_seller_status(array[f]) -> f::text ->> 's' <> 'individual' then raise exception 'FAIL статус после отзыва'; end if;

  -- 6. В общем запросе ответ тот же, что у отдельного.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.gimmi_batch(jsonb_build_array(jsonb_build_object('n', 'gimmi_seller_status', 'a', jsonb_build_object('p_ids', jsonb_build_array(c, f)))));
  if j -> 0 -> 'd' is distinct from public.gimmi_seller_status(array[c, f]) then raise exception 'FAIL общий запрос: %', j; end if;
  reset role;
  raise notice 'ok seller_status_v164';
end $$;
