-- ГИММИ 164.3.90 (аудит, п. 279 и 201): подбор желаний по специализации и защита переключателей.
-- Запуск: psql -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/match_v164_test.sql (всё откатывается)
begin;
create function pg_temp.ok(p boolean, t text) returns void language plpgsql as $$ begin if p is not true then raise exception 'не пройдено: %', t; end if; raise notice ' ok  %', t; end $$;
create function pg_temp.act(u uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;
create function pg_temp.fails(q text) returns text language plpgsql as $$ begin execute q; return ''; exception when others then return sqlerrm; end $$;
create temp table u as select gen_random_uuid() as seller, gen_random_uuid() as buyer;
insert into auth.users (id, email) select seller, 'match-s@example.test' from u union all select buyer, 'match-b@example.test' from u;
insert into public.profiles (id, display_name, city) select seller, 'Мастер', 'Екатеринбург' from u union all select buyer, 'Покупатель', 'Казань' from u
on conflict (id) do update set city = excluded.city, display_name = excluded.display_name;
delete from public.requests;
set local session_replication_role = replica;
insert into public.requests (id, buyer_id, title, description, category, city, budget, status, expires_at) select x.id::uuid, u.buyer, x.t, x.d, x.c, x.g, 5000, x.s, now() + interval '9 days' from u,
  (values ('00000000-0000-4000-8000-000000000001', 'Ремонт iPhone 13, разбит экран', 'Телефон +7 912 345-67-89', 'Ремонт техники', 'Екатеринбург', 'open'),
          ('00000000-0000-4000-8000-000000000002', 'Диван угловой', 'Обивка велюр', 'Мебель', 'Казань', 'open'),
          ('00000000-0000-4000-8000-000000000003', 'Замена экрана на ноутбуке', '', 'Ремонт техники', 'Казань', 'open'),
          ('00000000-0000-4000-8000-000000000004', 'Ремонт iPhone 12', '', 'Ремонт техники', 'Казань', 'closed')) x(id, t, d, c, g, s);
set local session_replication_role = origin;

-- 1. Выключено: ничего не хранится и не показывается, наружу ничего не уходит.
select pg_temp.act(seller) from u;
select pg_temp.ok(public.gimmi_match_feed() = '{"on": false}', 'выключено: подбора нет');
select pg_temp.ok(public.gimmi_seller_about('Ремонт айфонов') = '{"on": false}' and not exists (select 1 from gimmi_match.sellers), 'выключено: специализация не сохраняется');
select pg_temp.ok((public.gimmi_match_pending((select token from gimmi_match.settings))) = '{"ok": false}', 'выключено: тексты для модели не отдаются');

-- 2. Переключатель без новой редакции документов владелец включить не может.
insert into public.hochu_owners (user_id) select seller from u;
select pg_temp.ok(pg_temp.fails($q$select public.gimmi_flags_admin_v156('set', '{"key":"match_feed","enabled":true}')$q$) like 'Сначала новая редакция документов%', 'раньше новой редакции не включается');
select pg_temp.ok((select bool_and((f ->> 'needs_edition')::boolean) from jsonb_array_elements(public.gimmi_flags_admin_v156('list') -> 'flags') f where f ->> 'key' in ('match_feed', 'match_meaning', 'moderate_items', 'seller_pro_sale')), 'панель показывает, чего ждёт переключатель');
select pg_temp.ok((public.gimmi_flags_admin_v156('set', '{"key":"no_offer_nudge","enabled":false}') ->> 'changed')::boolean, 'остальные переключатели работают как раньше');
delete from public.hochu_owners where user_id = (select seller from u);

-- 3. Подбор по словам.
update gimmi_v156_private.flags set enabled = true, needs_edition = false where key = 'match_feed';
select pg_temp.ok(jsonb_array_length(public.gimmi_match_feed() -> 'items') = 0, 'без специализации подбора нет');
select pg_temp.ok(pg_temp.fails($q$select public.gimmi_seller_about('мало')$q$) like 'Опиши%', 'слишком коротко — понятная ошибка');
select pg_temp.ok(public.gimmi_seller_about('  Ремонт   айфонов и ноутбуков, замена экранов ') ->> 'about' = 'Ремонт айфонов и ноутбуков, замена экранов', 'специализация сохранена');
create temp table f as select public.gimmi_match_feed() as j;
select pg_temp.ok((select array_agg(i #>> '{r,title}') from f, jsonb_array_elements(j -> 'items') i) = array['Ремонт iPhone 13, разбит экран', 'Замена экрана на ноутбуке'], 'показаны подходящие; диван и закрытое желание — нет');
select pg_temp.ok((select j #>> '{items,0,words}' from f) like '%iphon%' and (select (j #>> '{items,0,city}')::boolean from f) and not (select (j #>> '{items,1,city}')::boolean from f), 'есть причина: слова и свой город');
select pg_temp.ok(not (select j::text from f) ~ '912[ ()-]*345|345-67|description', 'описание и телефон покупателя в подборке не передаются');
select pg_temp.act(buyer) from u;
select public.gimmi_seller_about('Ремонт айфонов и ноутбуков');
select pg_temp.ok(jsonb_array_length(public.gimmi_match_feed() -> 'items') = 0, 'свои желания не предлагаются');
select public.gimmi_seller_about('');
select pg_temp.ok((select count(*) from gimmi_match.sellers) = 1, 'пустая строка стирает специализацию');

-- 4. По смыслу: очередь, очистка, векторы.
update gimmi_v156_private.flags set enabled = true, needs_edition = false where key = 'match_meaning';
select pg_temp.ok(public.gimmi_match_pending('чужой') = '{"ok": false}', 'чужой пропуск не подходит');
create temp table p as select public.gimmi_match_pending((select token from gimmi_match.settings)) as j;
select pg_temp.ok((select jsonb_array_length(j -> 'items') from p) = 4, 'в очереди три открытых желания и одна специализация');
-- ищем в самом тексте: в случайных номерах записей «912» иногда выпадает само
select pg_temp.ok((select bool_and(not (i ->> 'text') ~ '912|345|67-89') from p, jsonb_array_elements(j -> 'items') i), 'телефон из описания в модель не уходит');
create function pg_temp.vec(a float8) returns jsonb language sql as $$ select jsonb_agg(case when n = 1 then a when n = 2 then sqrt(1 - a * a) else 0 end order by n) from generate_series(1, 256) n $$;
select pg_temp.ok(public.gimmi_match_save((select token from gimmi_match.settings), jsonb_build_array(
  jsonb_build_object('k', 'seller', 'id', (select seller from u), 'vec', pg_temp.vec(1)),
  jsonb_build_object('k', 'wish', 'id', '00000000-0000-4000-8000-000000000002', 'vec', pg_temp.vec(0.9)),
  jsonb_build_object('k', 'wish', 'id', '00000000-0000-4000-8000-000000000003', 'vec', pg_temp.vec(0.1)),
  jsonb_build_object('k', 'wish', 'id', '00000000-0000-4000-8000-000000000001', 'vec', '[0.1, 0.2]'::jsonb))) = 3, 'векторы сохранены, неподходящий размер отброшен');
select pg_temp.act(seller) from u;
select pg_temp.ok((select (i ->> 'score')::int from jsonb_array_elements(public.gimmi_match_feed() -> 'items') i where i #>> '{r,title}' = 'Диван угловой') = 90, 'близкое по смыслу попадает в подборку и без общих слов');
select pg_temp.ok((public.gimmi_match_feed() ->> 'meaning')::boolean, 'ответ говорит, что подбор — по смыслу');
do $$ begin for i in 1..6 loop perform public.gimmi_match_pending((select token from gimmi_match.settings)); end loop; end $$;
select pg_temp.ok((select tries from gimmi_match.wishes where request_id = '00000000-0000-4000-8000-000000000001') = 5, 'после пяти неудач текст больше не отправляется');
update public.requests set title = 'Ремонт iPhone 13 Pro', description = '' where id = '00000000-0000-4000-8000-000000000001';
select pg_temp.ok((select count(*) from gimmi_match.queue(10)) = 1, 'желание изменили — вектор считается заново');
update public.requests set status = 'closed' where id = '00000000-0000-4000-8000-000000000002';
select gimmi_match.sweep();
select pg_temp.ok(not exists (select 1 from gimmi_match.wishes where request_id = '00000000-0000-4000-8000-000000000002'), 'желание закрыто — вектор удалён');

-- 5. Права и удаление аккаунта.
select pg_temp.ok(not has_function_privilege('anon', 'public.gimmi_match_feed()', 'execute') and not has_function_privilege('authenticated', 'public.gimmi_match_pending(text,integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.gimmi_match_save(text,jsonb)', 'execute') and has_function_privilege('service_role', 'public.gimmi_match_save(text,jsonb)', 'execute'), 'права: гость и пользователь служебные функции не вызывают');
select pg_temp.ok(not has_schema_privilege('authenticated', 'gimmi_match', 'usage'), 'права: схема закрыта');
select pg_temp.ok(not exists (select 1 from gimmi_core.deletion_gaps()), 'данные удаляются вместе с аккаунтом');
rollback;
