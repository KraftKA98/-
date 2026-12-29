-- ГИММИ 151 (CL-018) «Мой спрос»: права доступа и расчёты на тестовой базе (stand: make-stand.sh gimi_demand).
-- Запуск: psql -X -At -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 54329 -U postgres -d gimi_demand -f supabase/tests/demand_v151_test.sql
-- Каждая проверка печатает строку «ok …» или «FAIL …»; последняя строка — итог. Только стенд: данные синтетические.
\set QUIET on
set client_min_messages = warning;
-- Как в Supabase: Storage API работает от имени вошедшего (роль authenticated) с RLS на storage.objects.
grant usage on schema storage to authenticated, anon;
grant select, insert, update, delete on storage.objects to authenticated;
grant select on storage.objects to anon;
alter table storage.objects alter column id set default gen_random_uuid();

drop schema if exists t151 cascade;
create schema t151;
create table t151.res (n serial, ok boolean, name text);
grant usage on schema t151 to authenticated, anon;
grant all on t151.res to authenticated, anon; grant usage on sequence t151.res_n_seq to authenticated, anon;
create function t151.ok(cond boolean, name text) returns void language plpgsql as $$
begin insert into t151.res (ok, name) values (coalesce(cond, false), name); end $$;
create function t151.err(sql text, name text, want text default null) returns void language plpgsql as $$
begin
  begin execute sql;
  exception when others then
    insert into t151.res (ok, name) values (want is null or sqlerrm ~* want or sqlstate = want, name || ' (' || sqlstate || ': ' || left(sqlerrm, 80) || ')'); return;
  end;
  insert into t151.res (ok, name) values (false, name || ' — ошибки не было');
end $$;
grant execute on all functions in schema t151 to authenticated, anon;

-- ── Синтетические участники и сделки (триггеры площадки на время подготовки выключены, как при восстановлении снимка) ──
set session_replication_role = replica;
create temp table ids as select
  gen_random_uuid() as b, gen_random_uuid() as s, gen_random_uuid() as s2, gen_random_uuid() as s3, gen_random_uuid() as x,
  gen_random_uuid() as r1, gen_random_uuid() as r2, gen_random_uuid() as r3, gen_random_uuid() as r4, gen_random_uuid() as r5,
  gen_random_uuid() as o1, gen_random_uuid() as o2, gen_random_uuid() as o3, gen_random_uuid() as o4, gen_random_uuid() as o5, gen_random_uuid() as o6, gen_random_uuid() as o7, gen_random_uuid() as o8,
  gen_random_uuid() as d1, gen_random_uuid() as d2, gen_random_uuid() as d3, gen_random_uuid() as d4, gen_random_uuid() as d5;
grant select on ids to authenticated;
select b, s, s2, s3, x, r1, r2, r3, r4, r5, o1, o2, o3, o4, o5, d1, d2, d3, d4, d5 from ids \gset
insert into auth.users (id, email) select unnest(array[:'b', :'s', :'s2', :'s3', :'x']::uuid[]), unnest(array['b@t151', 's@t151', 's2@t151', 's3@t151', 'x@t151']);
insert into public.profiles (id, display_name, city) select unnest(array[:'b', :'s', :'s2', :'s3', :'x']::uuid[]), unnest(array['Покупатель', 'Продавец', 'Продавец 2', 'Продавец 3', 'Посторонний']), 'Екатеринбург';
insert into public.requests (id, buyer_id, title, category, city, budget, status) values
  (:'r1', :'b', 'iPhone 15 Pro 256 ГБ', 'Телефоны и аксессуары', 'Екатеринбург', 90000, 'closed'),
  (:'r2', :'b', 'Диван', 'Диваны и кресла', 'Екатеринбург', 40000, 'closed'),
  (:'r3', :'b', 'Велосипед', 'Велосипеды', 'Екатеринбург', 30000, 'open'),
  (:'r4', :'b', 'Пылесос', 'Пылесосы и уборочная техника', 'Екатеринбург', 20000, 'open'),
  (:'r5', :'b', 'Чайник', 'Мелкая техника для кухни', 'Екатеринбург', 5000, 'closed');
insert into public.offers (id, request_id, seller_id, price, description) values
  (:'o1', :'r1', :'s', 70000, E'Условия предложения:\nГарантия: Продавца\nГарантия, месяцев: 12\n\nНовый'),
  (:'o2', :'r1', :'s2', 80000, 'Новый'), (:'o3', :'r1', :'s3', 90000, 'Новый'),
  (:'o4', :'r2', :'s', 35000, 'Диван, гарантия 2 года'),
  (:'o5', :'r3', :'s', 28000, 'Велосипед');
insert into public.offers (id, request_id, seller_id, price, description) select o6, r4, s, 19000, 'Пылесос' from ids;
insert into public.deals (id, request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at, offer_price, offer_description) values
  -- гарантия 12 мес. от завершения: окончание через 20 дней
  (:'d1', :'r1', :'o1', :'b', :'s', 'completed', now() - interval '12 months', (current_date - interval '12 months' + interval '20 days')::timestamptz + interval '12 hours', 70000, E'Условия предложения:\nГарантия: Продавца\nГарантия, месяцев: 12\n\nНовый'),
  (:'d2', :'r2', :'o4', :'b', :'s', 'completed', now() - interval '40 days', now() - interval '30 days', 35000, 'Диван, гарантия 2 года'),
  (:'d3', :'r3', :'o5', :'b', :'s', 'selected', now() - interval '2 days', null, 28000, 'Велосипед');
insert into public.deals (id, request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at, offer_price, offer_description)
  select d4, r4, o6, b, s, 'cancelled', now() - interval '5 days', null, 19000, 'Пылесос' from ids;
insert into gimi_v117_private.closures (request_id, buyer_id, kind, reason, closed_at) values (:'r5', :'b', 'self', 'bought_here', now() - interval '3 days');
set session_replication_role = origin;

-- Файлы в корзине (как после загрузки через Storage API от имени владельца)
\set f1 :d1/11111111-1111-4111-8111-111111111111.pdf
\set f2 :d1/22222222-2222-4222-8222-222222222222.jpg
\set fx :d1/33333333-3333-4333-8333-333333333333.png
\set fc :d4/44444444-4444-4444-8444-444444444444.pdf

-- ── Вспомогательные функции ──
select t151.ok(gimmi_v151_demand.offer_warranty_months(E'Условия предложения:\nГарантия: Продавца\nГарантия, месяцев: 12\n\nтекст') = 12, 'гарантия из условий предложения: 12 мес.');
select t151.ok(gimmi_v151_demand.offer_warranty_months('Гарантия: Производителя · 24 мес.') = 24, 'гарантия «Гарантия: … 24 мес.»');
select t151.ok(gimmi_v151_demand.offer_warranty_months('Диван, гарантия 2 года') = 24, 'гарантия «гарантия 2 года» = 24 мес.');
select t151.ok(gimmi_v151_demand.offer_warranty_months('Без гарантии, самовывоз') is null, 'без гарантии — нет срока');

-- ── Покупатель ──
set role authenticated; select set_config('request.jwt.claims', json_build_object('sub', :'b', 'role', 'authenticated')::text, false) \g /dev/null
select t151.ok(jsonb_array_length(gimmi_demand_overview_v151()->'purchases') = 4, 'покупатель видит 4 свои сделки');
select t151.ok((select (p->'savings'->>'amount')::numeric from jsonb_array_elements(gimmi_demand_overview_v151()->'purchases') p where p->>'deal_id' = :'d1') = 15000, 'экономия = медиана других предложений (85 000) − 70 000 = 15 000');
select t151.ok((select p->'savings'->>'reason' from jsonb_array_elements(gimmi_demand_overview_v151()->'purchases') p where p->>'deal_id' = :'d2') = 'few_offers', 'без сравнительных предложений экономия не показывается (few_offers)');
select t151.ok((select p->'savings'->>'reason' from jsonb_array_elements(gimmi_demand_overview_v151()->'purchases') p where p->>'deal_id' = :'d3') = 'not_completed', 'незавершённая сделка — без экономии');
select t151.ok((gimmi_demand_overview_v151()->'stats'->>'spent_total')::numeric = 105000, 'потрачено = только завершённые сделки (70 000 + 35 000)');
select t151.ok((gimmi_demand_overview_v151()->'stats'->>'savings_total')::numeric = 15000, 'итог подтверждённой экономии 15 000');
select t151.ok((select (p->'warranty'->>'days_left')::int from jsonb_array_elements(gimmi_demand_overview_v151()->'purchases') p where p->>'deal_id' = :'d1') = 20, 'гарантия по сделке 1: осталось 20 дней');
select t151.ok((select p->'warranty'->>'source' from jsonb_array_elements(gimmi_demand_overview_v151()->'purchases') p where p->>'deal_id' = :'d2') = 'offer', 'гарантия по сделке 2 — из условий («2 года»)');
select t151.ok(jsonb_array_length(gimmi_demand_overview_v151()->'fulfilled') = 3, 'исполненные желания: 2 сделки + «купил здесь»');
select t151.ok(jsonb_array_length(gimmi_demand_overview_v151()->'categories') = 2, 'расходы по 2 категориям');
-- загрузка файлов
insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values ('gimmi-docs-v151', :'f1', :'b', :'b', '{"mimetype":"application/pdf","size":12345}');
select t151.ok(true, 'покупатель загружает чек в свою сделку');
select t151.err(format('insert into storage.objects (bucket_id, name, owner, owner_id) values (%L, %L, %L, %L)', 'gimmi-docs-v151', :'d1' || '/чек.pdf', :'b', :'b'), 'путь не по шаблону <deal>/<uuid>.<ext> отклоняется', 'row-level security');
select t151.err(format('insert into storage.objects (bucket_id, name, owner, owner_id) values (%L, %L, %L, %L)', 'gimmi-docs-v151', :'d1' || '/55555555-5555-4555-8555-555555555555.exe', :'b', :'b'), 'недопустимое расширение отклоняется', 'row-level security');
select t151.err(format('insert into storage.objects (bucket_id, name, owner, owner_id) values (%L, %L, %L, %L)', 'gimmi-docs-v151', :'fc', :'b', :'b'), 'в отменённую сделку загрузить нельзя', 'row-level security');
select t151.ok((gimmi_demand_doc_add_v151(:'d1', :'f1', 'receipt', 'Кассовый чек')->>'repeat')::boolean = false, 'документ добавлен в сделку');
select t151.ok((gimmi_demand_doc_add_v151(:'d1', :'f1', 'receipt', 'Кассовый чек')->>'repeat')::boolean = true, 'повторное добавление не создаёт дубль');
-- Аудит 119, п. 860: тип проверяется у нового файла — повтор уже приложенного возвращает прежний ответ до проверки типа.
insert into storage.objects (bucket_id, name, owner, owner_id) values ('gimmi-docs-v151', :'d1' || '/77777777-7777-4777-8777-777777777777.pdf', :'b', :'b');
select t151.err(format('select gimmi_demand_doc_add_v151(%L, %L, %L, %L)', :'d1', :'d1' || '/77777777-7777-4777-8777-777777777777.pdf', 'virus', ''), 'неизвестный тип документа отклоняется', '^Неизвестный тип документа$');
select t151.ok(jsonb_array_length(gimmi_demand_deal_docs_v151(:'d1')->'documents') = 1, 'после отказа в сделке по-прежнему один документ');
delete from storage.objects where name = :'d1' || '/77777777-7777-4777-8777-777777777777.pdf';
select t151.err(format('select gimmi_demand_doc_add_v151(%L, %L, %L, %L)', :'d1', :'d1' || '/66666666-6666-4666-8666-666666666666.pdf', 'receipt', ''), 'документ без загруженного файла отклоняется', 'P0002');
select t151.ok((select count(*) from jsonb_array_elements(gimmi_demand_overview_v151()->'purchases') p, jsonb_array_elements(p->'documents') x where x->>'title' = 'Кассовый чек') = 1, 'чек виден в «Мой спрос» покупателя');
select t151.ok(gimmi_demand_warranty_set_v151(:'d3', (current_date + 400)) ->> 'ends_on' = (current_date + 400)::text, 'покупатель указывает гарантию вручную');
select t151.err(format('select gimmi_demand_warranty_set_v151(%L, %L)', :'d3', (current_date - 400)::text), 'дата гарантии раньше покупки отклоняется', '22023');
select t151.err(format('select gimmi_demand_warranty_set_v151(%L, %L)', :'d4', (current_date + 10)::text), 'гарантия для отменённой сделки отклоняется', '42501');
select t151.err('select count(*) from gimmi_v151_demand.documents', 'таблица документов напрямую недоступна', '42501');
reset role;

-- ── Продавец этой сделки ──
set role authenticated; select set_config('request.jwt.claims', json_build_object('sub', :'s', 'role', 'authenticated')::text, false) \g /dev/null
select t151.ok(jsonb_array_length(gimmi_demand_overview_v151()->'purchases') = 0, 'продавец не видит чужие покупки в своём «Мой спрос»');
select t151.ok((select count(*) from storage.objects where bucket_id = 'gimmi-docs-v151') = 1, 'продавец сделки видит файл покупателя (участник)');
insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values ('gimmi-docs-v151', :'f2', :'s', :'s', '{"mimetype":"image/jpeg","size":2048}');
select t151.ok((gimmi_demand_doc_add_v151(:'d1', :'f2', 'warranty', 'Гарантийный талон')->>'id') is not null, 'продавец прикладывает гарантийный талон для покупателя');
select t151.err(format('select gimmi_demand_doc_add_v151(%L, %L, %L, %L)', :'d1', :'f1', 'receipt', ''), 'чужой файл нельзя выдать за свой', '42501');
select t151.ok(jsonb_array_length(gimmi_demand_deal_docs_v151(:'d1')->'documents') = 2, 'в окне сделки продавец видит 2 документа');
select t151.err(format('select gimmi_demand_warranty_set_v151(%L, %L)', :'d1', (current_date + 10)::text), 'продавец не может менять гарантию покупателя', '42501');
select t151.err(format('select gimmi_demand_doc_delete_v151(%L)', (select (x->>'id') from jsonb_array_elements(gimmi_demand_deal_docs_v151(:'d1')->'documents') x where x->>'by' = 'buyer')), 'продавец не может удалить документ покупателя', '42501');
with del as (delete from storage.objects where bucket_id = 'gimmi-docs-v151' and name = :'f1' returning 1) select t151.ok((select count(*) from del) = 0, 'продавец не может удалить файл покупателя из корзины');
reset role;
select t151.ok((select count(*) from public.notifications where recipient_id = :'s' and title like 'Покупатель приложил%') = 1, 'продавцу пришло уведомление о документе покупателя');
select t151.ok((select count(*) from public.notifications where recipient_id = :'b' and title like 'Продавец приложил%') = 1, 'покупателю пришло уведомление о документе продавца');
select t151.ok((select count(*) from public.notifications where body ~ '[0-9a-f]{8}-[0-9a-f]{4}') = 0, 'в уведомлениях нет путей к файлам');

-- ── Посторонний пользователь ──
set role authenticated; select set_config('request.jwt.claims', json_build_object('sub', :'x', 'role', 'authenticated')::text, false) \g /dev/null
select t151.ok(jsonb_array_length(gimmi_demand_overview_v151()->'purchases') = 0, 'посторонний: в «Мой спрос» пусто');
select t151.ok((select count(*) from storage.objects where bucket_id = 'gimmi-docs-v151') = 0, 'посторонний не видит файлы сделки (скачать/подписать ссылку нельзя)');
select t151.err(format('select gimmi_demand_deal_docs_v151(%L)', :'d1'), 'посторонний не получает список документов', '42501');
select t151.err(format('insert into storage.objects (bucket_id, name, owner, owner_id) values (%L, %L, %L, %L)', 'gimmi-docs-v151', :'fx', :'x', :'x'), 'посторонний не может загрузить файл в чужую сделку', 'row-level security');
select t151.err(format('select gimmi_demand_doc_add_v151(%L, %L, %L, %L)', :'d1', :'f1', 'receipt', ''), 'посторонний не может привязать документ', '42501');
select t151.err(format('select gimmi_demand_doc_delete_v151(%L)', gen_random_uuid()), 'посторонний не может удалить документ', '42501');
select t151.err(format('select gimmi_demand_warranty_set_v151(%L, %L)', :'d1', (current_date + 10)::text), 'посторонний не может менять гарантию', '42501');
with del as (delete from storage.objects where bucket_id = 'gimmi-docs-v151' returning 1) select t151.ok((select count(*) from del) = 0, 'посторонний не может удалить файлы');
reset role;

-- ── Гость ──
set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false) \g /dev/null
select t151.err('select gimmi_demand_overview_v151()', 'гость не может вызвать «Мой спрос»', '42501');
select t151.err('select gimmi_demand_doc_access_v151(''x'', false)', 'гость не может вызвать проверку доступа', '42501');
select t151.ok((select count(*) from storage.objects where bucket_id = 'gimmi-docs-v151') = 0, 'гость не видит файлы');
reset role;

-- ── Напоминания о гарантии ──
select t151.ok(gimmi_v151_demand.warranty_reminders() = 1, 'напоминание за 30 дней отправлено один раз');
select t151.ok(gimmi_v151_demand.warranty_reminders() = 0, 'повторный запуск задачи не дублирует напоминание');
select t151.ok((select count(*) from public.notifications where recipient_id = :'b' and title = 'Гарантия заканчивается через месяц') = 1, 'покупатель получил уведомление «через месяц»');
insert into gimmi_v151_demand.warranties (deal_id, buyer_id, ends_on) values (:'d1', :'b', current_date + 5) on conflict (deal_id) do update set ends_on = excluded.ends_on;
select t151.ok(gimmi_v151_demand.warranty_reminders() = 1, 'за 7 дней (после изменения даты) — второе напоминание');
select t151.ok((select count(*) from public.notifications where recipient_id = :'b' and title like 'Гарантия заканчивается через 5 дн.') = 1, 'текст напоминания «через 5 дн.»');
select t151.ok(gimmi_v151_demand.warranty_reminders() = 0, 'и снова без дублей');

-- ── Лимит документов на сделку ──
do $$ declare d uuid := (select d3 from ids); b uuid := (select b from ids); i int; begin
  for i in 1..21 loop
    insert into storage.objects (bucket_id, name, owner, owner_id, created_at) values ('gimmi-docs-v151', d || '/' || gen_random_uuid() || '.png', b, b::text, now() - interval '2 hours');
  end loop; end $$; -- загружены давно: частый залив файлов сервер ограничивает отдельно (не больше 10 за час)
set role authenticated; select set_config('request.jwt.claims', json_build_object('sub', :'b', 'role', 'authenticated')::text, false) \g /dev/null
-- П. 582: предел — 10 документов на участника (раньше было 20 на сделку). Считаем принятые и запоминаем текст отказа.
do $$ declare r record; n int := 0; refused int := 0; said text; spare text; begin
  for r in select name from storage.objects where bucket_id = 'gimmi-docs-v151' and name like (select d3 from ids)::text || '/%' loop
    begin perform public.gimmi_demand_doc_add_v151((select d3 from ids), r.name, 'photo', ''); n := n + 1;
    exception when check_violation then refused := refused + 1; said := sqlerrm; spare := r.name; end;
  end loop;
  perform t151.ok(n = 10 and refused = 11 and said = 'Ты приложил 10 документов к этой сделке — это предел. Удали лишний, чтобы добавить новый',
    '11-й документ участника к сделке отклоняется (предел 10): принято ' || n || ', отказов ' || refused || ', «' || coalesce(said, '') || '»');
  perform t151.ok(jsonb_array_length(public.gimmi_demand_deal_docs_v151((select d3 from ids))->'documents') = 10, 'после отказов в сделке ровно 10 документов');
  perform public.gimmi_demand_doc_delete_v151((select (x->>'id')::uuid from jsonb_array_elements(public.gimmi_demand_deal_docs_v151((select d3 from ids))->'documents') x limit 1));
  perform t151.ok((public.gimmi_demand_doc_add_v151((select d3 from ids), spare, 'photo', '')->>'repeat')::boolean = false, 'удалил лишний — новый документ снова принимается');
end $$;
reset role;

-- ── Итог ──
select case when ok then 'ok    ' else 'FAIL  ' end || name from t151.res order by n;
select 'Итог: ' || count(*) filter (where ok) || ' пройдено, ' || count(*) filter (where not ok) || ' не пройдено' from t151.res;
-- Аудит 119, п. 860: непройденное условие останавливает выпуск — прогон смотрит на код выхода.
do $$ declare failed text; begin
  select string_agg(name, '; ' order by n) into failed from t151.res where not ok;
  if failed is not null then raise exception 'demand_v151_test: не пройдено — %', failed; end if;
end $$;
drop schema t151 cascade;
