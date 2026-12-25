-- ГИММИ (новый аудит, п. 578): стороны закрывают спор сами; спор продавца не блокирует завершение и оценку.
-- Спор открыл продавец → покупатель завершает и ставит 1 звезду. Спор открыл покупатель → продавец завершить
-- и отменить не может. Обе стороны «Мы договорились» → спор закрыт. Отозвать может только тот, кто открыл.
-- Неделя без сообщений — напоминание. Всё в транзакции, откатывается.
\set QUIET on
begin;
create function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000578' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.as_user(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;
create function pg_temp.refused(p_sql text, p_like text) returns boolean language plpgsql as $$
begin execute p_sql; return false;
exception when others then if sqlerrm like p_like then return true; end if; raise exception 'FAIL другая ошибка на «%»: %', p_sql, sqlerrm; end $$;
create temp table d (n integer primary key, deal uuid not null);
grant select on d to authenticated;
create function pg_temp.deal(p integer) returns uuid language sql stable as $$ select deal from d where n = p $$;
-- Вызовы от имени участника: спор и шаг сделки.
create function pg_temp.growth(p_user integer, p_action text, p jsonb) returns jsonb language plpgsql as $$
declare j jsonb; begin
  perform pg_temp.as_user(p_user);
  j := public.hochu_growth_v26(p_action, p);
  perform pg_temp.as_service();
  return j;
end $$;
create function pg_temp.step(p_user integer, p_deal integer, p_step text) returns text language plpgsql as $$
declare v_rev integer := (select revision from hochu_workspace_private.flow where deal_id = pg_temp.deal(p_deal));
begin
  perform pg_temp.as_user(p_user);
  begin
    perform public.hochu_workspace_v25('deal_step', jsonb_build_object('deal_id', pg_temp.deal(p_deal), 'step', p_step, 'revision', v_rev, 'reason', 'Передумал, отменяю сделку'));
  exception when others then
    perform pg_temp.as_service();
    return sqlerrm;
  end;
  perform pg_temp.as_service();
  return 'ok';
end $$;
create function pg_temp.case_of(p_deal integer) returns hochu_growth_private.cases language sql as $$
  select c from hochu_growth_private.cases c where c.deal_id = pg_temp.deal(p_deal) $$;

-- 1 — продавец, 2 — покупатель, 3 — модератор, 4 — посторонний. Сделки 1–5: товар получен, осталось «Завершить».
set session_replication_role = replica;
insert into auth.users (id, email, email_confirmed_at, created_at) select pg_temp.u(n), 'p578-' || n || '@test.local', now(), now() - interval '90 days' from generate_series(1, 4) n;
insert into public.profiles (id, display_name, city) select pg_temp.u(n), 'Тест ' || n, 'Екатеринбург' from generate_series(1, 4) n on conflict (id) do nothing;
insert into public.hochu_admins (user_id) values (pg_temp.u(3));
do $$ declare k integer; r uuid; o uuid; v uuid; begin
  for k in 1..5 loop
    insert into public.requests (buyer_id, title, category, city, budget, expires_at, status)
      values (pg_temp.u(2), 'Желание ' || k, 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days', 'closed') returning id into r;
    insert into public.offers (request_id, seller_id, price, description) values (r, pg_temp.u(1), 900, 'Хорошее состояние') returning id into o;
    insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at) values (r, o, pg_temp.u(2), pg_temp.u(1), 'selected', now() - interval '5 days') returning id into v;
    insert into hochu_workspace_private.flow (deal_id, stage) values (v, 'received') on conflict (deal_id) do update set stage = excluded.stage;
    insert into hochu_workspace_private.events (deal_id, actor_id, stage) values (v, pg_temp.u(1), 'shipped'), (v, pg_temp.u(2), 'received');
    insert into d values (k, v);
  end loop;
end $$;
set session_replication_role = origin;

do $$ begin
  if has_function_privilege('authenticated', 'gimmi_market.case_reminders()', 'execute') or has_function_privilege('anon', 'gimmi_market.case_reminders()', 'execute') then
    raise exception 'FAIL напоминание о спорах доступно клиенту'; end if;
  if not exists (select 1 from gimmi_ops_v151.tasks where name = 'gimmi-case-reminders' and enabled and fn = 'gimmi_market.case_reminders()') then
    raise exception 'FAIL задачи напоминания нет в диспетчере'; end if;
end $$;

-- ── 1. Спор открыл продавец: покупатель завершает сделку и ставит оценку ──
do $$ declare j jsonb; v text; begin
  j := pg_temp.growth(1, 'case_open', jsonb_build_object('deal_id', pg_temp.deal(1), 'reason', 'Покупатель не подтверждает получение товара'));
  if not (j->'case'->>'mine')::boolean or j->'case'->>'opened_role' <> 'seller' or j->'case' ? 'opened_by' then raise exception 'FAIL сведения о споре для продавца: %', j->'case'; end if;
  j := pg_temp.growth(2, 'protection_get', jsonb_build_object('deal_id', pg_temp.deal(1)));
  if (j->'case'->>'mine')::boolean or j->'case'->>'opened_role' <> 'seller' or not (j->'case'->>'party')::boolean then raise exception 'FAIL сведения о споре для покупателя: %', j->'case'; end if;
  -- отменить при открытом споре по-прежнему нельзя никому
  v := pg_temp.step(2, 1, 'cancel');
  if v not like '%заверши рассмотрение претензии%' then raise exception 'FAIL покупатель отменил сделку при споре продавца: %', v; end if;
  v := pg_temp.step(1, 1, 'cancel');
  if v not like '%заверши рассмотрение претензии%' then raise exception 'FAIL продавец отменил сделку при своём споре: %', v; end if;
  v := pg_temp.step(2, 1, 'complete');
  if v <> 'ok' or (select status from public.deals where id = pg_temp.deal(1)) <> 'completed' then raise exception 'FAIL покупатель не смог завершить сделку при споре продавца: %', v; end if;
  perform pg_temp.as_user(2);
  perform public.hochu_review_seller_v8(pg_temp.deal(1), 1, 'Товар не соответствует описанию');
  perform pg_temp.as_service();
  if not exists (select 1 from public.seller_reviews where deal_id = pg_temp.deal(1) and rating = 1) then raise exception 'FAIL оценка не поставлена'; end if;
  if (pg_temp.case_of(1)).status <> 'open' then raise exception 'FAIL спор продавца закрылся сам после завершения сделки'; end if;
  raise notice 'ok  спор продавца: покупатель завершил сделку и поставил 1 звезду, спор остался у модератора';
end $$;

-- ── 2. Спор открыл покупатель: сделка стоит, пока стороны не договорятся ──
do $$ declare j jsonb; v text; c hochu_growth_private.cases; v_id uuid; begin
  j := pg_temp.growth(2, 'case_open', jsonb_build_object('deal_id', pg_temp.deal(2), 'reason', 'Товар пришёл с трещиной на корпусе'));
  v_id := (j->'case'->>'id')::uuid;
  v := pg_temp.step(1, 2, 'cancel');
  if v not like '%заверши рассмотрение претензии%' then raise exception 'FAIL продавец отменил сделку при споре покупателя: %', v; end if;
  v := pg_temp.step(1, 2, 'complete');
  if v = 'ok' or (select status from public.deals where id = pg_temp.deal(2)) <> 'selected' then raise exception 'FAIL продавец завершил сделку при споре покупателя'; end if;
  v := pg_temp.step(2, 2, 'complete');
  if v not like '%заверши рассмотрение претензии%' then raise exception 'FAIL сделка завершена при открытом споре покупателя: %', v; end if;
  -- посторонний и модератор «договориться» за стороны не могут
  if not pg_temp.refused(format('select pg_temp.growth(4, ''case_agree'', %L)', jsonb_build_object('case_id', v_id)), '%недоступна%')
     or not pg_temp.refused(format('select pg_temp.growth(3, ''case_agree'', %L)', jsonb_build_object('case_id', v_id)), '%только покупатель и продавец%') then
    raise exception 'FAIL согласие отметил не участник'; end if;
  perform pg_temp.as_service();
  -- продавец нажал первым: спор открыт, покупатель видит предложение и получает уведомление
  j := pg_temp.growth(1, 'case_agree', jsonb_build_object('case_id', v_id));
  if j->'case'->>'status' <> 'open' or not (j->'case'->>'i_agreed')::boolean or (j->'case'->>'other_agreed')::boolean then raise exception 'FAIL после первого «Мы договорились»: %', j->'case'; end if;
  if not exists (select 1 from public.notifications where recipient_id = pg_temp.u(2) and title = 'Вторая сторона предлагает закрыть спор') then raise exception 'FAIL покупатель не узнал о предложении закрыть спор'; end if;
  j := pg_temp.growth(1, 'case_agree', jsonb_build_object('case_id', v_id));   -- повторное нажатие ничего не меняет
  if (select count(*) from public.notifications where recipient_id = pg_temp.u(2) and title = 'Вторая сторона предлагает закрыть спор') <> 1 then raise exception 'FAIL повторное нажатие шлёт уведомление'; end if;
  -- продавец передумал и снял отметку, потом поставил снова
  j := pg_temp.growth(1, 'case_agree', jsonb_build_object('case_id', v_id, 'agree', false));
  if (j->'case'->>'i_agreed')::boolean or (pg_temp.case_of(2)).seller_agreed_at is not null then raise exception 'FAIL отметка не снята'; end if;
  j := pg_temp.growth(2, 'case_agree', jsonb_build_object('case_id', v_id));
  if j->'case'->>'status' <> 'open' then raise exception 'FAIL спор закрыт одной стороной'; end if;
  v := pg_temp.step(2, 2, 'complete');
  if v = 'ok' then raise exception 'FAIL сделка завершена, хотя согласилась одна сторона'; end if;
  j := pg_temp.growth(1, 'case_agree', jsonb_build_object('case_id', v_id));
  c := pg_temp.case_of(2);
  if c.status <> 'resolved' or c.decision <> 'agreement' or c.reviewed_by is not null or c.resolved_at is null or j->'case'->>'status' <> 'resolved' then
    raise exception 'FAIL спор не закрыт после двух «Мы договорились»: %', to_jsonb(c); end if;
  if not exists (select 1 from public.notifications where recipient_id = pg_temp.u(2) and title = 'Спор закрыт: вы договорились')
     or (select count(*) from hochu_growth_private.case_messages where case_id = v_id) < 4 then raise exception 'FAIL нет уведомления или записей в истории спора'; end if;
  if not pg_temp.refused(format('select pg_temp.growth(1, ''case_agree'', %L)', jsonb_build_object('case_id', v_id)), '%уже рассмотрена%') then raise exception 'FAIL действие по закрытому спору принято'; end if;
  perform pg_temp.as_service();
  v := pg_temp.step(2, 2, 'complete');
  if v <> 'ok' then raise exception 'FAIL после закрытия спора сделка не завершается: %', v; end if;
  raise notice 'ok  спор покупателя: продавец завершить и отменить не может; обе стороны «Мы договорились» — спор закрыт';
end $$;

-- ── 3. Отозвать спор может только тот, кто открыл; доказательства остаются; спор можно открыть снова ──
do $$ declare j jsonb; v text; c hochu_growth_private.cases; v_id uuid; begin
  j := pg_temp.growth(2, 'case_open', jsonb_build_object('deal_id', pg_temp.deal(3), 'reason', 'Продавец прислал другую модель'));
  v_id := (j->'case'->>'id')::uuid;
  perform pg_temp.growth(2, 'evidence_add', jsonb_build_object('deal_id', pg_temp.deal(3), 'note', 'Фото коробки: модель не та, что в предложении'));
  if not pg_temp.refused(format('select pg_temp.growth(1, ''case_withdraw'', %L)', jsonb_build_object('case_id', v_id)), '%только тот, кто его открыл%')
     or not pg_temp.refused(format('select pg_temp.growth(3, ''case_withdraw'', %L)', jsonb_build_object('case_id', v_id)), '%только тот, кто его открыл%')
     or not pg_temp.refused(format('select pg_temp.growth(4, ''case_withdraw'', %L)', jsonb_build_object('case_id', v_id)), '%недоступна%') then
    raise exception 'FAIL спор отозвал не тот, кто открыл'; end if;
  perform pg_temp.as_service();
  j := pg_temp.growth(2, 'case_withdraw', jsonb_build_object('case_id', v_id, 'body', 'Продавец вернул деньги'));
  c := pg_temp.case_of(3);
  if c.status <> 'resolved' or c.decision <> 'withdrawn' or c.reviewed_by is not null or not (j->'case'->>'can_reopen')::boolean then raise exception 'FAIL спор не отозван: %', to_jsonb(c); end if;
  if not exists (select 1 from hochu_growth_private.case_messages where case_id = v_id and author_id = pg_temp.u(2) and body = 'Отзываю спор. Продавец вернул деньги')
     or jsonb_array_length(j->'evidence') <> 1
     or not exists (select 1 from public.notifications where recipient_id = pg_temp.u(1) and title = 'Спор по сделке отозван') then
    raise exception 'FAIL нет записи в истории, пропало доказательство или продавец не уведомлён: %', j; end if;
  -- деньги не вернули: покупатель открывает спор снова; прежнее обращение — в истории
  j := pg_temp.growth(2, 'case_open', jsonb_build_object('deal_id', pg_temp.deal(3), 'reason', 'Деньги так и не вернули'));
  c := pg_temp.case_of(3);
  if c.status <> 'open' or c.reopened <> 1 or c.decision is not null or c.reason <> 'Деньги так и не вернули' or c.id <> v_id then raise exception 'FAIL спор не открыт снова: %', to_jsonb(c); end if;
  if not exists (select 1 from hochu_growth_private.case_messages where case_id = v_id and body = 'Прежнее обращение: Продавец прислал другую модель')
     or not exists (select 1 from public.notifications where recipient_id = pg_temp.u(1) and title = 'Спор по сделке открыт снова') then
    raise exception 'FAIL прежнее обращение потеряно или продавец не уведомлён'; end if;
  v := pg_temp.step(1, 3, 'cancel');
  if v not like '%заверши рассмотрение претензии%' then raise exception 'FAIL открытый снова спор не останавливает отмену: %', v; end if;
  -- второй раз — можно, третий — нет
  perform pg_temp.growth(2, 'case_withdraw', jsonb_build_object('case_id', v_id));
  perform pg_temp.growth(1, 'case_open', jsonb_build_object('deal_id', pg_temp.deal(3), 'reason', 'Теперь спор открывает продавец'));
  c := pg_temp.case_of(3);
  if c.status <> 'open' or c.reopened <> 2 or c.opened_by <> pg_temp.u(1) then raise exception 'FAIL второй раз спор не открыт: %', to_jsonb(c); end if;
  if not pg_temp.refused(format('select pg_temp.growth(2, ''case_withdraw'', %L)', jsonb_build_object('case_id', v_id)), '%только тот, кто его открыл%') then
    raise exception 'FAIL спор, открытый снова продавцом, отозвал покупатель'; end if;
  perform pg_temp.as_service();
  j := pg_temp.growth(1, 'case_withdraw', jsonb_build_object('case_id', v_id));
  if (j->'case'->>'can_reopen')::boolean then raise exception 'FAIL после двух повторов спор предлагают открыть ещё раз'; end if;
  if not pg_temp.refused(format('select pg_temp.growth(2, ''case_open'', %L)', jsonb_build_object('deal_id', pg_temp.deal(3), 'reason', 'Третья попытка открыть спор')), '%уже открывали три раза%') then
    raise exception 'FAIL спор открыт в четвёртый раз'; end if;
  perform pg_temp.as_service();
  -- после отзыва: получение подтверждено — отмена закрыта (новый аудит, п. 457), до получения — сделку можно отменить
  v := pg_temp.step(1, 3, 'cancel');
  if v not like '%Получение уже подтверждено: отменить сделку нельзя%' then raise exception 'FAIL отмена после получения: %', v; end if;
  update hochu_workspace_private.flow set stage = 'shipped' where deal_id = pg_temp.deal(3);
  v := pg_temp.step(1, 3, 'cancel');
  if v <> 'ok' then raise exception 'FAIL после отзыва спора сделку нельзя отменить: %', v; end if;
  raise notice 'ok  отзыв спора: только открывший, с записью в истории; доказательства на месте; повторно — до двух раз';
end $$;

-- ── 4. Решение модератора работает как раньше и самими сторонами не отменяется ──
do $$ declare j jsonb; v_id uuid; begin
  j := pg_temp.growth(2, 'case_open', jsonb_build_object('deal_id', pg_temp.deal(4), 'reason', 'Товар не работает, продавец не отвечает'));
  v_id := (j->'case'->>'id')::uuid;
  j := pg_temp.growth(3, 'case_resolve', jsonb_build_object('case_id', v_id, 'decision', 'buyer', 'body', 'Доказательства покупателя убедительны, продавец не ответил.'));
  if j->'case'->>'status' <> 'resolved' or j->'case'->>'decision' <> 'buyer' or (j->'case'->>'can_reopen')::boolean then raise exception 'FAIL решение модератора: %', j->'case'; end if;
  perform pg_temp.growth(2, 'case_open', jsonb_build_object('deal_id', pg_temp.deal(4), 'reason', 'Хочу открыть спор ещё раз'));
  if (pg_temp.case_of(4)).status <> 'resolved' or (pg_temp.case_of(4)).decision <> 'buyer' then raise exception 'FAIL решение модератора отменено повторным спором'; end if;
  raise notice 'ok  решение модератора: как раньше, стороны его не отменяют';
end $$;

-- ── 5. Неделя без сообщений — напоминание обеим сторонам и модераторам, один раз в неделю ──
do $$ declare j jsonb; v_id uuid; v_n integer; begin
  j := pg_temp.growth(2, 'case_open', jsonb_build_object('deal_id', pg_temp.deal(5), 'reason', 'Жду ответа продавца по возврату'));
  v_id := (j->'case'->>'id')::uuid;
  delete from public.notifications where recipient_id in (pg_temp.u(1), pg_temp.u(2), pg_temp.u(3));
  if gimmi_market.case_reminders() <> 0 then raise exception 'FAIL напоминание по свежему спору'; end if;
  update hochu_growth_private.cases set created_at = now() - interval '8 days' where id = v_id;
  -- спор 1 (продавца) тоже без движения, но ему нет недели; свежее сообщение откладывает напоминание
  perform pg_temp.growth(1, 'case_message', jsonb_build_object('case_id', v_id, 'body', 'Отвечу завтра'));
  if gimmi_market.case_reminders() <> 0 then raise exception 'FAIL напоминание при свежем сообщении'; end if;
  update hochu_growth_private.case_messages set created_at = now() - interval '7 days 1 hour' where case_id = v_id;
  v_n := gimmi_market.case_reminders();
  if v_n <> 1 then raise exception 'FAIL напоминаний %, нужно 1', v_n; end if;
  if (select count(*) from public.notifications where title = 'Спор по сделке ждёт уже неделю' and recipient_id in (pg_temp.u(1), pg_temp.u(2))) <> 2
     or not exists (select 1 from public.notifications where recipient_id = pg_temp.u(3) and title = 'Споры без движения') then
    raise exception 'FAIL напоминание получили не все: %', (select string_agg(recipient_id || ':' || title, ' | ') from public.notifications where recipient_id in (pg_temp.u(1), pg_temp.u(2), pg_temp.u(3))); end if;
  if gimmi_market.case_reminders() <> 0 then raise exception 'FAIL напоминание повторилось сразу'; end if;
  update hochu_growth_private.cases set reminded_at = now() - interval '8 days' where id = v_id;
  if gimmi_market.case_reminders() <> 1 then raise exception 'FAIL через неделю напоминание не повторилось'; end if;
  raise notice 'ok  напоминание: неделя без сообщений — обеим сторонам и модератору, не чаще раза в неделю';
end $$;
rollback;
