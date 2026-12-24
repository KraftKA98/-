-- ГИММИ 164.3.66 (аудит, п. 114): снимок аккаунта, списки для «живых» обновлений и общий запрос мелких чтений.
-- Проверяется: ответы те же, что у отдельных запросов под RLS; чужого не видно; перечень закрыт; ошибка одного вызова
-- не мешает остальным; гостю функции недоступны.
do $$
declare
  b uuid := gen_random_uuid(); s uuid := gen_random_uuid(); x uuid := gen_random_uuid();
  r uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); o uuid := gen_random_uuid(); ox uuid := gen_random_uuid();
  j jsonb; k jsonb; f text; n integer; ok boolean;
begin
  foreach f in array array['public.gimmi_account_snapshot()', 'public.gimmi_live_scope()', 'public.gimmi_batch(jsonb)'] loop
    if has_function_privilege('anon', f, 'execute') then raise exception 'FAIL гость может вызвать %', f; end if;
    if not has_function_privilege('authenticated', f, 'execute') then raise exception 'FAIL вошедший не может вызвать %', f; end if;
    if (select p.prosecdef from pg_proc p where p.oid = f::regprocedure) then raise exception 'FAIL % не SECURITY INVOKER', f; end if;
  end loop;

  insert into auth.users (id, email, created_at) values (b, 'bt-b-' || b || '@example.test', now()), (s, 'bt-s-' || s || '@example.test', now()), (x, 'bt-x-' || x || '@example.test', now());
  insert into public.profiles (id, display_name, city) values (b, 'Покупатель', 'Екатеринбург'), (s, 'Продавец', 'Екатеринбург'), (x, 'Посторонний', 'Москва') on conflict (id) do nothing;
  set local session_replication_role = replica;
  insert into public.requests (id, buyer_id, title, description, category, city, budget, status, is_hidden) values
    (r, b, 'Велосипед', 'Городской', 'Спорт', 'Екатеринбург', 20000, 'open', false),
    (r2, x, 'Самокат', 'Скрытое чужое', 'Спорт', 'Екатеринбург', 9000, 'closed', false);
  insert into public.offers (id, request_id, seller_id, price, description) values (o, r, s, 18000, 'Есть в наличии'), (ox, r2, x, 5000, 'Чужое предложение');
  insert into public.offer_images (offer_id, path) values (o, s || '/a.jpg'), (ox, x || '/b.jpg');
  insert into public.notifications (recipient_id, title, body, request_id) values (b, 'Новое предложение', 'Продавец предложил цену', r), (x, 'Чужое', 'Чужое', r2);
  insert into public.seller_subscriptions (seller_id, category, city, enabled) values (s, 'Спорт', '', true), (x, 'Спорт', '', true);
  set local session_replication_role = origin;

  -- 1. Снимок покупателя: ответы те же, что у отдельных запросов под его правами.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.gimmi_account_snapshot();
  if j ->> 'uid' <> b::text or (j -> 'profile' ->> 'id') <> b::text then raise exception 'FAIL снимок: чей аккаунт %', j -> 'uid'; end if;
  if jsonb_array_length(j -> 'offers') <> 1 or (j -> 'offers' -> 0 ->> 'id') <> o::text then raise exception 'FAIL снимок: предложения %', j -> 'offers'; end if;
  if jsonb_array_length(j -> 'images') <> 1 then raise exception 'FAIL снимок: фото %', j -> 'images'; end if;
  if jsonb_array_length(j -> 'own') <> 1 or (j ->> 'ownTotal')::int <> 1 then raise exception 'FAIL снимок: свои желания'; end if;
  if jsonb_array_length(j -> 'notices') <> 1 or (j ->> 'unread')::int <> 1 then raise exception 'FAIL снимок: уведомления %', j -> 'notices'; end if;
  if jsonb_array_length(j -> 'linked') <> 0 then raise exception 'FAIL снимок: своё желание пришло дважды'; end if;
  if (j ->> 'admin')::boolean or (j ->> 'owner')::boolean then raise exception 'FAIL снимок: роли'; end if;
  if j -> 'states' is distinct from public.gimi_states_v121() then raise exception 'FAIL снимок: статусы'; end if;
  if j::text like '%Чужое%' then raise exception 'FAIL снимок: видны чужие данные'; end if;
  k := (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc, t.id), '[]') from (select id, request_id, seller_id, price, description, created_at, valid_until from public.offers) t);
  if j -> 'offers' is distinct from k then raise exception 'FAIL снимок: предложения не совпали с прямым запросом'; end if;
  k := public.gimmi_live_scope();
  if k <> jsonb_build_object('req', jsonb_build_array(r), 'offer', jsonb_build_array(o), 'chat', '[]'::jsonb) then raise exception 'FAIL списки покупателя: %', k; end if;

  -- 2. Общий запрос: порядок, совпадение с прямым вызовом, закрытый перечень, ошибка одного не мешает остальным.
  k := public.gimmi_batch(jsonb_build_array(
    jsonb_build_object('n', 'gimmi_wish_reach', 'a', jsonb_build_object('p_request', r)),
    jsonb_build_object('n', 'gimi_verified_sellers_v140', 'a', jsonb_build_object('p_ids', jsonb_build_array(s))),
    jsonb_build_object('n', 'hochu_questions_v249', 'a', jsonb_build_object('p_request_id', 'не-uuid')),
    jsonb_build_object('n', 'hochu_social_v27', 'a', jsonb_build_object('p_action', 'ad_get', 'p_data', jsonb_build_object('request_id', r))),
    jsonb_build_object('n', 'hochu_social_v27', 'a', jsonb_build_object('p_action', 'draft_delete', 'p_data', '{}'::jsonb)),
    jsonb_build_object('n', 'hochu_social_v27', 'a', '{}'::jsonb),
    jsonb_build_object('n', 'gimi_offer_send_v119', 'a', '{}'::jsonb),
    jsonb_build_object('n', 'gimmi_wish_reach', 'a', jsonb_build_object('p_request', r, 'p_other', 1)),
    jsonb_build_object('n', 'gimmi_offer_threads_v158'),
    jsonb_build_object('n', 'gimi_corp_list_v145', 'a', jsonb_build_object('p_ids', null)),
    jsonb_build_object('x', 1)));
  if jsonb_array_length(k) <> 11 then raise exception 'FAIL ответов %', jsonb_array_length(k); end if;
  if k -> 0 -> 'd' is distinct from to_jsonb(public.gimmi_wish_reach(r)) then raise exception 'FAIL охват %', k -> 0; end if;
  if k -> 1 -> 'd' is distinct from to_jsonb(public.gimi_verified_sellers_v140(array[s])) then raise exception 'FAIL список id %', k -> 1; end if;
  if k -> 2 -> 'e' ->> 'code' <> '22P02' then raise exception 'FAIL ошибка вызова %', k -> 2; end if;
  if k -> 3 -> 'd' is distinct from public.hochu_social_v27('ad_get', jsonb_build_object('request_id', r)) then raise exception 'FAIL действие %', k -> 3; end if;
  foreach n in array array[4, 5, 6, 7, 10] loop
    if k -> n is distinct from '{"skip": true}'::jsonb then raise exception 'FAIL вызов % должен быть пропущен: %', n, k -> n; end if;
  end loop;
  if jsonb_typeof(k -> 8 -> 'd') <> 'array' or jsonb_array_length(k -> 8 -> 'd') <> 1 then raise exception 'FAIL таблица %', k -> 8; end if;
  if k -> 9 -> 'd' is distinct from public.gimi_corp_list_v145(null) then raise exception 'FAIL null-список %', k -> 9; end if;
  -- 164.3.83 (п. 073, 114): список дел, пропущенные звонки, остаток публикаций и подсказка бюджета — тоже вместе; записи этих функций по-прежнему нет.
  k := public.gimmi_batch(jsonb_build_array(
    jsonb_build_object('n', 'hochu_outcomes_v33', 'a', jsonb_build_object('p_action', 'actions', 'p_data', jsonb_build_object('offset', 0))),
    jsonb_build_object('n', 'hochu_attention_calls_v53', 'a', jsonb_build_object('p_action', 'list', 'p_data', '{}'::jsonb)),
    jsonb_build_object('n', 'gimi_journey_v59', 'a', jsonb_build_object('p_action', 'quota', 'p_data', '{}'::jsonb)),
    jsonb_build_object('n', 'gimi_budget_hint_v143', 'a', jsonb_build_object('p_category', 'Спорт')),
    jsonb_build_object('n', 'hochu_attention_calls_v53', 'a', jsonb_build_object('p_action', 'read', 'p_data', '{}'::jsonb)),
    jsonb_build_object('n', 'gimi_journey_v59', 'a', jsonb_build_object('p_action', 'publish', 'p_data', '{}'::jsonb))));
  if k -> 0 -> 'd' is distinct from public.hochu_outcomes_v33('actions', '{"offset": 0}') then raise exception 'FAIL список дел %', k -> 0; end if;
  if k -> 1 -> 'd' is distinct from public.hochu_attention_calls_v53('list', '{}') then raise exception 'FAIL пропущенные звонки %', k -> 1; end if;
  if k -> 2 -> 'd' is distinct from public.gimi_journey_v59('quota', '{}') then raise exception 'FAIL остаток публикаций %', k -> 2; end if;
  if k -> 3 -> 'd' is distinct from coalesce(to_jsonb(public.gimi_budget_hint_v143('Спорт')), 'null') then raise exception 'FAIL подсказка бюджета %', k -> 3; end if;
  foreach n in array array[4, 5] loop
    if k -> n is distinct from '{"skip": true}'::jsonb then raise exception 'FAIL запись % через общий запрос: %', n, k -> n; end if;
  end loop;
  foreach f in array array['[]', '{"n": 1}', 'null'] loop
    ok := false;
    begin perform public.gimmi_batch(f::jsonb); exception when invalid_parameter_value then ok := true; end;
    if not ok then raise exception 'FAIL принят неверный список %', f; end if;
  end loop;
  ok := false;
  begin perform public.gimmi_batch((select jsonb_agg(jsonb_build_object('n', 'gimi_states_v121')) from generate_series(1, 13))); exception when invalid_parameter_value then ok := true; end;
  if not ok then raise exception 'FAIL принято 13 вызовов'; end if;

  -- 3. Продавец: желание покупателя приходит как «связанное» (предложение и подборка), чужие предложения не видны.
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.gimmi_account_snapshot();
  if jsonb_array_length(j -> 'offers') <> 1 or jsonb_array_length(j -> 'own') <> 0 or jsonb_array_length(j -> 'subs') <> 1 then raise exception 'FAIL снимок продавца'; end if;
  if (select count(*) from jsonb_array_elements(j -> 'linked') e where e ->> 'id' = r::text) <> 1 then raise exception 'FAIL связанное желание %', j -> 'linked'; end if;
  if (select count(*) from jsonb_array_elements(j -> 'matching') e where e ->> 'id' = r::text) <> 1 then raise exception 'FAIL подборка'; end if;
  if jsonb_array_length(j -> 'notices') <> 0 then raise exception 'FAIL чужие уведомления'; end if;

  -- 4. Без входа — ничего.
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  if public.gimmi_account_snapshot() is not null or public.gimmi_live_scope() is not null then raise exception 'FAIL снимок без входа'; end if;
  execute 'reset role';
  raise notice 'ok batch_v164';
end $$;
