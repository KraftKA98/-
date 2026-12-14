-- Гимми 146: привязка навыка Алисы — срок действия кода, одноразовость, ограничение попыток, доступ.
-- Запускать через execute_sql: всё выполняется в одной транзакции и откатывается. Аккаунты создаются временные.
begin;
create temp table t_res(step text, ok boolean, detail text) on commit drop;
do $$
declare u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid(); v jsonb; v_code text; v_err text; i integer;
  procedure_claims text;
begin
  insert into auth.users(instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', u1, 'authenticated', 'authenticated', 'alice-sql-1@example.invalid'), ('00000000-0000-0000-0000-000000000000', u2, 'authenticated', 'authenticated', 'alice-sql-2@example.invalid');
  -- посетитель сайта не может вызвать служебную функцию
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  begin perform public.gimi_alice_code_v146('SQL-TEST-YANDEX-USER-1', ''); v_err := 'прошло';
  exception when others then v_err := sqlerrm; end;
  insert into t_res values ('служебная функция закрыта для пользователя', v_err <> 'прошло', v_err);
  -- код от имени вебхука
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v := public.gimi_alice_code_v146('SQL-TEST-YANDEX-USER-1', ''); v_code := v->>'code';
  insert into t_res values ('код: 6 цифр, в таблице только отпечаток', v_code ~ '^\d{6}$' and not exists (select 1 from gimi_v146_private.codes where code_hash = v_code) and exists (select 1 from gimi_v146_private.codes where code_hash = gimi_v146_private.code_hash(v_code) and char_length(code_hash) = 64 and expires_at between now() + interval '9 minutes' and now() + interval '10 minutes'), null);
  -- просроченный код
  update gimi_v146_private.codes set expires_at = now() - interval '1 second' where yandex_id = 'SQL-TEST-YANDEX-USER-1';
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  v := public.gimi_alice_confirm_v146(v_code);
  insert into t_res values ('просроченный код не принимается', (v->>'ok')::boolean = false and v->>'reason' = 'wrong', v::text);
  -- новый код гасит прежний; верный код привязывает
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v := public.gimi_alice_code_v146('SQL-TEST-YANDEX-USER-1', ''); v_code := v->>'code';
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  v := public.gimi_alice_confirm_v146(v_code);
  insert into t_res values ('верный код привязывает аккаунт', (v->>'ok')::boolean and exists (select 1 from gimi_v146_private.links where user_id = u1 and yandex_id = 'SQL-TEST-YANDEX-USER-1' and id_kind = 'user'), v::text);
  v := public.gimi_alice_confirm_v146(v_code);
  insert into t_res values ('код одноразовый', (v->>'ok')::boolean = false, v::text);
  -- подбор: второй пользователь, 5 неверных вводов
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v := public.gimi_alice_code_v146('', 'SQL-TEST-YANDEX-APP-2'); v_code := v->>'code';
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  for i in 1..5 loop v := public.gimi_alice_confirm_v146('00000' || i); end loop;
  insert into t_res values ('пятый неверный ввод: блокировка', v->>'reason' = 'locked', v::text);
  v := public.gimi_alice_confirm_v146(v_code);
  insert into t_res values ('в блокировке верный код не принимается', (v->>'ok')::boolean = false and v->>'reason' = 'locked', v::text);
  update gimi_v146_private.attempts set at = now() - interval '16 minutes' where user_id = u2;
  v := public.gimi_alice_confirm_v146(v_code);
  insert into t_res values ('через 15 минут попытки снова доступны; устройство без входа в Яндекс помечено', (v->>'ok')::boolean and exists (select 1 from gimi_v146_private.links where user_id = u2 and id_kind = 'application'), v::text);
  -- чужую привязку удалить нельзя
  v := public.gimi_alice_unlink_v146((select id from gimi_v146_private.links where user_id = u1));
  insert into t_res values ('чужая привязка не удаляется', (v->>'ok')::boolean = false and exists (select 1 from gimi_v146_private.links where user_id = u1), v::text);
  -- публикация без привязки и частота запросов
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v := public.gimi_alice_publish_v146('SQL-TEST-NOT-LINKED-0', '', 'Тест v146 без привязки', '', 'Другое', 'Москва', 1000);
  insert into t_res values ('без привязки публикация невозможна', v->>'reason' = 'not_linked', v::text);
  for i in 1..31 loop v := public.gimi_alice_touch_v146('SQL-TEST-YANDEX-USER-1', ''); end loop;
  insert into t_res values ('больше 30 запросов в минуту с одного устройства: пауза', (v->>'limited')::boolean, v::text);
  v := public.gimi_alice_unlink_voice_v146('SQL-TEST-YANDEX-USER-1', '');
  insert into t_res values ('голосовая отвязка удаляет привязку', not exists (select 1 from gimi_v146_private.links where user_id = u1), v::text);
  -- таблицы закрыты
  insert into t_res values ('таблицы навыка: защита строк включена, прав у посетителей нет',
    (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'gimi_v146_private' and c.relkind = 'r')
    and not has_schema_privilege('authenticated', 'gimi_v146_private', 'usage') and not has_schema_privilege('anon', 'gimi_v146_private', 'usage'), null);
end $$;
select jsonb_agg(t_res) from t_res;
rollback;
