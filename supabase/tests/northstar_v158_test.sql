-- ГИММИ 158 (AUDIT-110): North Star в CONTROL — желания с предложением за 24 часа, медиана, выбор, продавцы.
do $$
declare b uuid := gen_random_uuid(); s uuid := gen_random_uuid(); a uuid := gen_random_uuid(); r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid();
  d jsonb; w jsonb; o uuid; t timestamptz := date_trunc('week', now() at time zone 'Asia/Yekaterinburg') at time zone 'Asia/Yekaterinburg' + interval '1 hour';
begin
  -- ГИММИ 164.2 (аудит № 096): в первые часы недели данные ставятся в начало ТЕКУЩЕЙ недели, а не в прошлую.
  if now() < t + interval '2 hours' then t := date_trunc('week', now() at time zone 'Asia/Yekaterinburg') at time zone 'Asia/Yekaterinburg'; end if;
  insert into auth.users (id, email, created_at) values (b, 'ns-b-' || b || '@example.test', now()), (s, 'ns-s-' || s || '@example.test', now()), (a, 'ns-a-' || a || '@example.test', now());
  set local session_replication_role = replica;  -- без триггеров модерации и уведомлений: проверяется только подсчёт
  insert into public.requests (id, buyer_id, title, description, category, city, budget, created_at, status, is_hidden)
  values (r1, b, 'NS 1', 'Проверка North Star', 'Электроника', 'Екатеринбург', 1000, t, 'open', false),
         (r2, b, 'NS 2', 'Проверка North Star', 'Электроника', 'Екатеринбург', 1000, t, 'open', false);
  insert into public.offers (request_id, seller_id, price, description, created_at) values (r1, s, 900, 'Есть', least(t + interval '30 minutes', now())) returning id into o;
  insert into public.offers (request_id, seller_id, price, description, created_at) values (r1, b, 900, 'Своё не считается', least(t + interval '5 minutes', now()));
  insert into public.deals (request_id, offer_id, buyer_id, seller_id, status) values (r1, o, b, s, 'selected');
  set local session_replication_role = origin;
  insert into public.hochu_admins (user_id) values (a);

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin perform public.gimmi_northstar_v158(); raise exception 'обычному пользователю метрики доступны';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  d := public.gimmi_northstar_v158(4);
  if jsonb_array_length(d->'weeks') <> 4 then raise exception 'недель: %', jsonb_array_length(d->'weeks'); end if;
  w := d->'weeks'->-1;
  if (w->>'wishes')::int < 2 or (w->>'answered_24h')::int < 1 then raise exception 'неделя: %', w; end if;
  if not exists (select 1 from jsonb_array_elements(d->'weeks') x where (x->>'active_sellers')::int >= 1) then raise exception 'нет активных продавцов: %', d; end if;
  if (w->>'chosen_pct') is null then raise exception 'нет доли выбора: %', w; end if;
  if has_function_privilege('anon', 'public.gimmi_northstar_v158(int)', 'execute') then raise exception 'anon может вызвать'; end if;
  perform set_config('request.jwt.claims', '', true);
  raise notice 'ok northstar_v158: метрики недели, доступ только администраторам';
end $$;
