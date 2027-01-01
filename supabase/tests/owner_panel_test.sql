-- Аудит 164.3.136: сводки владельца — FIX-002, ADM-001, ADM-002, ADM-003, ADM-004, ADM-005, ADM-007, BIZ-001, PERF-008.
-- Запуск: psql -X -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/owner_panel_test.sql
\set QUIET on
begin;
create temp table k (name text primary key, id uuid); grant all on k to authenticated;
create function pg_temp.id(t text) returns uuid language sql stable as $$ select id from k where name = t $$;
create function pg_temp.act(t text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', pg_temp.id(t))::text, true); end $$;
create function pg_temp.says(q text) returns text language plpgsql as $$ begin execute q; return 'прошло'; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.ok(name text, yes boolean, more text default '') returns void language plpgsql as $$ begin
  if yes is not true then raise exception 'FAIL %: %', name, more; end if; raise notice 'ok  %', name; end $$;
create function pg_temp.wish(who text, age interval, hidden boolean default false) returns uuid language plpgsql as $$ declare r uuid; begin
  insert into public.requests (buyer_id, title, description, category, city, budget, created_at, expires_at, is_hidden)
  values (pg_temp.id(who), 'Желание ' || who, 'Описание', 'Телефоны', 'Пермь', 1000, now() - age, now() + interval '20 days', hidden) returning id into r; return r; end $$;
set session_replication_role = replica;
-- Чистая основа: прежние строки стенда не мешают точным числам.
delete from public.deals; delete from public.offers; delete from public.requests; delete from public.hochu_suspensions; delete from gimmi_money.costs; delete from gimmi_mail157_private.outbox; delete from gimmi_ops_v151.backups;
insert into k select n, gen_random_uuid() from unnest(array['owner', 'moder', 'buyer', 'seller', 'banned', 'late']) n;
insert into auth.users (id, email, created_at) select id, 'op-' || name || '@test.local', now() - interval '60 days' from k;
insert into public.profiles (id, display_name, city) select id, 'Тест ' || name, 'Пермь' from k on conflict (id) do nothing;
insert into public.hochu_owners values (pg_temp.id('owner')) on conflict do nothing; insert into public.hochu_admins (user_id) values (pg_temp.id('owner')), (pg_temp.id('moder')) on conflict do nothing;
insert into public.hochu_suspensions (user_id, reason) values (pg_temp.id('banned'), 'тест');
-- Считаются три желания покупателя; скрытое, владельца, модератора и ограниченного — нет.
insert into k select 'w1', pg_temp.wish('buyer', interval '30 hours'); insert into k select 'w2', pg_temp.wish('buyer', interval '2 hours'); insert into k select 'w3', pg_temp.wish('buyer', interval '20 days');
insert into k select 'hid', pg_temp.wish('buyer', interval '30 hours', true); insert into k select 'wo', pg_temp.wish('owner', interval '30 hours'); insert into k select 'wm', pg_temp.wish('moder', interval '30 hours'); insert into k select 'wb', pg_temp.wish('banned', interval '30 hours');
insert into public.offers (id, request_id, seller_id, price, description, created_at) select gen_random_uuid(), id, pg_temp.id('seller'), 900, 'Есть', now() - interval '19 days' from k where name = 'w3';
insert into k select 'o3', id from public.offers;
insert into public.deals (request_id, offer_id, buyer_id, seller_id, selected_at, offer_price, quantity) select pg_temp.id('w3'), pg_temp.id('o3'), pg_temp.id('buyer'), pg_temp.id('seller'), now() - interval '9 days', 700, 3;
insert into k select 'd3', id from public.deals;
set session_replication_role = origin;

do $$ declare f jsonb; n jsonb; t jsonb; c jsonb; g jsonb; w record; begin
  perform pg_temp.act('owner');
  -- ADM-003: одно основание во всех сводках.
  f := public.gimmi_control('funnel', '{"weeks":8}'); t := public.gimmi_control('today'); c := public.gimmi_control('concierge'); n := public.gimmi_northstar_v158(8); g := public.gimmi_growth('get', '{"weeks":8}');
  perform pg_temp.ok('ADM-003: воронка, скорость ответа, «Рынок» и «Рост» считают одни и те же три желания', (f #>> '{total,wishes}')::int = 3 and (f #>> '{total,first_offer,wishes}')::int = 3 and (n #>> '{first_offer,wishes}')::int = 3 and (g #>> '{invites,wishes}')::int = 3
    and (select sum((x ->> 'wishes')::int) from jsonb_array_elements(n -> 'weeks') x) = 3, f::text);
  perform pg_temp.ok('ADM-003: «Без предложений» — два желания, дольше суток — одно, как на плитке', (c ->> 'total')::int = 2 and c ->> 'older' = 'false' and (public.gimmi_control('concierge', '{"older":true}') ->> 'total')::int = 1 and (t ->> 'no_offer_24h')::int = 1, c::text || t::text);
  perform pg_temp.ok('ADM-003: дата смены правила отдаётся', f ? 'counted_since' and f ->> 'counted_since' is not null);
  -- PERF-008: один проход даёт те же числа, что общая функция скорости ответа.
  for w in select * from gimmi_core.wish_weeks(8) loop
    if (w.first_offer - 'from' - 'to') is distinct from (gimmi_core.first_offer(coalesce(w.week, gimmi_core.weeks_from(8)), w.week + interval '7 days') - 'from' - 'to') then
      raise exception 'FAIL PERF-008: неделя % расходится: % и %', w.week, w.first_offer, gimmi_core.first_offer(coalesce(w.week, gimmi_core.weeks_from(8)), w.week + interval '7 days'); end if;
  end loop;
  perform pg_temp.ok('PERF-008: девять строк (восемь недель и итог) совпали с gimmi_core.first_offer', (select count(*) from gimmi_core.wish_weeks(8)) = 9 and jsonb_array_length(f -> 'cohorts') = 8);
  perform pg_temp.ok('воронка: выбран продавец, повторный покупатель', (f #>> '{total,chosen}')::int = 1 and (f #>> '{total,with_offer}')::int = 1 and (f #>> '{total,buyers}')::int = 1 and (f #>> '{total,repeat_buyers}')::int = 1, f ->> 'total');

  -- ADM-002: сделка без движения.
  perform pg_temp.ok('ADM-002: плитка — одна сделка и возраст', (t #>> '{stalled,n}')::int = 1 and (t #>> '{stalled,oldest}')::timestamptz < now() - interval '8 days', t ->> 'stalled');
  c := public.gimmi_control('stalled');
  perform pg_temp.ok('ADM-002: список — желание, этап, чей шаг; без имён, цен и переписки', (c ->> 'total')::int = 1 and c #>> '{items,0,stage}' = 'selected' and c #>> '{items,0,step}' = 'both'
    and (select array_agg(x order by x) from jsonb_object_keys(c #> '{items,0}') x) = array['deal_id', 'idle_at', 'reminded_at', 'request_id', 'stage', 'step', 'title'], c::text);
end $$;

-- Напоминание: обе стороны, не чаще раза в три дня, отказ ничего не меняет.
do $$ declare q text := format('select public.gimmi_control(''stalled_remind'', ''{"deal_id":"%s"}'')', pg_temp.id('d3')); m text; n0 int; begin
  perform pg_temp.act('moder'); n0 := (select count(*) from public.notifications);
  update gimmi_v156_private.flags set enabled = false where key = 'admin_mfa_required';
  insert into hochu_workspace_private.blocks (owner_id, other_id) values (pg_temp.id('buyer'), pg_temp.id('seller'));
  m := pg_temp.says(q);
  perform pg_temp.ok('отказ: общение закрыто', m = '55000 По сделке открыта претензия или один из участников закрыл общение — напоминание не отправлено' and (select count(*) from public.notifications) = n0, m);
  delete from hochu_workspace_private.blocks where owner_id = pg_temp.id('buyer');
  insert into gimi_journey_private.preferences (user_id, enabled) values (pg_temp.id('buyer'), false), (pg_temp.id('seller'), false) on conflict (user_id) do update set enabled = false;
  m := pg_temp.says(q);
  perform pg_temp.ok('отказ: напоминания отключены', m = '55000 Участник, чей сейчас шаг, отключил напоминания' and (select count(*) from public.notifications) = n0 and not exists (select 1 from public.hochu_admin_audit_v16 where action = 'remind_deal' and target_id = pg_temp.id('d3')), m);
  delete from gimi_journey_private.preferences where user_id in (pg_temp.id('buyer'), pg_temp.id('seller'));
  m := pg_temp.says(q);
  perform pg_temp.ok('напоминание ушло обеим сторонам и записано', m = 'прошло' and (select count(*) from public.notifications where offer_id = pg_temp.id('o3') and title = 'Сделка ждёт следующего шага') = 2 and (select details ->> 'sent' from public.hochu_admin_audit_v16 where action = 'remind_deal' and target_id = pg_temp.id('d3')) = '2', m);
  n0 := (select count(*) from public.notifications); m := pg_temp.says(q);
  perform pg_temp.ok('отказ: повтор раньше трёх дней', m = '55000 По этой сделке уже напоминали: следующий раз — через три дня после прошлого' and (select count(*) from public.notifications) = n0, m);
  update hochu_workspace_private.flow set updated_at = now() where deal_id = pg_temp.id('d3');
  if not found then update public.deals set selected_at = now() where id = pg_temp.id('d3'); end if;
  m := pg_temp.says(q);
  perform pg_temp.ok('отказ: сделка уже движется', m = 'P0002 Эта сделка уже не стоит на месте — обнови список' and (select count(*) from public.notifications) = n0, m);
  perform pg_temp.act('buyer'); m := pg_temp.says(q);
  perform pg_temp.ok('отказ: постороннему раздел закрыт', m = '42501 Раздел доступен только администраторам' and (select count(*) from public.notifications) = n0, m);
end $$;

-- FIX-002 и ADM-007.
do $$ declare a jsonb; t jsonb; u0 int; m jsonb; begin
  perform pg_temp.act('owner'); u0 := (public.hochu_owner_analytics_v13() ->> 'users_today')::int;
  -- Первая минута сегодняшних суток по Екатеринбургу — вчерашние 19 часов по Гринвичу.
  update auth.users set created_at = (date_trunc('day', now() at time zone 'Asia/Yekaterinburg') + interval '1 minute') at time zone 'Asia/Yekaterinburg' where id = pg_temp.id('late');
  a := public.hochu_owner_analytics_v13(); t := public.gimmi_control('today');
  perform pg_temp.ok('FIX-002: «сегодня» одинаково в обеих сводках и в столбике дня', (a ->> 'users_today')::int = u0 + 1 and a ->> 'users_today' = t ->> 'users_today' and a #>> '{daily,13,users}' = a ->> 'users_today'
    and a #>> '{daily,13,day}' = to_char(now() at time zone 'Asia/Yekaterinburg', 'DD.MM') and a ->> 'tz' = 'Asia/Yekaterinburg', a::text);
  update auth.users set created_at = created_at - interval '2 minutes' where id = pg_temp.id('late');
  perform pg_temp.ok('FIX-002: за минуту до полуночи — уже вчера', (public.hochu_owner_analytics_v13() ->> 'users_today')::int = u0 and (public.hochu_owner_analytics_v13() #>> '{daily,12,users}')::int >= 1);
  set local session_replication_role = replica; update public.deals set status = 'completed', completed_at = now() where id = pg_temp.id('d3'); set local session_replication_role = origin;
  perform pg_temp.ok('ADM-007: оборот — цена из сделки (700 за всё), не нынешняя цена предложения и не умноженная', (public.hochu_owner_analytics_v13() ->> 'completed_value')::numeric = 700);
  m := public.gimmi_money('get') #> '{months,0}';
  perform pg_temp.ok('ADM-007: затраты не введены — пусто', m -> 'entered' = 'false' and m -> 'infra_rub' = 'null' and m -> 'cost_rub' = 'null' and m -> 'cost_per_active' = 'null', m::text);
  m := public.gimmi_money('set', jsonb_build_object('month', to_char(now(), 'YYYY-MM'), 'infra_rub', 0, 'ai_call_rub', 0)) #> '{months,0}';
  perform pg_temp.ok('ADM-007: введённый ноль — ноль', m -> 'entered' = 'true' and (m ->> 'infra_rub')::numeric = 0 and (m ->> 'cost_rub')::numeric = 0, m::text);
end $$;

-- ADM-001 и BIZ-001: копии, письма, связь с авторами.
do $$ declare t jsonb; begin
  perform pg_temp.act('owner'); t := public.gimmi_control('today');
  perform pg_temp.ok('копий нет — пусто, а не ошибка', t -> 'backup' -> 'db' = 'null' and t -> 'backup' -> 'check_ok' = 'null' and (t #>> '{reach,authors}')::int = 1 and (t #>> '{reach,reached}')::int = 0 and (t ->> 'mail_queue')::int = 0, t::text);
  insert into gimmi_ops_v151.backups (kind, made_at, ok) values ('db', now() - interval '5 hours', true), ('db', now(), false), ('restore_check', now() - interval '9 days', true), ('restore_check', now() - interval '1 day', false);
  insert into gimmi_mail157_private.outbox (recipient, kind, subject, body, link) values (pg_temp.id('buyer'), 'offers', 'т', 'т', 'т');
  t := public.gimmi_control('today');
  perform pg_temp.ok('неуспешная копия не считается, последняя проверка — не прошла; письмо в очереди', (t #>> '{backup,db}')::timestamptz < now() - interval '4 hours' and t #> '{backup,check_ok}' = 'false' and (t ->> 'mail_queue')::int = 1, t ->> 'backup');
  insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth) values (pg_temp.id('buyer'), 'https://push.test/' || gen_random_uuid(), repeat('k', 87), repeat('a', 22));
  perform pg_temp.ok('автор с уведомлениями на устройство посчитан', (public.gimmi_control('today') #>> '{reach,reached}')::int = 1);
end $$;

-- ADM-004, ADM-005: причина и журнал.
do $$ declare m text; n0 int; b boolean; h jsonb; q text := format('select public.hochu_owner_user_action_v12(''add_admin'', %L, ', pg_temp.id('seller')); begin
  perform pg_temp.act('owner'); n0 := (select count(*) from public.hochu_admin_audit_v16);
  m := pg_temp.says(q || ''' да '')');
  perform pg_temp.ok('ADM-005: без причины права не меняются', m = '22023 Напиши причину — хотя бы пять знаков: она останется в «Истории»' and not exists (select 1 from public.hochu_admins where user_id = pg_temp.id('seller')) and (select count(*) from public.hochu_admin_audit_v16) = n0, m);
  m := pg_temp.says(q || '''Помогает с жалобами'')'); m := m || pg_temp.says(q || '''Помогает с жалобами'')');
  perform pg_temp.ok('ADM-005: назначение записано один раз', m = 'прошлопрошло' and (select count(*) from public.hochu_admin_audit_v16 where action = 'add_admin' and target_id = pg_temp.id('seller') and admin_id = pg_temp.id('owner') and details ->> 'reason' = 'Помогает с жалобами') = 1, m);
  perform public.hochu_owner_user_action_v12('remove_admin', pg_temp.id('seller'), 'Закончил помогать');
  b := (select enabled from gimmi_v156_private.flags where key = 'auth_gate'); delete from gimmi_v156_private.flag_log where key = 'auth_gate';
  m := pg_temp.says(format('select public.gimmi_flags_admin_v156(''set'', ''{"key":"auth_gate","enabled":%s}'')', (not b)::text));
  perform pg_temp.ok('ADM-004: защита без причины не меняется', m = '22023 Напиши причину — хотя бы пять знаков: она останется в журнале' and (select enabled from gimmi_v156_private.flags where key = 'auth_gate') = b and not exists (select 1 from gimmi_v156_private.flag_log where key = 'auth_gate'), m);
  perform public.gimmi_flags_admin_v156('set', jsonb_build_object('key', 'auth_gate', 'enabled', not b, 'note', 'Проверка выключателя'));
  perform public.gimmi_flags_admin_v156('set', jsonb_build_object('key', 'buyer_badges', 'enabled', not (select enabled from gimmi_v156_private.flags where key = 'buyer_badges')));
  select jsonb_agg(x) into h from public.hochu_admin_audit_list_v161('settings') x;
  perform pg_temp.ok('ADM-005: «Права и настройки» — назначения с именами и переключатели, без дел модерации', exists (select 1 from jsonb_array_elements(h) x where x ->> 'action' = 'remove_admin' and x #>> '{details,_whom}' = 'Тест seller' and x #>> '{details,_who}' = 'Тест owner')
    and exists (select 1 from jsonb_array_elements(h) x where x ->> 'action' like 'flag_o%' and x #>> '{details,key}' = 'auth_gate' and x #>> '{details,note}' = 'Проверка выключателя')
    and not exists (select 1 from jsonb_array_elements(h) x where x ->> 'action' = 'remind_deal'), h::text);
  perform pg_temp.ok('общий список прежний: переключателей нет', exists (select 1 from public.hochu_admin_audit_list_v161() x where x.action = 'remind_deal') and not exists (select 1 from public.hochu_admin_audit_list_v161() x where x.action like 'flag_%'));
  perform pg_temp.act('buyer');
  perform pg_temp.ok('журнал закрыт для остальных', pg_temp.says('select public.hochu_admin_audit_list_v161(''settings'')') = '42501 Administrator access required');
  perform pg_temp.ok('служебные функции закрыты', not has_function_privilege('authenticated', 'gimmi_core.stalled_deals()', 'execute') and not has_function_privilege('authenticated', 'gimmi_core.wish_weeks(integer)', 'execute')
    and not has_table_privilege('authenticated', 'gimmi_core.counted_requests', 'select') and not has_function_privilege('anon', 'public.hochu_admin_audit_list_v161(text)', 'execute'));
end $$;
rollback;
\echo owner_panel: все проверки пройдены
