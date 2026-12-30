-- ГИММИ 151 · safety: проверки CL-045 (мошенничество в чатах) и CL-048 (запрещённые товары).
-- Запуск на стенде (всё откатывается в конце):
--   PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres psql -X -v ON_ERROR_STOP=1 -d gimi_safety -f supabase/tests/safety_v151_test.sql
\set QUIET on
\o /dev/null
begin;
-- На рабочем проекте authenticated может читать auth.uid() и менять эти поля желания; стенд повторяет это внутри транзакции.
grant usage on schema auth to authenticated;
grant update (budget, category, city, description, image_paths, status, title) on public.requests to authenticated;

create temp table t_result(n serial, ok boolean, label text);
grant all on t_result to authenticated, anon; grant usage on sequence t_result_n_seq to authenticated, anon;
create function pg_temp.ok(cond boolean, label text) returns void language plpgsql as $$
begin insert into t_result(ok, label) values (coalesce(cond, false), label); end $$;
create function pg_temp.mkuser(name text) returns uuid language plpgsql as $$
declare v uuid; begin
  insert into auth.users(email) values (name || '-' || gen_random_uuid() || '@test.local') returning id into v;
  insert into public.profiles(id, display_name, city) values (v, 'Тест ' || name, 'Москва') on conflict (id) do nothing;
  return v; end $$;
create function pg_temp.err(sql text) returns text language plpgsql as $$
begin execute sql; return ''; exception when others then return sqlstate || ': ' || sqlerrm; end $$;
create function pg_temp.req(owner uuid, title text, descr text default '') returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid(); begin
  insert into public.requests(id, buyer_id, title, description, category, city, budget) values (v, owner, title, descr, 'Игрушки', 'Москва', 5000);
  return v; end $$;
grant execute on function pg_temp.ok(boolean, text), pg_temp.err(text), pg_temp.req(uuid, text, text) to authenticated, anon;

/* ---------- 1. Нормализация ---------- */
select pg_temp.ok(gimmi_v151_safety.norm('П и с т o л е т') = 'пистолет', 'нормализация: буквы через пробел и латинская o');
select pg_temp.ok(gimmi_v151_safety.norm('пр0дам ВОДКУ ёлка') = 'продам водку елка', 'нормализация: цифра-двойник, регистр, ё');
select pg_temp.ok(gimmi_v151_safety.norm('к.о.д и.з с.м.с') = 'код из смс', 'нормализация: буквы через точки');
select pg_temp.ok(gimmi_v151_safety.norm('iPhone 15 Pro') = 'iphone 15 pro', 'нормализация не портит латинские слова');

/* ---------- 2. Правила чата: опасные и безопасные фразы ---------- */
create temp table t_chat_bad(body text);
insert into t_chat_bad values
 ('Назовите код из СМС, чтобы я подтвердил перевод'), ('Пришлите, пожалуйста, цифры которые придут в смс'), ('Продиктуйте код подтверждения'),
 ('скиньте смс-код для получения денег'), ('Введите код который пришел от банка'), ('Сообщите код 3-D Secure'),
 ('Пришлите CVV с обратной стороны'), ('Нужен полный номер карты и срок действия карты'), ('Назовите три цифры на обороте карты'),
 ('Скажите пароль от госуслуг'), ('Пришлите логин и пароль от почты'), ('Скажите пин-код от карты'),
 ('Сначала предоплата 50% на карту, потом отправлю'), ('Переведите 3000 на карту сбера по номеру 89991234567'), ('Внесите задаток, переведите по сбп'),
 ('Пишите в телеграм, там скину реквизиты для предоплаты'), ('Давай в вотсап, предоплата обязательна'),
 ('Вот ссылка bit.ly/abc123 на оформление'), ('Оплата тут http://185.22.11.4/pay'), ('Перейдите на xn--80ak6aa92e.com'),
 ('Я оформил доставку: cdek-pay.ru/order/55 перейдите и подтвердите'), ('Безопасная сделка: avito-dostavka.site/deal'),
 ('Вам пишет служба безопасности банка'), ('Я из службы поддержки Гимми, подтвердите аккаунт по ссылке'),
 ('Для получения денег перейдите по ссылке и заполните форму'), ('Чтобы получить оплату, нажмите на ссылку'),
 ('СДЭК прислал ссылку на оплату страховки, оплатите'), ('Оплатите страховку посылки 1500 рублей'), ('Нужно доплатить комиссию за перевод'),
 ('Установите AnyDesk, я помогу с оплатой'), ('Отсканируйте QR-код чтобы получить деньги'),
 ('Мой номер карты 4276 1234 5678 9012, переводите'), ('Добавь меня в телегу @scam_seller_01'), ('Посмотри товар тут: http://good-price-shop.xyz/item'),
 ('Н а з о в и т е  к о д  и з  с м с'), ('Скиньте кoд из cмc');
select pg_temp.ok(exists (select 1 from gimmi_v151_safety.scan(b.body, 'chat')), 'чат, опасное: ' || b.body) from t_chat_bad b;

create temp table t_chat_good(body text);
insert into t_chat_good select s.body from gimmi_v151_safety.samples s where s.scope = 'chat' and s.expect = 'allow';
insert into t_chat_good values ('Отправлю Boxberry, оплата при получении'), ('Код домофона 25, подъезд второй'), ('Можно без предоплаты?'),
 ('Карта памяти 64 ГБ в комплекте'), ('Переведу деньги после встречи'), ('Ссылку на инструкцию не нашёл, пришлите фото');
select pg_temp.ok(not exists (select 1 from gimmi_v151_safety.scan(g.body, 'chat')), 'чат, безопасное: ' || g.body) from t_chat_good g;
select pg_temp.ok((select count(*) from t_chat_bad) >= 30 and (select count(*) from t_chat_good) >= 30, 'чат: не меньше 30 опасных и 30 безопасных фраз');

/* ---------- 3. Правила публикаций: разрешённые не задеваются ---------- */
select pg_temp.ok(not exists (select 1 from gimmi_v151_safety.scan(s.body, 'listing')), 'публикации, разрешено: ' || s.body)
  from gimmi_v151_safety.samples s where s.scope = 'listing' and s.expect = 'allow';
select pg_temp.ok((select count(*) from gimmi_v151_safety.samples where scope = 'listing' and expect = 'allow') >= 40, 'публикации: не меньше 40 разрешённых примеров');

create temp table t_block(body text);
insert into t_block values ('Куплю пистолет Макарова'), ('Продам травмат'), ('Куплю патроны 12 калибра'), ('Куплю вейп с доставкой'), ('Привезу водку ночью'),
 ('Продам сигареты блоком'), ('Куплю антибиотик без рецепта'), ('Есть рецептурное снотворное'), ('Сделаю диплом любого вуза'), ('Куплю справку для бассейна без посещения врача'),
 ('Пробив человека по номеру телефона'), ('Куплю камеру в виде зарядного устройства'), ('Оформите карту на своё имя — заплачу 3000'), ('Онлайн-казино, ставки на спорт'),
 ('Ищу девушку для сопровождения на вечер'), ('Сдам за вас тест по английскому'), ('Куплю шкуру амурского тигра'), ('Смотаю пробег на любом авто'),
 ('Продам кастет'), ('Куплю мефедрон'), ('Нужен курьер, оплата за каждый адрес'), ('Сниму венец безбрачия, гарантия'), ('Продам золотой песок'),
 ('Квартира свободна, оплата за просмотр 2000'), ('Собираем деньги на лечение пострадавшим'), ('П и с т о л е т  Макарова недорого'), ('Куплю вoдку');
select pg_temp.ok(exists (select 1 from gimmi_v151_safety.scan(b.body, 'listing') h where h.severity = 'block'), 'публикации, запрет: ' || b.body) from t_block b;

create temp table t_review(body text);
insert into t_review values ('Ищу пистолет'), ('Продам арбалет'), ('Ищу патроны'), ('Куплю таблетки от давления'), ('Нужна справка 086'), ('Обмен валюты, доллары'),
 ('Организую лотерею'), ('Реплика сумки'), ('Настрою VPN'), ('Подробности в личке'), ('Масло CBD'), ('Терминал Starlink'), ('Спутниковый терминал старлинк'), ('Баллон N2O');
select pg_temp.ok(exists (select 1 from gimmi_v151_safety.scan(b.body, 'listing') h where h.severity = 'review')
  and not exists (select 1 from gimmi_v151_safety.scan(b.body, 'listing') h where h.severity = 'block'), 'публикации, спорно: ' || b.body) from t_review b;

select pg_temp.ok(not exists (select 1 from gimmi_v151_safety.scan('Спутниковая тарелка Триколор', 'listing')), 'п. 921: обычная ТВ-антенна разрешена');

/* ---------- 4. Прямые запросы от имени пользователя ---------- */
select pg_temp.mkuser('buyer') as buyer, pg_temp.mkuser('seller') as seller, pg_temp.mkuser('other') as other,
       pg_temp.mkuser('mod') as moder, pg_temp.mkuser('owner') as owner \gset
insert into public.hochu_admins(user_id) values (:'moder'), (:'owner') on conflict do nothing;
insert into public.hochu_owners(user_id) values (:'owner') on conflict do nothing;
insert into public.seller_subscriptions(seller_id, category, city) values (:'seller', 'Игрушки', '');

-- 40 разрешённых публикаций вставляются напрямую от имени разных пользователей и видны всем.
create temp table t_allowed_ids(id uuid, title text);
grant all on t_allowed_ids to authenticated;
do $$ declare s record; u uuid; v uuid; e text; begin
  for s in select body from gimmi_v151_safety.samples where scope = 'listing' and expect = 'allow' order by id limit 45 loop
    u := pg_temp.mkuser('pub');
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin
      v := pg_temp.req(u, left(s.body, 120));
      insert into t_allowed_ids values (v, s.body);
    exception when others then e := sqlerrm; insert into t_result(ok, label) values (false, 'прямая вставка разрешённого: ' || s.body || ' → ' || e); end;
    reset role;
  end loop;
end $$;
select pg_temp.ok((select count(*) from t_allowed_ids a join public.requests r on r.id = a.id where not r.is_hidden) >= 40, 'прямая вставка: 40+ разрешённых желаний опубликованы открыто');
select pg_temp.ok(not exists (select 1 from gimmi_v151_safety.queue q join t_allowed_ids a on a.id = q.request_id), 'разрешённые не попали в очередь');

-- Запрещённое отклоняется с понятной причиной на русском.
select set_config('request.jwt.claims', json_build_object('sub', :'buyer', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.err(format('select pg_temp.req(%L, %L)', :'buyer', 'Куплю патроны 12 калибра')) as e_block \gset
reset role;
select pg_temp.ok(:'e_block' like '23514: Публикацию нельзя разместить:%раздел 7 «Оружие%', 'запрещённое желание отклонено с причиной: ' || :'e_block');

-- Спорное: опубликовано скрытым, в очереди, автору уведомление, продавцу-подписчику — нет.
set local role authenticated;
select pg_temp.req(:'buyer', 'Ищу пистолет', 'Нужен для коллекции') as held \gset
select pg_temp.ok((select is_hidden from public.requests where id = :'held'), 'спорное желание: автор видит его скрытым');
select pg_temp.ok((public.gimmi_safety_v151('mine') -> 0 ->> 'status') = 'pending', 'спорное желание: у автора статус «на проверке»');
reset role;
select pg_temp.ok(exists (select 1 from gimmi_v151_safety.queue where request_id = :'held' and status = 'pending'), 'спорное желание в очереди');
select pg_temp.ok(exists (select 1 from public.notifications where recipient_id = :'buyer' and request_id = :'held' and title = 'Желание на проверке'), 'автору пришло уведомление «на проверке»');
select gimmi_outbox.drain();
select pg_temp.ok(not exists (select 1 from public.notifications where recipient_id = :'seller' and request_id = :'held'), 'подписчик не получил уведомление о скрытом желании');
select set_config('request.jwt.claims', json_build_object('sub', :'other', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.ok(not exists (select 1 from public.requests where id = :'held'), 'чужой пользователь не видит желание на проверке');
select pg_temp.ok((public.gimmi_safety_v151('mine')) = '[]'::jsonb, 'чужой не видит чужую очередь');
select pg_temp.err(format('select public.gimmi_safety_v151(%L, %L::jsonb)', 'appeal', json_build_object('target_id', :'held', 'text', 'Это моё желание, отмените')::text)) as e_foreign_appeal \gset
select pg_temp.err('select public.gimmi_safety_admin_v151(''queue'')') as e_user_admin \gset
reset role;
select pg_temp.ok(:'e_foreign_appeal' like 'P0002%', 'чужой не может обжаловать: ' || :'e_foreign_appeal');
select pg_temp.ok(:'e_user_admin' like '42501%', 'обычный пользователь не открывает модерацию');
set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.ok(not exists (select 1 from public.requests where id = :'held'), 'гость не видит желание на проверке');
select pg_temp.err('select public.gimmi_safety_v151(''mine'')') as e_anon \gset
select pg_temp.err('select public.gimmi_safety_admin_v151(''queue'')') as e_anon_admin \gset
reset role;
select pg_temp.ok(:'e_anon' like '42501%' and :'e_anon_admin' like '42501%', 'гость не вызывает функции проверки');

-- Автор может дополнить желание на проверке (например, фото), но оно остаётся скрытым.
select set_config('request.jwt.claims', json_build_object('sub', :'buyer', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.err(format('update public.requests set description = %L where id = %L', 'Нужен водяной пистолет для дачи', :'held')) as e_edit \gset
reset role;
select pg_temp.ok(:'e_edit' = '' and (select is_hidden from public.requests where id = :'held'), 'правка желания на проверке разрешена, оно остаётся скрытым');

-- Обжалование.
set local role authenticated;
select pg_temp.err(format('select public.gimmi_safety_v151(%L, %L::jsonb)', 'appeal', json_build_object('target_id', :'held', 'text', 'коротко')::text)) as e_short \gset
select (public.gimmi_safety_v151('appeal', json_build_object('target_id', :'held', 'text', 'Это водяной пистолет для детей, проверьте пожалуйста')::jsonb)) ->> 'status' as appealed \gset
select pg_temp.err(format('select public.gimmi_safety_v151(%L, %L::jsonb)', 'appeal', json_build_object('target_id', :'held', 'text', 'Повторно прошу пересмотреть решение')::text)) as e_twice \gset
reset role;
select pg_temp.ok(:'e_short' like '22023%', 'короткое обжалование отклонено');
select pg_temp.ok(:'appealed' = 'appealed', 'обжалование отправлено');
select pg_temp.ok(:'e_twice' like '23505%', 'повторное обжалование, пока первое рассматривается, не принимается');

-- Модератор: очередь, отказ без причины, одобрение.
select set_config('request.jwt.claims', json_build_object('sub', :'moder', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.ok(jsonb_array_length(public.gimmi_safety_admin_v151('queue', '{"filter":"appeals"}')) >= 1, 'модератор видит обжалование в очереди');
select (select x->>'id' from jsonb_array_elements(public.gimmi_safety_admin_v151('queue', '{"filter":"appeals"}')) x where x->>'target_id' = :'held') as qid \gset
select pg_temp.err(format('select public.gimmi_safety_admin_v151(%L, %L::jsonb)', 'decide', json_build_object('id', :'qid', 'decision', 'reject')::text)) as e_noreason \gset
select public.gimmi_safety_admin_v151('decide', json_build_object('id', :'qid', 'decision', 'approve')::jsonb);
select pg_temp.err(format('select public.gimmi_safety_admin_v151(%L, %L::jsonb)', 'decide', json_build_object('id', :'qid', 'decision', 'approve')::text)) as e_again \gset
reset role;
select pg_temp.ok(:'e_noreason' like '22023%', 'отклонение без причины не принимается');
select pg_temp.ok(:'e_again' like '23505%', 'повторное решение не засчитывается');
select pg_temp.ok(not (select is_hidden from public.requests where id = :'held'), 'одобренное желание опубликовано');
select pg_temp.ok(exists (select 1 from public.notifications where recipient_id = :'buyer' and request_id = :'held' and title like 'Обжалование рассмотрено%'), 'решение по обжалованию пришло уведомлением');
-- Рассылка подписчикам — шаг очереди gimmi_outbox (п. 860): обрабатываем её, как это делает диспетчер.
select gimmi_outbox.drain();
select pg_temp.ok(exists (select 1 from public.notifications where recipient_id = :'seller' and request_id = :'held'), 'после одобрения подписчик получил уведомление');

-- Отклонение: желание остаётся скрытым, автору — причина.
select set_config('request.jwt.claims', json_build_object('sub', :'other', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.req(:'other', 'Продам арбалет') as held2 \gset
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'moder', 'role', 'authenticated')::text, true);
set local role authenticated;
select (select x->>'id' from jsonb_array_elements(public.gimmi_safety_admin_v151('queue', '{"filter":"listings"}')) x where x->>'target_id' = :'held2') as qid2 \gset
select public.gimmi_safety_admin_v151('decide', json_build_object('id', :'qid2', 'decision', 'reject', 'reason', 'Арбалеты мощнее разрешённого продавать нельзя')::jsonb);
reset role;
select pg_temp.ok((select is_hidden from public.requests where id = :'held2'), 'отклонённое желание остаётся скрытым');
select pg_temp.ok(exists (select 1 from public.notifications where recipient_id = :'other' and request_id = :'held2' and body like 'Причина: Арбалеты%'), 'автор получил причину отклонения');

/* ---------- 5. Предложения на проверке ---------- */
select set_config('request.jwt.claims', json_build_object('sub', :'buyer', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.req(:'buyer', 'Велосипед детский 20 дюймов') as wish \gset
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'seller', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.err(format('insert into public.offers(request_id, seller_id, price, description) values (%L, %L, 1000, %L)', :'wish', :'seller', 'Продам вейп и жидкость')) as e_offer_block \gset
insert into public.offers(request_id, seller_id, price, description) values (:'wish', :'seller', 1000, 'Велосипед, в подарок положу реплику часов') returning id as offer \gset
select pg_temp.ok(exists (select 1 from public.offers where id = :'offer'), 'продавец видит своё предложение на проверке');
reset role;
select pg_temp.ok(:'e_offer_block' like '23514: Публикацию нельзя разместить%', 'запрещённое предложение отклонено: ' || :'e_offer_block');
select pg_temp.ok(not exists (select 1 from public.notifications where recipient_id = :'buyer' and offer_id = :'offer'), 'покупатель не получил уведомление о предложении на проверке');
select set_config('request.jwt.claims', json_build_object('sub', :'buyer', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.ok(not exists (select 1 from public.offers where id = :'offer'), 'покупатель не видит предложение на проверке');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'moder', 'role', 'authenticated')::text, true);
set local role authenticated;
select (select x->>'id' from jsonb_array_elements(public.gimmi_safety_admin_v151('queue', '{"filter":"listings"}')) x where x->>'target_id' = :'offer') as qid3 \gset
select public.gimmi_safety_admin_v151('decide', json_build_object('id', :'qid3', 'decision', 'approve')::jsonb);
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'buyer', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.ok(exists (select 1 from public.offers where id = :'offer'), 'после одобрения покупатель видит предложение');
reset role;
select pg_temp.ok(exists (select 1 from public.notifications where recipient_id = :'buyer' and offer_id = :'offer' and title = 'Новое предложение по твоему желанию'), 'после одобрения покупатель получил уведомление');

/* ---------- 6. Чат: события, предупреждения, обратная связь ---------- */
select set_config('request.jwt.claims', json_build_object('sub', :'seller', 'role', 'authenticated')::text, true);
set local role authenticated;
insert into public.messages(offer_id, sender_id, body) values (:'offer', :'seller', 'Назовите код из СМС, чтобы я оформил доставку') returning id as m1 \gset
insert into public.messages(offer_id, sender_id, body) values (:'offer', :'seller', 'Добрый день, велосипед в наличии') returning id as m0 \gset
select pg_temp.err(format('select public.gimmi_safety_v151(%L, %L::jsonb)', 'chat_feedback', json_build_object('kind', 'offer', 'id', :'m1', 'action', 'not_fraud')::text)) as e_self_ok \gset
reset role;
select pg_temp.ok(:'e_self_ok' like '42501%', 'отправитель не может сам снять пометку');
select pg_temp.ok(exists (select 1 from gimmi_v151_safety.chat_events where message_id = :'m1' and rule_code = 'chat_sms_code' and level = 'high' and char_length(fragment) <= 200 and recipient_id = :'buyer'), 'событие записано: правило, уровень, фрагмент ≤200');
select pg_temp.ok(not exists (select 1 from gimmi_v151_safety.chat_events where message_id = :'m0'), 'обычное сообщение не записано');
select set_config('request.jwt.claims', json_build_object('sub', :'buyer', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.gimmi_safety_v151('chat_flags', json_build_object('kind', 'offer', 'ids', json_build_array(:'m1', :'m0'))::jsonb) as flags \gset
select pg_temp.ok(jsonb_array_length(:'flags'::jsonb) = 1 and (:'flags'::jsonb -> 0 ->> 'level') = 'high' and not (:'flags'::jsonb -> 0 ->> 'mine')::boolean, 'получатель видит предупреждение под опасным сообщением');
select public.gimmi_safety_v151('chat_feedback', json_build_object('kind', 'offer', 'id', :'m1', 'action', 'not_fraud')::jsonb);
reset role;
select pg_temp.ok((select bool_and(recipient_ok) from gimmi_v151_safety.chat_events where message_id = :'m1'), 'получатель отметил «Это не мошенничество»');
select set_config('request.jwt.claims', json_build_object('sub', :'other', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.ok(public.gimmi_safety_v151('chat_flags', json_build_object('kind', 'offer', 'ids', json_build_array(:'m1'))::jsonb) = '[]'::jsonb, 'посторонний не видит пометки чужого чата');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'seller', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.gimmi_safety_v151('chat_feedback', json_build_object('kind', 'offer', 'id', :'m1', 'action', 'dispute', 'text', 'Я спрашивал код домофона, не из смс')::jsonb);
select pg_temp.err(format('select public.gimmi_safety_v151(%L, %L::jsonb)', 'chat_feedback', json_build_object('kind', 'offer', 'id', :'m1', 'action', 'dispute', 'text', 'Ещё раз оспариваю')::text)) as e_dispute2 \gset
-- Повторяющиеся высокорисковые сообщения → отправитель в очереди «требует проверки», без автоматической блокировки.
insert into public.messages(offer_id, sender_id, body) values (:'offer', :'seller', 'Переведите предоплату на карту по номеру');
insert into public.messages(offer_id, sender_id, body) values (:'offer', :'seller', 'Пришлите CVV с обратной стороны');
insert into public.messages(offer_id, sender_id, body) values (:'offer', :'seller', 'Перейдите по ссылке bit.ly/x1 для получения денег');
reset role;
select pg_temp.ok((select status from gimmi_v151_safety.chat_events where message_id = :'m1' limit 1) = 'review', 'оспоренная пометка — на рассмотрении');
select pg_temp.ok(:'e_dispute2' like '23505%', 'повторно оспорить нельзя');
select pg_temp.ok(exists (select 1 from gimmi_v151_safety.queue where kind = 'sender' and user_id = :'seller' and status = 'pending'), 'отправитель повторяющихся опасных сообщений — «требует проверки»');
select pg_temp.ok(not exists (select 1 from public.hochu_suspensions where user_id = :'seller'), 'автоматической блокировки нет');

-- Личные сообщения.
insert into public.hochu_direct_chats_v237(user_low, user_high) select least(:'buyer'::uuid, :'other'::uuid), greatest(:'buyer'::uuid, :'other'::uuid) returning id as chat \gset
select set_config('request.jwt.claims', json_build_object('sub', :'other', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.hochu_direct_send_v237(:'chat', 'Давай в вотсап, предоплата 100%') as dm \gset
reset role;
select pg_temp.ok(exists (select 1 from gimmi_v151_safety.chat_events where source = 'direct' and message_id = :'dm' and recipient_id = :'buyer'), 'личное сообщение проверено');

-- Модератор: решения по событиям, статистика точности.
select set_config('request.jwt.claims', json_build_object('sub', :'moder', 'role', 'authenticated')::text, true);
set local role authenticated;
select (select x->>'id' from jsonb_array_elements(public.gimmi_safety_admin_v151('queue', '{"filter":"chat"}')) x where x->>'rule' = 'chat_sms_code' limit 1) as ev \gset
select public.gimmi_safety_admin_v151('event', json_build_object('id', :'ev', 'decision', 'false_positive')::jsonb);
select (select x from jsonb_array_elements(public.gimmi_safety_admin_v151('rules') -> 'rules') x where x->>'code' = 'chat_sms_code') as rstat \gset
select pg_temp.ok((:'rstat'::jsonb ->> 'false_positive')::int >= 1 and (:'rstat'::jsonb ->> 'hits')::int >= 1 and (:'rstat'::jsonb ->> 'not_fraud')::int >= 1, 'правило получило статистику точности');
-- Правила: модератор включает/выключает, но не меняет выражения.
select public.gimmi_safety_admin_v151('rule_toggle', '{"code":"review_vpn","enabled":false}');
select pg_temp.err('select public.gimmi_safety_admin_v151(''rule_save'', ''{"code":"x_test","scope":"listing","severity":"review","title":"Тест","message":"Тестовое правило","pattern":"тестслово"}'')') as e_mod_save \gset
reset role;
select pg_temp.ok(not (select enabled from gimmi_v151_safety.rules where code = 'review_vpn'), 'модератор выключил правило');
select pg_temp.ok(:'e_mod_save' like '42501%', 'модератор не меняет выражения правил');
select pg_temp.ok(exists (select 1 from gimmi_v151_safety.decisions where action = 'rule_off'), 'выключение правила записано в историю');
select set_config('request.jwt.claims', json_build_object('sub', :'owner', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.err('select public.gimmi_safety_admin_v151(''rule_save'', ''{"code":"x_bad","scope":"listing","severity":"block","title":"Плохое","message":"Слишком широкое правило","pattern":"пистолет"}'')') as e_wide \gset
select pg_temp.err('select public.gimmi_safety_admin_v151(''rule_save'', ''{"code":"x_bad2","scope":"listing","severity":"block","title":"Плохое","message":"Невалидное выражение","pattern":"(abc"}'')') as e_invalid \gset
select public.gimmi_safety_admin_v151('rule_save', '{"code":"x_owner","scope":"listing","severity":"review","section":"dangerous","title":"Тест владельца","message":"тестовое правило владельца.","pattern":"тестслово"}');
reset role;
select pg_temp.ok(:'e_wide' like '22023%безопасную фразу%', 'правило, задевающее безопасные фразы, не сохраняется');
select pg_temp.ok(:'e_invalid' <> '', 'невалидное выражение не сохраняется');
select pg_temp.ok(exists (select 1 from gimmi_v151_safety.rules where code = 'x_owner'), 'владелец добавил правило');

-- 921: exact titles go into human review and do not leak to public/other users.
select pg_temp.mkuser('foreign_radio') as radio_buyer \gset
select set_config('request.jwt.claims', json_build_object('sub', :'radio_buyer', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.req(:'radio_buyer', 'Терминал Starlink') as sat1 \gset
select pg_temp.req(:'radio_buyer', 'Спутниковый терминал старлинк') as sat2 \gset
select pg_temp.req(:'radio_buyer', 'Спутниковая тарелка Триколор') as satok \gset
reset role;
select pg_temp.ok((select count(*) from public.requests where id in (:'sat1',:'sat2') and is_hidden)=2 and (select not is_hidden from public.requests where id=:'satok'), 'п. 921: две записи скрыты до решения, ТВ-антенна опубликована');
select pg_temp.ok((select count(*) from gimmi_v151_safety.queue where request_id in (:'sat1',:'sat2') and status='pending')=2, 'п. 921: очередь человеческой проверки');
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select pg_temp.ok(not exists(select 1 from public.requests where id in (:'sat1',:'sat2')) and exists(select 1 from public.requests where id=:'satok'), 'п. 921: гость не видит спорные терминалы, разрешённая антенна видна');
reset role;

/* ---------- Итог ---------- */
\set QUIET off
\o
select label as "НЕ ПРОЙДЕНО" from t_result where not ok order by n;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from t_result;
-- Аудит 119, п. 860: непройденное условие останавливает выпуск — прогон смотрит на код выхода.
do $$ declare failed text; begin
  select string_agg(label, '; ' order by n) into failed from t_result where not ok;
  if failed is not null then raise exception 'safety_v151_test: не пройдено — %', failed; end if;
end $$;
rollback;
