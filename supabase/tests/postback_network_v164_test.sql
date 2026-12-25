-- Новый аудит, п. 594: база называет функции gimmi-partners-v151 сеть программы (probe), сверив ключ программы, и при этом
-- ничего не записывает. Обычный приём сообщений о покупках не меняется. Партнёрские программы выключены.
begin;
do $$
declare
  p uuid; p2 uuid; j jsonb; n bigint; u uuid := gen_random_uuid();
  k text := repeat('k', 48); k2 text := repeat('z', 48);
begin
  insert into auth.users (id, email, created_at) values (u, 'pb-' || u || '@example.test', now());
  insert into gimmi_v151_biz.programs (network, title, postback_hash) values ('cityads', 'Проба: сеть с подписью', encode(extensions.digest(k, 'sha256'), 'hex')) returning id into p;
  insert into gimmi_v151_biz.programs (network, title, postback_hash) values ('admitad', 'Проба: Admitad', encode(extensions.digest(k2, 'sha256'), 'hex')) returning id into p2;

  -- Права: только служебная роль.
  if has_function_privilege('anon', 'public.gimmi_partners_postback_v151(uuid,text,jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.gimmi_partners_postback_v151(uuid,text,jsonb)', 'execute')
     or not has_function_privilege('service_role', 'public.gimmi_partners_postback_v151(uuid,text,jsonb)', 'execute') then
    raise exception 'FAIL права функции приёма сообщений'; end if;
  if (select not prosecdef or proconfig::text not like '%search_path=%' from pg_proc where oid = 'public.gimmi_partners_postback_v151(uuid,text,jsonb)'::regprocedure) then
    raise exception 'FAIL функция не security definer или без search_path'; end if;

  -- Вошедший человек с верным ключом программы: отказ (функция только для служебной роли).
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  begin
    j := public.gimmi_partners_postback_v151(p, k, '{"probe":true}');
    raise exception 'FAIL вошедший узнал сеть программы: %', j;
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  -- 1. Вопрос о сети: ответ — сеть программы из базы.
  j := public.gimmi_partners_postback_v151(p, k, '{"probe":true}');
  if j <> '{"ok":true,"network":"cityads"}'::jsonb then raise exception 'FAIL сеть программы с подписью: %', j; end if;
  j := public.gimmi_partners_postback_v151(p2, k2, '{"probe":true}');
  if j <> '{"ok":true,"network":"admitad"}'::jsonb then raise exception 'FAIL сеть программы Admitad: %', j; end if;
  -- Название сети, присланное вместе с вопросом, ничего не решает.
  j := public.gimmi_partners_postback_v151(p, k, '{"probe":true,"network":"admitad"}');
  if j ->> 'network' <> 'cityads' then raise exception 'FAIL сеть взята из запроса: %', j; end if;

  -- 2. Ключ программы сверяется и при вопросе о сети: без него сеть не узнать.
  j := public.gimmi_partners_postback_v151(p, k2, '{"probe":true}');
  if j <> '{"ok":false,"code":"forbidden"}'::jsonb then raise exception 'FAIL чужой ключ: %', j; end if;
  j := public.gimmi_partners_postback_v151(p, '', '{"probe":true}');
  if j <> '{"ok":false,"code":"forbidden"}'::jsonb then raise exception 'FAIL пустой ключ: %', j; end if;
  j := public.gimmi_partners_postback_v151(gen_random_uuid(), k, '{"probe":true}');
  if j <> '{"ok":false,"code":"forbidden"}'::jsonb then raise exception 'FAIL неизвестная программа: %', j; end if;
  update gimmi_v151_biz.programs set postback_hash = '' where id = p2;
  j := public.gimmi_partners_postback_v151(p2, k2, '{"probe":true}');
  if j <> '{"ok":false,"code":"forbidden"}'::jsonb then raise exception 'FAIL программа без секрета: %', j; end if;

  -- 3. Вопрос о сети ничего не записывает.
  select count(*) into n from gimmi_v151_biz.conversions where program_id in (p, p2);
  if n <> 0 then raise exception 'FAIL вопрос о сети записал покупку: %', n; end if;
  if (select count(*) from gimmi_v151_biz.conversion_events e join gimmi_v151_biz.conversions c on c.id = e.conversion_id where c.program_id in (p, p2)) <> 0 then
    raise exception 'FAIL вопрос о сети записал событие'; end if;

  -- 4. «probe» не строкой true — это не вопрос, а негодное сообщение.
  j := public.gimmi_partners_postback_v151(p, k, '{"probe":"true"}');
  if j <> '{"ok":false,"code":"bad_request"}'::jsonb then raise exception 'FAIL probe строкой: %', j; end if;
  j := public.gimmi_partners_postback_v151(p, k, '{"probe":false,"external_id":"x1","status":"pending"}');
  if not (j ->> 'ok')::boolean or not (j ->> 'created')::boolean then raise exception 'FAIL probe=false должно записываться как обычное сообщение: %', j; end if;

  -- 5. Обычный приём — как раньше: запись, повтор, смена статуса, неверный ключ.
  j := public.gimmi_partners_postback_v151(p, k, '{"external_id":"a1","status":"pending","order_sum":"5000","commission":"150","currency":"RUB"}');
  if not (j ->> 'ok')::boolean or not (j ->> 'created')::boolean then raise exception 'FAIL запись покупки: %', j; end if;
  j := public.gimmi_partners_postback_v151(p, k, '{"external_id":"a1","status":"pending","order_sum":"5000","commission":"150","currency":"RUB"}');
  if not (j ->> 'duplicate')::boolean then raise exception 'FAIL повтор того же сообщения: %', j; end if;
  j := public.gimmi_partners_postback_v151(p, k, '{"external_id":"a1","status":"approved","order_sum":"5000","commission":"150","currency":"RUB"}');
  if j ->> 'status' <> 'approved' or not (j ->> 'changed')::boolean then raise exception 'FAIL подтверждение покупки: %', j; end if;
  j := public.gimmi_partners_postback_v151(p, k2, '{"external_id":"a2","status":"approved"}');
  if j <> '{"ok":false,"code":"forbidden"}'::jsonb then raise exception 'FAIL запись с чужим ключом: %', j; end if;
  select count(*) into n from gimmi_v151_biz.conversions where program_id = p;
  if n <> 2 then raise exception 'FAIL записей о покупках: % (ждали 2)', n; end if;
  if (select commission from gimmi_v151_biz.conversions where program_id = p and external_id = 'a1') <> 150 then raise exception 'FAIL вознаграждение'; end if;
end $$;
rollback;
\echo 'ok: приём сообщений партнёрской сети — база называет сеть программы, ключ сверяется, вопрос ничего не записывает (п. 594)'
