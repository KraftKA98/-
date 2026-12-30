-- ГИММИ, аудит 116, п. 702: пределы там, где один аккаунт мог без конца добавлять записи. Стенд: сквозные миграции, без данных.
-- Каждый отказ: запрещённое действие, точный текст, в базе ничего не изменилось, то же действие без нарушения проходит.
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.ok(c boolean, n text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', n; end if; raise notice 'ok %', n; end $$;
-- Выполнить запрос от имени человека; ответ — «ok» или текст отказа.
create or replace function pg_temp.act(who uuid, q text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('role', 'authenticated', true);
  begin execute q; perform set_config('role', 'postgres', true); return 'ok';
  exception when others then perform set_config('role', 'postgres', true); return sqlerrm; end;
end $$;
-- Повторить n раз: сколько раз прошло.
create or replace function pg_temp.many(who uuid, q text, n integer) returns integer language plpgsql as $$
declare v integer := 0; begin for i in 1..n loop if pg_temp.act(who, q) = 'ok' then v := v + 1; end if; end loop; return v; end $$;
create or replace function pg_temp.toggle(who uuid, a text, b text, n integer) returns text language plpgsql as $$
declare v text; v_a integer := 0; v_b integer := 0; v_no text := '';
begin
  for i in 1..n loop
    v := pg_temp.act(who, case when i % 2 = 1 then a else b end);
    if v <> 'ok' then v_no := v; elsif i % 2 = 1 then v_a := v_a + 1; else v_b := v_b + 1; end if;
  end loop;
  return v_a || '/' || v_b || '|' || regexp_replace(v_no, 'Повтори .*$', 'Повтори …');
end $$;
-- Значение запроса «сейчас»: подзапрос в той же команде увидел бы базу до действия.
create or replace function pg_temp.val(q text) returns text language plpgsql as $$ declare v text; begin execute q into v; return v; end $$;
create or replace function pg_temp.fresh() returns void language sql as $$ delete from gimi_launch_private.rate_windows $$;
\set a '00000000-0000-4000-8000-000000007021'
\set b '00000000-0000-4000-8000-000000007022'
\set m '00000000-0000-4000-8000-000000007023'
insert into auth.users(id,email) values (:'a','la@example.test'),(:'b','lb@example.test'),(:'m','lm@example.test');
insert into public.profiles(id,display_name,city) values (:'a','Анна','Пермь'),(:'b','Борис','Пермь'),(:'m','Мария','Пермь') on conflict (id) do update set display_name=excluded.display_name;
insert into public.hochu_admins(user_id) values (:'m') on conflict do nothing;

-- 1. Подписки: 100 на человека, пачкой и по одной; раздел — из списка; старая включается и на пределе.
select pg_temp.ok(pg_temp.act(:'b', $q$insert into public.seller_subscriptions(seller_id,category,city) values ('00000000-0000-4000-8000-000000007022','Выдуманный раздел','Пермь')$q$) = 'Такого раздела на сайте нет. Выбери раздел из списка', 'подписка: выдуманный раздел отклонён');
select pg_temp.ok((select count(*) from public.seller_subscriptions where seller_id=:'b') = 0, 'подписка: ничего не записано');
select pg_temp.ok(pg_temp.act(:'b', $q$insert into public.seller_subscriptions(seller_id,category,city) select '00000000-0000-4000-8000-000000007022','Электроника','Посёлок '||g from generate_series(1,100) g$q$) = 'ok', 'подписка: 100 штук, город любой');
create temp table was as select md5(string_agg(s::text, ',' order by id)) v from public.seller_subscriptions s where seller_id=:'b';
create or replace function pg_temp.subs_same() returns boolean language sql as $$ select (select md5(string_agg(s::text, ',' order by id)) from public.seller_subscriptions s where seller_id='00000000-0000-4000-8000-000000007022') = (select v from was) $$;
select pg_temp.ok(pg_temp.act(:'b', $q$insert into public.seller_subscriptions(seller_id,category,city) values ('00000000-0000-4000-8000-000000007022','Одежда','Пермь')$q$) = 'До 100 подписок. Удали лишние', 'подписка: 101-я отклонена');
select pg_temp.ok(pg_temp.act(:'b', $q$insert into public.seller_subscriptions(seller_id,category,city) select '00000000-0000-4000-8000-000000007022','Одежда','Село '||g from generate_series(1,600) g$q$) = 'До 100 подписок. Удали лишние', 'подписка: пачка из 600 отклонена');
select pg_temp.ok(pg_temp.subs_same(), 'подписка: оба отказа ничего не изменили');
select pg_temp.ok(pg_temp.act(:'b', $q$update public.seller_subscriptions set enabled=false where city='Посёлок 7'$q$) = 'ok'
  and pg_temp.act(:'b', $q$insert into public.seller_subscriptions(seller_id,category,city,enabled) values ('00000000-0000-4000-8000-000000007022','Электроника','Посёлок 7',true) on conflict (seller_id,category,city) do update set enabled=true$q$) = 'ok'
  and pg_temp.val($v$select enabled from public.seller_subscriptions where seller_id='00000000-0000-4000-8000-000000007022' and city='Посёлок 7'$v$)::boolean, 'подписка: на пределе старая включается снова');
select pg_temp.ok(pg_temp.act(:'b', $q$update public.seller_subscriptions set category='Ерунда' where city='Посёлок 7'$q$) = 'Такого раздела на сайте нет. Выбери раздел из списка' and pg_temp.subs_same(), 'подписка: сменить раздел на выдуманный нельзя');
select pg_temp.ok(pg_temp.act(:'b', $q$delete from public.seller_subscriptions where city='Посёлок 8'$q$) = 'ok'
  and pg_temp.act(:'b', $q$insert into public.seller_subscriptions(seller_id,category,city) values ('00000000-0000-4000-8000-000000007022','Одежда','Пермь')$q$) = 'ok', 'подписка: лишняя удалена — новая принимается');
select pg_temp.ok(pg_temp.act(:'a', $q$insert into public.seller_subscriptions(seller_id,category,city) values ('00000000-0000-4000-8000-000000007022','Одежда','Чужая')$q$) like '%row-level security%', 'подписка: чужую по-прежнему отклоняет политика');

-- 2. Согласие на обработку: отозвать можно всегда, модератору — одно уведомление в сутки, снова дать — 20 раз в час.
select set_config('request.jwt.claims', json_build_object('sub', :'a', 'role', 'authenticated')::text, true);
delete from public.notifications;
select pg_temp.ok(pg_temp.toggle(:'a', $q$select public.gimmi_consent_accept_v157(array['terms','consent'],'prompt')$q$, 'select public.gimmi_consent_revoke()', 60) = '20/30|Слишком часто меняешь этот выбор. Повтори …', 'согласие: 60 переключений — 20 раз принято, отозвано каждый раз');
select pg_temp.ok((select count(*) from public.notifications where recipient_id=:'m' and title='Отзыв согласия на обработку данных') = 1, 'согласие: модератору одно уведомление на все отзывы');
select pg_temp.ok((select count(*) from gimmi_v157_private.consents where user_id=:'a' and doc='consent') = 20 and not exists (select 1 from gimmi_v157_private.consents where user_id=:'a' and doc='consent' and revoked_at is null), 'согласие: 20 записей в журнале, все отозваны');
select pg_temp.fresh();
select pg_temp.ok(pg_temp.act(:'a', $q$select public.gimmi_consent_accept_v157(array['terms','consent'],'prompt')$q$) = 'ok' and pg_temp.act(:'a', 'select public.gimmi_consent_revoke()') = 'ok'
  and pg_temp.val($v$select count(*) from public.notifications where recipient_id='00000000-0000-4000-8000-000000007023' and title='Отзыв согласия на обработку данных'$v$) = '2', 'согласие: время прошло — принимается, о новом отзыве модератор узнаёт');

-- Аудит 877: после отзыва новые данные не принимаются. Сначала проверим отказ, затем явно примем согласие для дальнейших независимых сценариев.
select pg_temp.ok(pg_temp.act(:'a', $q$update public.profiles set display_name='Проверочный профиль' where id='00000000-0000-4000-8000-000000007021'$q$) = 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт', 'согласие: без согласия не изменить профиль');
select pg_temp.ok((select display_name from public.profiles where id=:'a') = 'Анна', 'согласие: после отказа профиль не изменился');
select pg_temp.fresh();
select pg_temp.ok(pg_temp.act(:'a', $q$select public.gimmi_consent_accept_v157(array['terms','consent'],'prompt')$q$) = 'ok', 'согласие: явно принято снова перед остальными сценариями');
select pg_temp.ok(not gimmi_v157_private.gimmi_consent_off(:'a'), 'согласие: отметка отзыва снята');

-- 3. Показ гостям и поисковикам: запретить можно всегда, повтор того же выбора записи не добавляет.
select pg_temp.fresh();
select pg_temp.ok(pg_temp.toggle(:'a', $q$select public.gimmi_publicity_save(true,true,(select '2026-12-20'::date))$q$, $q$select public.gimmi_publicity_save(false,false,'2026-12-20')$q$, 60) = '20/30|Слишком часто меняешь этот выбор. Повтори …', 'показ гостям: разрешить — 20 раз, запретить — всегда');
select pg_temp.ok((select not photo_guests and not seo from gimmi_v157_private.publicity where user_id=:'a') and (select count(*) from gimmi_v157_private.consents where user_id=:'a' and doc='publicity') = 40, 'показ гостям: в журнале 40 изменений, показ выключен');
select pg_temp.ok(pg_temp.many(:'a', $q$select public.gimmi_publicity_save(false,false,'2026-12-20')$q$, 5) = 5 and pg_temp.val($v$select count(*) from gimmi_v157_private.consents where user_id='00000000-0000-4000-8000-000000007021' and doc='publicity'$v$) = '40', 'показ гостям: повтор того же выбора строк не добавляет');
select pg_temp.fresh();
select pg_temp.ok(pg_temp.act(:'a', $q$select public.gimmi_publicity_save(true,true,'2026-12-20')$q$) = 'ok' and pg_temp.many(:'a', $q$select public.gimmi_publicity_save(true,false,'2026-12-20')$q$, 1) = 1
  and pg_temp.val($v$select details->>'seo_opt_in' from gimmi_v157_private.consents where user_id='00000000-0000-4000-8000-000000007021' and doc='publicity' and revoked_at is null$v$) = 'false', 'показ гостям: выключить одно из двух — запись о новом выборе');

-- 4. Согласие на замеры скорости.
select pg_temp.fresh();
select pg_temp.ok(pg_temp.toggle(:'a', $q$select public.gimmi_pure_v153('consent','{"enabled":true}')$q$, $q$select public.gimmi_pure_v153('consent','{"enabled":false}')$q$, 60) = '20/30|Слишком часто меняешь этот выбор. Повтори …'
  and pg_temp.val($v$select count(*) from gimmi_pure.consent where actor='00000000-0000-4000-8000-000000007021'$v$) = '40', 'замеры: включить — 20 раз в час, выключить — всегда');
select pg_temp.fresh();
select pg_temp.ok(pg_temp.act(:'a', $q$select public.gimmi_pure_v153('consent','{"enabled":true}')$q$) = 'ok', 'замеры: время прошло — включаются');

-- 5. Закрыть и открыть своё желание — и прямой правкой, и функцией сайта.
select pg_temp.fresh();
select set_config('request.jwt.claims', json_build_object('sub', :'a', 'role', 'authenticated', 'aal', 'aal1')::text, true);
insert into public.requests(id,buyer_id,title,description,category,city,budget) values
 ('00000000-0000-4000-8000-000000007031',:'a','Починить молнию на куртке','','Одежда','Пермь',1500),('00000000-0000-4000-8000-000000007032',:'a','Телескоп для начинающих','','Электроника','Пермь',9000);
select pg_temp.ok(pg_temp.toggle(:'a', $q$update public.requests set status='closed' where id='00000000-0000-4000-8000-000000007031'$q$, $q$update public.requests set status='open' where id='00000000-0000-4000-8000-000000007031'$q$, 60) = '30/20|Слишком часто открываешь желания заново. Повтори …', 'желание: открыть заново — 20 раз в час, закрыть — всегда');
select pg_temp.ok((select status from public.requests where id='00000000-0000-4000-8000-000000007031') = 'closed' and (select count(*) from gimi_v117_private.closures where request_id='00000000-0000-4000-8000-000000007031') = 21, 'желание: после отказа закрыто, закрытий в учёте 21');
select pg_temp.ok(pg_temp.act(:'a', $q$select public.hochu_request_set_status_v220('00000000-0000-4000-8000-000000007031','open')$q$) like 'Слишком часто открываешь желания заново.%', 'желание: функция сайта предел не обходит');
-- Продление просроченных и открытие базой (без человека) в счёт не идут.
update public.requests set status='closed', expired_at=now() where id='00000000-0000-4000-8000-000000007032';
select pg_temp.ok(pg_temp.act(:'a', $q$update public.requests set status='open', expired_at=null where id='00000000-0000-4000-8000-000000007032'$q$) not like 'Слишком часто%', 'желание: продлить просроченное предел не мешает');
select pg_temp.fresh();
select pg_temp.ok(pg_temp.act(:'a', $q$update public.requests set status='open' where id='00000000-0000-4000-8000-000000007031'$q$) = 'ok', 'желание: время прошло — открывается');

-- 6. Отклонить и вернуть предложение в торгах.
select set_config('request.jwt.claims', json_build_object('sub', :'a', 'role', 'authenticated', 'aal', 'aal1')::text, true);
insert into public.requests(id,buyer_id,title,description,category,city,budget) values ('00000000-0000-4000-8000-000000007033',:'a','Холодильник двухкамерный','','Бытовая техника','Пермь',50000);
select public.hochu_auction_start_v244('00000000-0000-4000-8000-000000007033', 24, 100);
select set_config('request.jwt.claims', json_build_object('sub', :'b', 'role', 'authenticated', 'aal', 'aal1')::text, true);
insert into public.offers(id,request_id,seller_id,price,description) values ('00000000-0000-4000-8000-000000007034','00000000-0000-4000-8000-000000007033',:'b',45000,'Есть в наличии, привезу');
select pg_temp.fresh();
select pg_temp.ok(pg_temp.toggle(:'a', $q$select public.hochu_trade_v55('feedback','{"offer_id":"00000000-0000-4000-8000-000000007034","active":true,"reason":"price"}')$q$, $q$select public.hochu_trade_v55('feedback','{"offer_id":"00000000-0000-4000-8000-000000007034","active":false}')$q$, 60) = '30/20|Слишком часто возвращаешь предложения. Повтори …'
  and pg_temp.val($v$select count(*) from hochu_auction_private.bid_marks where offer_id='00000000-0000-4000-8000-000000007034'$v$) = '41' and pg_temp.val($v$select active from hochu_trade_private.feedback where offer_id='00000000-0000-4000-8000-000000007034'$v$)::boolean, 'торги: вернуть предложение — 20 раз в час, после отказа оно остаётся отклонённым');
select pg_temp.fresh();
select pg_temp.ok(pg_temp.act(:'a', $q$select public.hochu_trade_v55('feedback','{"offer_id":"00000000-0000-4000-8000-000000007034","active":false}')$q$) = 'ok', 'торги: время прошло — возвращается');

-- 7. «Сообщить о похожей встрече».
insert into gimi_meet_private.meets(id,author_id,title,format,city,needed) values ('00000000-0000-4000-8000-000000007041',:'b','Настольные игры в субботу','boardgames','Пермь',4);
select pg_temp.fresh();
select pg_temp.ok(pg_temp.toggle(:'a', $q$select public.gimi_meet_next_v107('on','00000000-0000-4000-8000-000000007041')$q$, $q$select public.gimi_meet_next_v107('off','00000000-0000-4000-8000-000000007041')$q$, 60) = '20/30|Слишком часто включаешь это уведомление. Повтори …'
  and pg_temp.val($v$select count(*) from gimi_meet_private.next_subs where user_id='00000000-0000-4000-8000-000000007021'$v$) = '20', 'похожая встреча: включить — 20 раз в час, строк 20');
select pg_temp.fresh();
select pg_temp.ok(pg_temp.many(:'a', $q$select public.gimi_meet_next_v107('on','00000000-0000-4000-8000-000000007041')$q$, 25) = 25 and pg_temp.val($v$select count(*) from gimi_meet_private.next_subs where user_id='00000000-0000-4000-8000-000000007021'$v$) = '21', 'похожая встреча: повтор «включить» строк не добавляет и в счёт не идёт');

-- 8. Город регулярного желания и лишние данные закупки.
select pg_temp.ok(pg_temp.act(:'a', format($q$select public.hochu_social_v27('recurring_save', jsonb_build_object('title','Корм для кошки','category','Животные','city',repeat('я',%s),'budget',900,'interval_days',30,'next_at',now()+interval '3 days'))$q$, 101)) = 'Город — до 100 знаков' and not exists (select 1 from hochu_social_private.recurring where buyer_id=:'a'), 'регулярное желание: город в 101 знак отклонён');
select pg_temp.ok(pg_temp.act(:'a', format($q$select public.hochu_social_v27('recurring_save', jsonb_build_object('title','Корм для кошки','category','Животные','city',repeat('я',%s),'budget',900,'interval_days',30,'next_at',now()+interval '3 days'))$q$, 100)) = 'ok' and pg_temp.val($v$select count(*) from hochu_social_private.recurring where buyer_id='00000000-0000-4000-8000-000000007021'$v$) = '1', 'регулярное желание: город в 100 знаков принят');
select pg_temp.ok(pg_temp.act(:'a', $q$select public.hochu_crowd_v43('create', jsonb_build_object('token','00000000-0000-4000-8000-000000007051','title','  Кофе в зёрнах вместе ','category','Продукты питания','city','Пермь','description','Берём мешок на всех','target',5,'days',7,'wanted_price','900','image_paths','[]'::jsonb,'junk',repeat('х',1000000)))$q$) = 'ok'
  and pg_temp.val($v$select payload = '{"token":"00000000-0000-4000-8000-000000007051","title":"Кофе в зёрнах вместе","category":"Продукты питания","city":"Пермь","description":"Берём мешок на всех","target":"5","days":"7","wanted_price":"900"}'::jsonb from hochu_crowd_media_private.creations where owner_id='00000000-0000-4000-8000-000000007021'$v$)::boolean, 'закупка: сохранены только поля формы');
create temp table again(v jsonb); grant all on again to authenticated;
select pg_temp.act(:'a', $q$insert into again select public.hochu_crowd_v43('create', '{"token":"00000000-0000-4000-8000-000000007051","title":"Кофе в зёрнах вместе","category":"Продукты питания","city":"Пермь","description":"Берём мешок на всех","target":5,"days":7,"wanted_price":"900","image_paths":[]}')$q$);
select pg_temp.act(:'a', $q$insert into again select public.hochu_crowd_v43('create', '{"token":"00000000-0000-4000-8000-000000007051","title":"Чай вместе","category":"Продукты питания","city":"Пермь","description":"","target":5,"days":7}')$q$);
select pg_temp.ok((select array_agg((v->>'already_created')||':'||(v->>'submitted_data_changed')) from again) = '{true:false,true:true}', 'закупка: повтор узнаётся, изменённые данные — тоже');
select pg_temp.ok(not has_function_privilege('authenticated','gimmi_core.limit_rows()','execute') and not has_function_privilege('authenticated','gimmi_market.subscription_guard()','execute') and not has_function_privilege('authenticated','gimmi_market.reopen_limit()','execute'), 'права: функции пределов снаружи не вызываются');
-- Аудит 119, п. 859: своё обращение в поддержку — 30 переключений в час на человека.
select pg_temp.fresh();
delete from public.notifications;
select set_config('gimmi.t859', (public.hochu_service_v30('ticket_create', '{"id":"00000000-0000-4000-8000-000000008590","subject":"Не приходит письмо","category":"account","body":"Письмо с кодом не пришло, проверь."}'::jsonb))::text, true)
  from (select set_config('request.jwt.claims', json_build_object('sub', :'a', 'role', 'authenticated', 'aal', 'aal1')::text, true)) x;
create or replace function pg_temp.ticket(p text) returns text language sql as $$ select format('select public.hochu_service_v30(''ticket_status'', %L::jsonb)', json_build_object('id', '00000000-0000-4000-8000-000000008590', 'status', p)) $$;
select pg_temp.ok(pg_temp.toggle(:'a', pg_temp.ticket('closed'), pg_temp.ticket('in_progress'), 30) = '15/15|', 'обращение: 30 переключений в час проходят');
select pg_temp.ok((select count(*) from hochu_service_private.ticket_events where ticket_id='00000000-0000-4000-8000-000000008590') = 31, 'обращение: в журнале — создание и 30 переключений');
create temp table was859 as select md5(t::text) as t, (select count(*) from hochu_service_private.ticket_events) as n from hochu_service_private.tickets t where id='00000000-0000-4000-8000-000000008590';
select pg_temp.ok(regexp_replace(pg_temp.act(:'a', pg_temp.ticket('closed')), 'Повтори .*$', 'Повтори …') = 'Слишком часто закрываешь и открываешь обращение. Повтори …', 'обращение: 31-е — отказ');
select pg_temp.ok((select md5(t::text) from hochu_service_private.tickets t where id='00000000-0000-4000-8000-000000008590') = (select t from was859) and (select count(*) from hochu_service_private.ticket_events) = (select n from was859), 'обращение: отказ ничего не записал');
select pg_temp.ok(pg_temp.act(:'a', $q$select public.hochu_service_v30('ticket_reply', '{"id":"00000000-0000-4000-8000-000000008590","body":"Письмо всё ещё не пришло"}'::jsonb)$q$) = 'ok' and pg_temp.act(:'m', pg_temp.ticket('closed')) = 'ok', 'обращение: написать можно, сотрудника предел не касается');
select pg_temp.fresh();
select pg_temp.ok(pg_temp.act(:'a', pg_temp.ticket('in_progress')) = 'ok', 'обращение: прошёл час — снова можно');
rollback;
