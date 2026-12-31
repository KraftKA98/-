// Новый аудит, пп. 609, 484, 475, 473: что записано в уведомлении и кому оно приходит.
//   609 — назван товар (поле subject, заголовок на телефоне), суммы одним видом, вопрос и ответ целиком;
//   484 — об одном желании магазину одна запись; завершение сделки — одна запись;
//   475 — уведомление без желания и предложения помнит вид и номер объекта; запись без вида не пройдёт сторожа;
//   473 — решения, которых ждут: проверка, тариф, команда, контакты, задача, комментарий, жалоба — по одному уведомлению.
//   STAND_DB=<стенд> node supabase/tests/notices_v164_test.mjs
import { q, admin, run, mkUser, tally, refused, json, force, elder, wish, offer, pick, dealOf, step, drain, calm } from './deal_lib.mjs';
const { check, done } = tally('notices_v164');
const J = o => q(JSON.stringify(o)) + '::jsonb';
const social = (uid, action, data = {}) => { calm(); return run(uid, `select public.hochu_social_v27(${q(action)}, ${J(data)})`); };
const rows = (uid, where = 'true') => JSON.parse(admin(`select coalesce(json_agg(x order by x.created_at, x.id), '[]') from (select id, title, body, subject, kind, ref, request_id, offer_id, created_at from public.notifications where recipient_id = ${q(uid)} and ${where}) x`));
const told = (uid, title) => rows(uid, `title = ${q(title)}`);
const count = (uid, title) => told(uid, title).length;
// На телефон: вместо сети — таблица; подписка на устройство у всех, тихие часы выключены.
admin(`create table public.t_net (id bigint generated always as identity, body jsonb);
  create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language sql as $$ insert into public.t_net (body) values ($2) returning id $$;
  insert into gimi_private.push_config_v67 (key, value) values ('hook_secret', 'test-secret-0123456789abcdef'), ('vapid_private', 'test-private'), ('vapid_public', 'test-public')
  on conflict (key) do update set value = excluded.value`);
const phone = uid => admin(`insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth) values (${q(uid)}, ${q('https://fcm.googleapis.com/fcm/send/' + uid)}, repeat('k', 40), repeat('a', 16));
  insert into gimmi_push.prefs (user_id, quiet) values (${q(uid)}, false) on conflict (user_id) do update set quiet = false`);
const sent = title => Number(admin(`select count(*) from public.t_net where body ->> 'title' = ${q(title)}`));
const lastSent = uid => JSON.parse(admin(`select coalesce((select json_build_object('title', t.body ->> 'title', 'body', t.body ->> 'body') from public.t_net t
  where t.body ->> 'tag' in (select n.id::text from public.notifications n where n.recipient_id = ${q(uid)}) order by t.id desc limit 1), '{}')`));

const A = mkUser('buyer'), B = mkUser('seller'), S2 = mkUser('seller2'), M = mkUser('moderator'), BOSS = mkUser('owner');
elder(A, B, S2, M, BOSS);
admin(`insert into public.hochu_admins (user_id) values (${q(M)}); insert into public.hochu_owners (user_id) values (${q(BOSS)}) on conflict do nothing`);
[A, B, S2].forEach(phone);

console.log('1. Сделка от предложения до отзыва: в каждом уведомлении назван товар (п. 609)');
{
  const BIKE = 'Велосипед городской';
  const w = wish(A, BIKE), o = offer(B, w, 55900); drain(); // предложение доходит до покупателя раньше выбора
  const picked = pick(A, o), one = { w, o, d: dealOf(o) }; drain();
  for (const [who, name] of [[A, 'agree'], [B, 'agree'], [B, 'ready'], [B, 'shipped']]) { const r = step(who, one.d, name); if (!r.ok) check('шаг ' + name, false, r); }
  check('на телефон покупателя: «Заказ отправлен: Велосипед городской»', sent('Заказ отправлен: ' + BIKE) === 1 && lastSent(A).body === 'Когда получишь заказ — подтверди получение в сделке.', lastSent(A));
  const got = step(A, one.d, 'received'); drain();
  const review = run(A, `select public.hochu_review_seller_v8(${q(one.d)}, 5, 'Всё привезли вовремя')`); drain();
  const all = [...rows(A), ...rows(B)].filter(n => n.request_id || n.offer_id);
  check('(посев) сделка пройдена до отзыва, уведомлений по ней не меньше семи', picked.ok && got.ok && review.ok && all.length >= 7, [got, review, all.length]);
  check('у каждого уведомления по желанию или предложению записано название товара', all.every(n => n.subject === BIKE), all.filter(n => n.subject !== BIKE).map(n => n.title));
  check('заголовки в колокольчике прежние — по ним сайт узнаёт событие', count(A, 'Заказ отправлен') === 1 && count(B, 'Твоё предложение выбрано') === 1 && count(A, 'Заказ готов к передаче') === 1);
  check('завершение одним нажатием — продавцу одна запись (п. 484)', count(B, 'Покупатель подтвердил получение') === 1 && count(B, 'Сделка завершена') === 0 && rows(B, `body like '%дождаться, когда покупатель завершит%'`).length === 0);
  check('на телефон продавца: событие и товар в заголовке', sent('Покупатель подтвердил получение: ' + BIKE) === 1 && sent('Новый отзыв: ' + BIKE) === 1, lastSent(B));
  check('новое предложение на телефоне — как раньше: цена в заголовке, товар в тексте', sent('Новое предложение: 55 900 ₽') === 1 && sent('Новое предложение по твоему желанию: ' + BIKE) === 0);
  check('название, уже стоящее в тексте, в заголовок не дублируется', sent('Твоё предложение выбрано') === 1 && /«Велосипед городской»/.test(told(B, 'Твоё предложение выбрано')[0].body), told(B, 'Твоё предложение выбрано'));
  const none = admin(`select count(*) from public.notifications where title ~ '\\d[.,]\\d\\d ?₽|\\d,\\d{3}' or body ~ '\\d\\.\\d\\d ?₽|\\d,\\d{3} ?₽'`);
  check('нигде нет «.00 ₽» и «6,490 ₽»', none === '0', none);
}

console.log('2. Суммы одним видом, вопрос и ответ целиком, торги (п. 609)');
{
  const money = t => admin(`select gimmi_outbox.money_text(${q(t)})`);
  check('«26900.00 ₽» → «26 900 ₽», «6,490 ₽» → «6 490 ₽», копейки остаются', money('цена 26900.00 ₽, было 6,490 ₽ и 1234567.5 ₽') === 'цена 26 900 ₽, было 6 490 ₽ и 1 234 567,50 ₽');
  check('записанное по-русски и числа без рубля не меняются', money('от 1 до 1 000 000 ₽, 0,01 ₽, 3.14 кг, 12000 шт') === 'от 1 до 1 000 000 ₽, 0,01 ₽, 3.14 кг, 12000 шт');
  admin(`insert into public.notifications (recipient_id, title, body) values (${q(S2)}, 'Цена 12500.00 ₽', 'В закупке цена 6,490.00 ₽ за штуку')`);
  const raw = told(S2, 'Цена 12 500 ₽')[0];
  check('любая запись уведомления проходит через общую функцию', raw?.body === 'В закупке цена 6 490 ₽ за штуку', rows(S2));

  const W = wish(A, 'Шкаф в прихожую'); drain();
  const QUESTION = 'Какая нужна глубина и есть ли лифт в доме?';
  const asked = run(B, `select public.hochu_question_ask_v249(${q(W)}, ${q(QUESTION)})`);
  const n1 = told(A, 'Новый вопрос к желанию')[0];
  check('вопрос продавца — целиком в тексте, желание — в названии', asked.ok && n1?.body === QUESTION && n1.subject === 'Шкаф в прихожую', [asked, n1]);
  check('на телефоне: «Новый вопрос к желанию: Шкаф в прихожую» и сам вопрос', sent('Новый вопрос к желанию: Шкаф в прихожую') === 1 && lastSent(A).body === QUESTION, lastSent(A));
  const Q1 = admin(`select id from hochu_questions_private.questions where request_id = ${q(W)}`);
  const ANSWER = 'Глубина до 45 см, лифт грузовой есть.';
  const answered = run(A, `select public.hochu_question_answer_v249(${q(Q1)}, ${q(ANSWER)})`);
  check('ответ покупателя — целиком в тексте', answered.ok && told(B, 'Покупатель ответил на вопрос')[0]?.body === ANSWER, [answered, told(B, 'Покупатель ответил на вопрос')]);

  // «Не называть товар»: названия в «…» закрыты, вопрос на экран блокировки не попадает; в колокольчике всё как было.
  const off = run(A, 'select public.gimmi_push_prefs(p_names => false)');
  check('переключатель записан и отдан сайту', off.ok && json(off).names === false && admin(`select names from gimmi_push.prefs where user_id = ${q(A)}`) === 'f', off);
  check('прежний вызов настройки (без нового параметра) не трогает переключатель', json(run(A, `select public.gimmi_push_prefs(p_tz => 'Europe/Moscow', p_quiet => false)`)).names === false);
  const ask2 = run(S2, `select public.hochu_question_ask_v249(${q(W)}, 'Нужна ли сборка на месте?')`);
  check('выключено: в заголовке нет названия, текста вопроса на телефоне нет', ask2.ok && lastSent(A).title === 'Новый вопрос к желанию' && lastSent(A).body === 'Открой ГИММИ, чтобы прочитать.', lastSent(A));
  admin(`insert into public.notifications (recipient_id, request_id, title, body) values (${q(A)}, ${q(W)}, 'Желание скоро закроется', 'Срок желания «Шкаф в прихожую» истекает меньше чем через сутки.')`);
  check('выключено: название в тексте закрыто, в колокольчике осталось', lastSent(A).body === 'Срок желания «…» истекает меньше чем через сутки.' && /«Шкаф в прихожую»/.test(told(A, 'Желание скоро закроется')[0].body), lastSent(A));
  check('включить обратно можно', json(run(A, 'select public.gimmi_push_prefs(p_names => true)')).names === true);

  const T = wish(A, 'Холодильник двухкамерный', 'Электроника', 60000);
  const started = run(A, `select public.hochu_auction_start_v244(${q(T)}::uuid, 24, 500)`);
  const o1 = offer(B, T, 50000), o2 = offer(S2, T, 49000); drain();
  const beaten = told(B, 'Твою цену перебили')[0];
  check('«Твою цену перебили»: лучшая цена и твоя', started.ok && !!o1 && !!o2 && beaten?.body === 'Лучшая цена теперь 49 000 ₽, твоя — 50 000 ₽. Можно снизить свою ставку до окончания торгов.' && beaten.subject === 'Холодильник двухкамерный', [started, beaten]);
  const lower = run(B, `select public.hochu_auction_lower_v244(${q(o1)}::uuid, 48000::numeric, 50000::numeric)`); drain();
  check('«Продавец снизил цену»: сумма с пробелом', lower.ok && told(A, 'Продавец снизил цену').some(n => n.body === 'Новая цена 48 000 ₽ по желанию «Холодильник двухкамерный»'), [lower, told(A, 'Продавец снизил цену')]);
}

console.log('3. Одно желание — одно уведомление магазину (п. 484)');
{
  const license = (uid, plan = 'business') => admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(uid)}, ${q(plan)}, now() + interval '30 days', 'Проверка уведомлений на стенде')
    on conflict (user_id) do update set plan = excluded.plan, valid_until = excluded.valid_until`);
  const shop = (uid, name) => admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(uid)}, ${q(name)}, ${q('https://example.test/' + name.length + Math.random())}, 'Екатеринбург') returning id`);
  const stock = sid => admin(`insert into hochu_social_private.rules (shop_id, monitor) values (${q(sid)}, true) on conflict (shop_id) do update set monitor = true;
    insert into hochu_growth_private.products (shop_id, sku, title, category, price, stock, url) values (${q(sid)}, ${q('sku-' + Math.random())}, 'Велосипед дорожный', 'Велосипеды', 30000, 3, 'https://example.test/p')`);
  const both = mkUser('shop-both'), only = mkUser('shop-monitor'), plain = mkUser('shop-sub'), two = mkUser('shop-two');
  elder(both, only, plain, two);
  for (const u of [both, only, two]) license(u, 'pro');
  stock(shop(both, 'ТехноДом 96')); stock(shop(only, 'Велик')); stock(shop(two, 'Первый')); stock(shop(two, 'Второй'));
  for (const u of [both, plain]) admin(`insert into public.seller_subscriptions (seller_id, category, city) values (${q(u)}, 'Велосипеды', '')`);
  const W = wish(A, 'Велосипед для города', 'Велосипеды', 40000); drain();
  const about = uid => rows(uid, `request_id = ${q(W)}`);
  check('подписка и мониторинг: одна запись, к ней дописано «Подходит к твоему каталогу.»', about(both).length === 1 && /Подходит к твоему каталогу\.$/.test(about(both)[0].body) && /«Велосипед для города»/.test(about(both)[0].body), about(both));
  check('только мониторинг: одна запись с названием и городом', about(only).length === 1 && about(only)[0].title === 'Расширенный мониторинг · новая заявка' && about(only)[0].body.startsWith('«Велосипед для города», Екатеринбург — подходит к твоему каталогу.'), about(only));
  check('только подписка: одна «Подходящая заявка» без приписки', about(plain).length === 1 && about(plain)[0].title === 'Подходящая заявка' && !/каталогу/.test(about(plain)[0].body), about(plain));
  check('владельцу двух магазинов — одна запись, а не две', about(two).length === 1, about(two));
  const late = mkUser('shop-late'); elder(late);
  for (const u of [only, late]) admin(`insert into public.seller_subscriptions (seller_id, category, city) values (${q(u)}, 'Велосипеды', '')`);
  admin(`select gimmi_outbox.request_match(r, '{"wave": 2}'::jsonb) from public.requests r where r.id = ${q(W)}`);
  check('следующая волна: кому уже написал мониторинг — не пишем, новому подписчику пишем', about(only).length === 1 && about(late).length === 1 && about(late)[0].title === 'Подходящая заявка', [about(only).length, about(late)]);
  admin(`delete from hochu_social_private.monitor_seen where request_id = ${q(W)}; insert into hochu_growth_private.sharing (request_id, enabled) values (${q(W)}, true) on conflict (request_id) do update set enabled = true;
    update hochu_social_private.rules set next_run = now() - interval '1 minute'; select hochu_social_private.tick()`);
  check('повторный проход мониторинга уже сказанное не повторяет', about(both).length === 1 && about(only).length === 1 && about(two).length === 1, [about(both).length, about(only).length, about(two).length]);
}

console.log('4. Уведомление помнит, о чём оно (п. 475)');
{
  const meet = admin('select gen_random_uuid()'); // номер встречи: ссылка без внешнего ключа, сама встреча для записи не нужна
  admin(`select gimi_meet_private.say(${q(B)}, 'Встреча отменена', '«Настолки в субботу»: автор отменил встречу.', ${q(meet)});
         select gimi_meet_private.say(${q(B)}, 'Освободилось место', '«Настолки в субботу»: освободилось место.', ${q(meet)})`);
  const m1 = told(B, 'Встреча отменена')[0], m2 = told(B, 'Освободилось место')[0];
  check('встреча: вид meet и номер встречи; «Освободилось место» — вид seat', m1?.kind === 'meet' && m1.ref === meet && m2?.kind === 'seat' && m2.ref === meet, [m1, m2]);
  const bare = admin(`select coalesce(string_agg(p.oid::regprocedure::text, ', '), '') from pg_proc p where p.prosrc ~ 'gimi_meet_private\\.say\\(' and regexp_replace(p.prosrc, ', ''(quiet|again|seat|moved)''', '', 'g') ~ 'gimi_meet_private\\.say\\([^;]*''\\);'`);
  check('все вызовы помощника встреч передают номер встречи', bare === '', bare);

  // совместная покупка и команда: записи соседних модулей получают вид и номер объекта, сами записи не дублируются
  const crowdSrc = admin(`select count(*) from pg_proc p where p.oid in ('gimmi_crowd.tell(uuid,text,text,uuid,uuid,text)'::regprocedure, 'public.gimmi_crowd_close_bid(uuid,text)'::regprocedure, 'public.hochu_crowd_price_change_v203(uuid,numeric)'::regprocedure)
    and p.prosrc ~ 'recipient_id,\\s*kind,\\s*ref' and p.prosrc ~ '''crowd'''`);
  check('совместная покупка: все три записи передают вид crowd и номер группы', crowdSrc === '3', crowdSrc);
  const teamSrc = admin(`select (length(p.prosrc) - length(replace(p.prosrc, '''team'', v_shop', ''))) / length('''team'', v_shop') from pg_proc p where p.oid = 'public.gimmi_team(text,jsonb)'::regprocedure`);
  check('команда: «Роль изменена», «Новый сотрудник», «Сотрудник вышел» и ответ на приглашение — вид team и номер магазина', teamSrc === '4', teamSrc);

  const W = wish(A, 'Самокат детский'); drain();
  const rep = run(B, `insert into public.hochu_reports (reporter_id, target_type, target_id, reason, details) values (${q(B)}, 'request', ${q(W)}, 'spam', 'Похоже на рекламу') returning id`); drain();
  const rid = rep.out?.split('\n')[0], r1 = told(M, 'Новая жалоба')[0];
  check('жалоба модератору: вид report и номер жалобы', rep.ok && r1?.kind === 'report' && r1.ref === rid, [rep, r1]);

  admin(`select gimmi_alerts.tell('Всплеск жалоб', 'Жалоб за час: 12. Открой «Модерацию».'); select gimmi_ops_v151.alert('test:notices', 'Фоновая задача: ошибка', '«проверка»: сбой')`);
  check('сигнал владельцу — owner, сигнал о сбое — ops', told(BOSS, 'Всплеск жалоб')[0]?.kind === 'owner' && told(M, 'Фоновая задача: ошибка')[0]?.kind === 'ops', [told(BOSS, 'Всплеск жалоб'), told(M, 'Фоновая задача: ошибка')]);

  const TITLES = { '⭐ PRO подключён': 'pro', 'Деньги за PRO возвращены': 'pro', '⭐ Срок PRO завершился': 'pro', '⏳ PRO скоро закончится': 'pro', 'Пора повторить покупку': 'repeat',
    'Предложение к регулярной покупке': 'repeat', 'Скоро удалим старые желания': 'oldwish', 'Скоро удалим старую переписку': 'oldchat', 'Имя изменено, проверяем': 'name',
    'Имя в профиле изменено': 'name', 'Имя «Мир» разрешено': 'name', 'Обмен с МойСклад остановился': 'biz', 'Приглашение в ХОЧУ Network': 'network', 'Поддержка · новое обращение': 'tickets',
    'Споры без движения': 'cases', 'Новая заявка продавца на проверку': 'verify', 'Проверенный продавец сменил имя': 'verify', 'Отзыв согласия на обработку данных': 'consent',
    'Совместная покупка: новая цена': 'crowd' };
  admin(`insert into public.notifications (recipient_id, title, body) select ${q(S2)}, t, 'проверка вида' from unnest(array[${Object.keys(TITLES).map(q).join(',')}]) t`);
  const kinds = Object.fromEntries(rows(S2, `body = 'проверка вида'`).map(n => [n.title, n.kind]));
  check('записи без ссылки получают вид по заголовку: ' + Object.keys(TITLES).length + ' заголовков', Object.entries(TITLES).every(([t, k]) => kinds[t] === k), Object.entries(TITLES).filter(([t, k]) => kinds[t] !== k).map(([t]) => t + '=' + kinds[t]));
  admin(`insert into public.notifications (recipient_id, request_id, title, body) values (${q(S2)}, ${q(W)}, 'Пора повторить покупку', 'со ссылкой на желание')`);
  check('у записи с желанием вид не подставляется — кнопка ведёт к желанию', rows(S2, `body = 'со ссылкой на желание'`)[0].kind === null);
  const shape = (() => { try { admin(`insert into public.notifications (recipient_id, title, body, kind) values (${q(S2)}, 'x', 'y', 'Не вид')`); return 'записалось'; } catch (e) { return String(e.stderr || e); } })();
  check('вид — только строчные латинские буквы', /notifications_kind_shape/.test(shape), shape);

  /* Сторож: запись уведомления без желания, предложения и вопроса должна либо передать kind, либо иметь заголовок из таблицы
     gimmi_outbox.notice_kind, либо быть из тех, что сайт открывает по самой записи (перечень ниже — с причиной). */
  const LINKED = {
    'gimmi_wish_delete(uuid,boolean)': 'желание удалено: открывать больше нечего, название — в тексте (п. 409)',
    'gimi_meet_private.ask_outcome(uuid)': 'ответ о встрече: связь в gimi_meet_private.outcomes, кнопка «Ответить»',
    'gimi_meet_private.next_notify()': 'новый сбор: связь в gimi_meet_private.next_subs, кнопка «Открыть встречу»',
    'gimi_v126_private.note(uuid,uuid,text,text)': 'идея: связь в gimi_v126_private.notices, кнопка «Открыть идею»',
    'gimmi_access.notify(jsonb)': 'безопасность аккаунта: кнопки «Вернуть доступ» и «Отменить» по заголовку «Безопасность: …»',
    'gimmi_digest.portion(jsonb)': 'недельная сводка: кнопка «Открыть подборку»',
    'gimmi_market.check_site()': 'состояние сайта: кнопка «Открыть»',
    'gimmi_market.tick()': 'набор в группу: связь в gimmi_market.links, кнопка «Открыть»',
    'hochu_kindness_private.api(text,jsonb)': '«Добрые дела»: раздела на сайте и входа в функцию с сайта нет — уведомления не возникают',
    'hochu_service_private.api(text,jsonb)': 'ответ и статус обращения: кнопка «Открыть обращение» по номеру в заголовке; новое обращение — вид tickets'
  };
  const defs = JSON.parse(admin(`select coalesce(json_agg(json_build_object('fn', p.oid::regprocedure::text, 'src', p.prosrc)), '[]') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname !~ '^(pg_|information_schema)' and p.prosrc ~* 'insert into public\\.notifications'`));
  const bad = [];
  for (const { fn, src } of defs) {
    for (const m of src.matchAll(/insert into public\.notifications\s*\(([^)]*)\)([^;]*);/gi)) {
      const cols = m[1].split(',').map(s => s.trim().toLowerCase());
      if (cols.some(c => ['offer_id', 'request_id', 'question_id', 'kind'].includes(c)) || LINKED[fn]) continue;
      // заголовки — строки с заглавной буквы без точки на конце, до 70 знаков
      const titles = [...m[2].matchAll(/'((?:[^']|'')+)'/g)].map(x => x[1]).filter(t => /^[⭐⏳👥А-ЯЁ]/.test(t) && t.length <= 70 && !/[.:,»] ?$/.test(t) && !/^(DD|FM|UTC|Europe)/.test(t));
      const lost = titles.filter(t => admin(`select gimmi_outbox.notice_kind(${q(t)}) is null`) === 't');
      // заголовок может стоять не первой строкой: достаточно, чтобы вид получил хотя бы один, а без вида не осталось строк, похожих на заголовок события
      if (!titles.length || lost.length === titles.length) bad.push(fn + ': ' + (lost.join(' | ') || 'заголовок не найден'));
    }
  }
  check('сторож: каждая запись без ссылки передаёт вид или стоит в таблице видов (функций с записью: ' + defs.length + ')', bad.length === 0 && defs.length > 60, bad);
  check('перечень исключений не устарел: все функции из него есть в базе', Object.keys(LINKED).every(fn => defs.some(d => d.fn === fn)), Object.keys(LINKED).filter(fn => !defs.some(d => d.fn === fn)));
}

console.log('5. Решения, которых ждут (п. 473)');
{
  const before = admin('select count(*) from public.notifications');
  // проверка продавца
  const seller = name => { const id = mkUser(name); force(`update public.profiles set display_name = ${q(name)}, seller_type = 'business' where id = ${q(id)}`); return id; };
  const submit = (who, inn) => run(who, `select public.hochu_verification_submit_v181('ip', 'ИП Иванов Иван Иванович', ${q(inn)}, '304500116000157')`);
  const review = (id, decision, note) => run(M, `select public.hochu_verification_review_v181(${q(id)}, ${q(decision)}, ${q(note)})`);
  const V1 = seller('Мебель Урала'), V2 = seller('Кофейня на углу');
  const s1 = submit(V1, '500100732259'), ok1 = review(V1, 'approve', 'Сверено с открытым реестром ФНС'); drain();
  const yes = told(V1, 'Проверка пройдена');
  check('проверка пройдена: продавцу одно уведомление про знак на карточке', s1.ok && ok1.ok && yes.length === 1 && yes[0].kind === 'verified' && /знак проверенного продавца/.test(yes[0].body), [s1, ok1, yes]);
  const again = review(V1, 'approve', 'Сверено с открытым реестром ФНС'); drain();
  check('повторное решение отклонено и второй раз не уведомляет', refused(again, 'Invalid status transition') && count(V1, 'Проверка пройдена') === 1, again);
  const s2 = submit(V2, '772816897505'), no2 = review(V2, 'reject', 'Реквизиты не найдены в реестре.'); drain();
  check('проверка не пройдена: причина — в тексте', s2.ok && no2.ok && told(V2, 'Проверка не пройдена')[0]?.body === 'Причина: Реквизиты не найдены в реестре. Исправь данные и отправь заявку ещё раз.', [s2, no2, told(V2, 'Проверка не пройдена')]);
  const rev = review(V1, 'revoke', 'Истёк срок действия документов'); drain();
  check('знак снят — тоже с причиной', rev.ok && /^Причина: Истёк срок действия документов\./.test(told(V1, 'Знак проверки снят')[0]?.body || ''), [rev, told(V1, 'Знак проверки снят')]);
  check('решение не уведомляет никого, кроме продавца', admin(`select count(*) from public.notifications where kind = 'verified' and recipient_id not in (${q(V1)}, ${q(V2)})`) === '0');

  // тариф
  // Тарифный сценарий отдельно включён только на тестовом стенде.
  admin("update gimmi_v156_private.flags set enabled=true,needs_edition=false where key='platform_paid_sale'");
  const P = mkUser('plan-seller'); elder(P);
  const want = social(P, 'plan_request', { plan: 'pro', note: 'Хочу мониторинг' }); drain();
  check('заявка на тариф: владелец площадки узнаёт о ней', want.ok && told(BOSS, 'Новая заявка на тариф')[0]?.kind === 'owner' && /тариф PRO/.test(told(BOSS, 'Новая заявка на тариф')[0].body), [want, told(BOSS, 'Новая заявка на тариф')]);
  const grant = social(BOSS, 'license_grant', { user_id: P, plan: 'pro', days: 30, reason: 'Заявка продавца одобрена' }); drain();
  const day = admin(`select gimmi_market.day_text(now() + interval '30 days')`), plan = told(P, 'Тариф включён');
  check('тариф включён: «действует до …» — продавцу', grant.ok && plan.length === 1 && plan[0].kind === 'plan' && plan[0].body === `Тариф «PRO» действует до ${day}. Инструменты — в кабинете продавца.`, [grant, plan]);

  admin("update gimmi_v156_private.flags set enabled=false,needs_edition=true where key='platform_paid_sale'");

  // команда
  const OWN = mkUser('shop-owner'), EMP = mkUser('employee'); elder(OWN, EMP);
  admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(OWN)}, 'business', now() + interval '30 days', 'Проверка командных функций на стенде')`);
  const SHOP = admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(OWN)}, 'ТехноДом 96', 'https://example.test/td96', 'Екатеринбург') returning id`);
  const inv = social(OWN, 'team_invite', { shop_id: SHOP, user_id: EMP, role: 'manager' }); drain();
  const invite = told(EMP, 'Приглашение в команду');
  check('приглашение в команду: сотруднику — кто зовёт и на какую роль', inv.ok && invite.length === 1 && invite[0].kind === 'invite' && invite[0].ref === SHOP && invite[0].body === '«ТехноДом 96» приглашает тебя в команду магазина: роль — менеджер. Прими приглашение или откажись.', [inv, invite]);
  const acc = social(EMP, 'team_accept', { shop_id: SHOP, accept: true }); drain();
  const accepted = told(OWN, 'Приглашение в команду принято');
  check('принял — владелец магазина узнал', acc.ok && accepted.length === 1 && accepted[0].kind === 'team' && accepted[0].ref === SHOP && /теперь в команде магазина «ТехноДом 96»/.test(accepted[0].body), [acc, accepted]);
  try { social(EMP, 'team_accept', { shop_id: SHOP, accept: true }); } catch { /* ignore: «Приглашение больше не действует» — отказ проверяет team_v164 */ } drain();
  check('повторный ответ на приглашение отклонён и не уведомляет', count(OWN, 'Приглашение в команду принято') === 1);

  // контакты покупателя
  const W = wish(A, 'Диван угловой серый', 'Диваны и кресла', 90000); drain();
  admin(`insert into hochu_growth_private.sharing (request_id, enabled) values (${q(W)}, true) on conflict (request_id) do update set enabled = true;
    insert into hochu_social_private.qualification (request_id, deadline, leads_enabled, contact) values (${q(W)}, current_date + 20, true, 'пишите в чат')`);
  const unlock = social(OWN, 'lead_unlock', { shop_id: SHOP, request_id: W }); drain();
  const askc = told(A, 'Магазин просит твои контакты');
  check('запрос контактов: покупателю — кто просит и по какому желанию', unlock.ok && askc.length === 1 && askc[0].kind === 'contact' && askc[0].ref === SHOP && askc[0].request_id === W && askc[0].subject === 'Диван угловой серый' && askc[0].body.startsWith('«ТехноДом 96» хочет связаться'), [unlock, askc]);
  social(OWN, 'lead_unlock', { shop_id: SHOP, request_id: W }); drain();
  check('повторный запрос тех же контактов не уведомляет', count(A, 'Магазин просит твои контакты') === 1);
  const show = social(A, 'contact_review', { shop_id: SHOP, request_id: W, approve: true }); drain();
  const opened = told(OWN, 'Покупатель открыл контакты');
  check('покупатель показал контакты — магазину ответ', show.ok && opened.length === 1 && opened[0].kind === 'lead' && opened[0].ref === SHOP && opened[0].request_id === W, [show, opened]);
  social(A, 'contact_review', { shop_id: SHOP, request_id: W, approve: true }); drain();
  check('то же решение второй раз не уведомляет', count(OWN, 'Покупатель открыл контакты') === 1);
  const hide = social(A, 'contact_review', { shop_id: SHOP, request_id: W, approve: false }); drain();
  check('передумал — магазин узнаёт об отказе', hide.ok && count(OWN, 'Покупатель не стал показывать контакты') === 1 && admin(`select contact_status from hochu_social_private.lead_access where shop_id = ${q(SHOP)} and request_id = ${q(W)}`) === 'declined', hide);

  // задача сотруднику
  const task = social(OWN, 'task_save', { shop_id: SHOP, request_id: W, assignee_id: EMP, due_at: '' }); drain();
  const mine = told(EMP, 'Тебе назначили желание');
  check('назначили желание: сотруднику одно уведомление с названием', task.ok && mine.length === 1 && mine[0].kind === 'task' && mine[0].ref === SHOP && mine[0].subject === 'Диван угловой серый' && /в задачах магазина «ТехноДом 96»\.$/.test(mine[0].body), [task, mine]);
  social(OWN, 'task_save', { shop_id: SHOP, request_id: W, assignee_id: EMP, due_at: '' }); drain();
  check('тот же исполнитель ещё раз — без второго уведомления', count(EMP, 'Тебе назначили желание') === 1);
  const left = json(run(EMP, `select public.gimmi_team('leave', ${q(JSON.stringify({ shop_id: SHOP }))}::jsonb)`)); drain();
  const leftNote = told(OWN, 'Сотрудник вышел из команды');
  check('вышел из команды: одно уведомление владельцу (его пишет сама команда), с видом и номером магазина', leftNote.length === 1 && leftNote[0].kind === 'team' && leftNote[0].ref === SHOP && told(OWN, 'Приглашение в команду отклонено').length === 0, [left, leftNote]);

  // комментарий
  admin(`insert into hochu_social_private.settings (user_id, enabled) values (${q(A)}, true), (${q(B)}, true) on conflict (user_id) do update set enabled = true`);
  const c1 = social(B, 'comment_add', { kind: 'wish', id: W, body: 'У нас такой есть в наличии, привезём завтра' }); drain();
  const com = told(A, 'Новый комментарий');
  check('комментарий к желанию: автору — кто и что написал', c1.ok && com.length === 1 && com[0].kind === 'comment' && com[0].request_id === W && /: У нас такой есть в наличии, привезём завтра$/.test(com[0].body), [c1, com]);
  const c2 = social(B, 'comment_add', { kind: 'wish', id: W, body: 'Уточню ещё размеры спального места' }); drain();
  check('второй комментарий за час, пока первый не прочитан, — без второго уведомления', c2.ok && count(A, 'Новый комментарий') === 1);
  admin(`update public.notifications set read_at = now() where recipient_id = ${q(A)} and title = 'Новый комментарий'`);
  const c3 = social(B, 'comment_add', { kind: 'wish', id: W, body: 'И цвет можно выбрать из трёх' }); drain();
  check('прочитал — о следующем комментарии сообщаем снова', c3.ok && count(A, 'Новый комментарий') === 2);
  const own = social(A, 'comment_add', { kind: 'wish', id: W, body: 'Спасибо, жду подробности' }); drain();
  check('свой комментарий автора не уведомляет', own.ok && count(A, 'Новый комментарий') === 2);

  // жалоба
  const rep = run(B, `insert into public.hochu_reports (reporter_id, target_type, target_id, reason, details) values (${q(B)}, 'request', ${q(W)}, 'fraud', 'Просит предоплату') returning id`); drain();
  const R = rep.out?.split('\n')[0];
  const res = run(M, `select public.hochu_admin_action_v10('resolve_report', ${q(R)})`); drain();
  const fin = told(B, 'Мы проверили твою жалобу');
  check('жалоба рассмотрена: заявителю — «приняты меры», без подробностей о наказании', rep.ok && res.ok && fin.length === 1 && fin[0].kind === 'reported' && fin[0].ref === R && /^Жалоба на желание от \d+ [а-я]+: приняты меры\./.test(fin[0].body) && !/скрыт|блокир|огранич/i.test(fin[0].body), [rep, res, fin]);
  const res2 = run(M, `select public.hochu_admin_action_v10('resolve_report', ${q(R)})`); drain();
  check('жалоба уже закрыта: повторное решение отклонено и не уведомляет', !res2.ok && count(B, 'Мы проверили твою жалобу') === 1, res2);
  const W2 = wish(A, 'Кресло-качалка'); drain();
  const rep2 = run(S2, `insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (${q(S2)}, 'request', ${q(W2)}, 'spam') returning id`); drain();
  const dis = run(M, `select public.hochu_admin_action_v10('dismiss_report', ${q(rep2.out?.split('\n')[0])})`); drain();
  check('жалоба отклонена: «нарушений не нашли»', rep2.ok && dis.ok && /: нарушений не нашли\. Если есть новые подробности, напиши в поддержку\.$/.test(told(S2, 'Мы проверили твою жалобу')[0]?.body || ''), [dis, told(S2, 'Мы проверили твою жалобу')]);
  check('(посев) раздел 5 записал уведомления', Number(admin('select count(*) from public.notifications')) > Number(before));
  check('помощники очереди с сайта не вызвать', [A, null].every(u => refused(run(u, `select gimmi_outbox.tell(${q(A)}, 'plan', null, 'x', 'y')`), 'permission denied for schema gimmi_outbox')));
}
done();
