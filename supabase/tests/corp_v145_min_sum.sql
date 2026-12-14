-- Гимми 145: ограничение «на крупные корпоративные заказы откликаются только проверенные продавцы и продавцы с тарифом».
-- Запускать на стенде или через execute_sql: всё выполняется в одной транзакции и откатывается.
-- Нужны открытое корпоративное желание «Тест v145…» с бюджетом выше 50 000 ₽ и обычный аккаунт продавца (почта ниже).
-- Ожидаемый итог: при включённой настройке отклик отклонён с подсказкой corp_min_sum, при выключенной — проходит.
begin;
create temp table t_res(step text, outcome text) on commit drop;
grant all on t_res to authenticated;
do $$
declare v_req uuid; v_seller uuid; v_out text;
begin
  select id into v_req from public.requests where title like 'Тест v145%' order by created_at desc limit 1;
  select id into v_seller from auth.users where email = 'gimmi-corp-v145-1@example.invalid';
  if v_req is null or v_seller is null then raise exception 'Нет тестового желания или аккаунта продавца'; end if;
  update gimi_v145_private.settings set value = '{"enabled":true,"amount":50000}'::jsonb where key = 'min_sum';
  perform set_config('request.jwt.claims', json_build_object('sub', v_seller, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    insert into public.offers(request_id, seller_id, price, description) values (v_req, v_seller, 70000, 'Тестовый отклик v145: проверка ограничения по сумме заказа');
    v_out := 'ПРОШЁЛ';
  exception when others then get stacked diagnostics v_out = pg_exception_hint; v_out := 'отклонён, hint=' || coalesce(v_out, '');
  end;
  insert into t_res values ('включено, обычный продавец', v_out);
  perform set_config('role', 'postgres', true);
  update gimi_v145_private.settings set value = '{"enabled":false,"amount":50000}'::jsonb where key = 'min_sum';
  perform set_config('role', 'authenticated', true);
  begin
    insert into public.offers(request_id, seller_id, price, description) values (v_req, v_seller, 70000, 'Тестовый отклик v145: проверка ограничения по сумме заказа');
    v_out := 'ПРОШЁЛ';
  exception when others then v_out := 'отклонён: ' || sqlerrm;
  end;
  insert into t_res values ('выключено, обычный продавец', v_out);
  perform set_config('role', 'postgres', true);
  if (select outcome from t_res where step like 'включено%') <> 'отклонён, hint=corp_min_sum' or (select outcome from t_res where step like 'выключено%') <> 'ПРОШЁЛ' then
    raise exception 'Ограничение по сумме работает неверно: %', (select jsonb_agg(t_res) from t_res);
  end if;
end $$;
select jsonb_agg(t_res) from t_res;
rollback;
