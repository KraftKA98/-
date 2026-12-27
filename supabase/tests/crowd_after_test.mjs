// Новый аудит, пп. 471 и 472: уведомления участникам совместной покупки и «что дальше» после итога.
//  471 — подтверждение открыто → сообщение каждому участнику; за 12 часов до конца — только не ответившим; итог —
//        участникам и продавцу; об одном этапе — одно сообщение; у уведомления есть своя группа («Открыть группу»).
//  472 — участник видит продавца (имя, оценка, проверка) и до ответа; продавец после итога видит имена подтвердивших;
//        «Написать всем» — каждому в личный чат; чёрный список учитывается.
//   STAND_DB=<стенд> node supabase/tests/crowd_after_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 800)); } };
const refused = (r, text) => !r.ok && r.err === text;
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const one = sql => admin(sql).split('\n')[0];
const drain = () => admin('select gimmi_outbox.drain(500)');

const group = (creator, title, wanted = 3000) => one(`insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at, wanted_price)
  values (${q(creator)}, ${q(title)}, 'Техника', 'Екатеринбург', 'Берём вместе, доставка в один адрес', 10, now() + interval '5 days', ${wanted}) returning id`);
const join = (uid, g) => { calm(); return run(uid, `select public.hochu_crowd_membership_v200(${q(g)}::uuid, true)`); };
const bid = (uid, g, min, price) => { calm(); return run(uid, `select public.hochu_crowd_bid_v200(${q(g)}::uuid, ${min}, ${price}, 'Новые, с гарантией')`); };
const open = (uid, b) => run(uid, `select public.hochu_crowd_open_deal_v211(${q(b)}::uuid)`);
const answer = (uid, d, yes) => run(uid, `select public.hochu_crowd_respond_deal_v211(${q(d)}::uuid, ${q(yes ? 'confirmed' : 'declined')})`);
const status = (uid, g) => JSON.parse(run(uid, `select public.hochu_crowd_deal_status_v213(${q(g)}::uuid)`).out);
// Уведомления человека по группе: по умолчанию — этапы подтверждения (без «Новой доступной цены», она приходит до него).
const notes = (uid, g, price = false) => admin(`select coalesce(string_agg(l.stage || '=' || n.title || ' | ' || n.body, E'\\n' order by n.created_at, n.id), '') from public.notifications n
  join gimmi_crowd.notice_links l on l.notification_id = n.id where n.recipient_id = ${q(uid)} and l.campaign_id = ${q(g)} and (l.stage = 'price') = ${price}`).split('\n').filter(Boolean);
const stages = (uid, g) => notes(uid, g).map(x => x.split('=')[0]).join(',');
const remind = d => { admin(`update gimmi_ops_v151.jobs set run_at = now() - interval '1 minute' where dedupe_key = ${q('crowd-remind:' + d)} and status = 'pending'`); return drain(); };
const expire = d => { admin(`update public.hochu_crowd_deals_v210 set created_at = now() - interval '49 hours', confirmation_deadline = now() - interval '1 hour' where id = ${q(d)}`); admin('select public.hochu_crowd_expire_batch_v215()'); return drain(); };
const jobsFor = d => admin(`select coalesce(string_agg(payload->>'event', ',' order by id), '') from gimmi_ops_v151.jobs where kind = 'outbox:crowd' and payload->>'deal' = ${q(d)}`);

const A = mkUser('org'), B = mkUser('b'), C = mkUser('c'), D = mkUser('d'), E = mkUser('e'), S = mkUser('seller');
admin(`update public.profiles set display_name = 'Марина К.' where id = ${q(B)}; update public.profiles set display_name = 'Олег' where id = ${q(C)};
  update public.profiles set display_name = 'Ирина' where id = ${q(A)}; update public.profiles set display_name = 'Склад «Тёплый дом»' where id = ${q(S)}`);

console.log('1. п. 471: подтверждение открыто → сообщение каждому участнику');
const G = group(A, 'Обогреватели конвекторные');
[A, B, C, D].forEach(u => join(u, G));
const b1 = bid(S, G, 2, 2500);
drain();
const o1 = open(S, b1.out), d1 = o1.out;
check('(посев) продавец открыл подтверждение; в очереди — «открыто» и напоминание', o1.ok && jobsFor(d1) === 'opened,remind', [o1, jobsFor(d1)]);
check('до обработки очереди уведомлений нет (не триггером)', notes(B, G).length === 0);
drain();
{
  const n = notes(B, G);
  const until = one(`select gimmi_crowd.when_text(confirmation_deadline) from public.hochu_crowd_deals_v210 where id = ${q(d1)}`);
  check('участнику: «Подтверди совместную покупку до <день>, <время> (МСК)», в тексте товар, сумма и порог',
    n.length === 1 && n[0] === `opened=Подтверди совместную покупку до ${until} | «Обогреватели конвекторные»: 2 500 ₽ за штуку, если согласятся не меньше 2 человек. Подтверди или откажись на странице группы. ГИММИ деньги не списывает.` && /^\d{1,2} [а-я]+, \d\d:\d\d \(МСК\)$/.test(until), n);
  check('сообщение получили все четверо, по одному', [A, B, C, D].every(u => stages(u, G) === 'opened'), [A, B, C, D].map(u => stages(u, G)));
  check('продавец сам открыл подтверждение — ему об открытии не пишем', stages(S, G) === '', stages(S, G));
  check('у уведомления есть своя группа — для кнопки «Открыть группу»', run(B, `select public.gimmi_crowd_notice_target((select n.id from public.notifications n where n.recipient_id = ${q(B)} order by created_at desc limit 1))`).out === G);
  check('чужое уведомление группу не отдаёт', run(E, `select public.gimmi_crowd_notice_target((select n.id from public.notifications n where n.recipient_id = ${q(B)} order by created_at desc limit 1))`).out === '');
  check('тема для уведомления на телефон — совместные покупки', admin(`select gimmi_push.topic('Подтверди совместную покупку до 26 декабря, 14:00 (МСК)')`) === 'meet');
}

console.log('2. п. 471: напоминание — только не ответившим; повтор этапа не дублируется');
answer(B, d1, true); answer(D, d1, false);
remind(d1);
check('напоминание пришло молчащим (A, C) и не пришло ответившим (B, D)', stages(A, G) === 'opened,remind' && stages(C, G) === 'opened,remind' && stages(B, G) === 'opened' && stages(D, G) === 'opened', [A, B, C, D].map(u => stages(u, G)));
check('в напоминании — товар, сумма и счёт', /^remind=Совместная покупка ждёт твоего ответа до .+ \(МСК\) \| «Обогреватели конвекторные»: 2 500 ₽ за штуку\. Подтвердили 1, нужно не меньше 2\. Без ответа ты в покупку не попадёшь\.$/.test(notes(A, G)[1]), notes(A, G)[1]);
admin(`select gimmi_crowd.notify(${q(JSON.stringify({ deal: d1, event: 'opened', by: S }))}::jsonb); select gimmi_crowd.notify(${q(JSON.stringify({ deal: d1, event: 'remind' }))}::jsonb)`);
check('тот же этап второй раз человеку не приходит', stages(A, G) === 'opened,remind' && stages(B, G) === 'opened', [stages(A, G), stages(B, G)]);

console.log('3. пп. 471 и 472: итог «состоялась» — участникам и продавцу; имена и чаты');
answer(C, d1, true);
{
  let s = status(B, G);
  check('до итога участник уже видит продавца: имя, оценка, проверка', s.status === 'confirming' && s.seller?.name === 'Склад «Тёплый дом»' && 'rating' in s.seller && s.seller.verified === false && s.buyers === null, s);
  check('до итога продавец имён покупателей не видит', status(S, G).buyers === null);
  expire(d1);
  s = status(B, G);
  check('срок вышел: двое согласны при пороге 2 — состоялась', s.status === 'completed', s);
  check('подтвердившему: «Совместная покупка состоялась: …» с числом покупателей, суммой и именем продавца',
    notes(B, G).at(-1) === 'done=Совместная покупка состоялась: Обогреватели конвекторные | Состоялась: 2 покупателя, 2 500 ₽ за штуку. Продавец — Склад «Тёплый дом». Напиши ему со страницы группы и договорись об оплате и получении.', notes(B, G).at(-1));
  check('отказавшемуся и молчавшему — итог без приглашения к продавцу', [D, A].every(u => notes(u, G).at(-1) === 'done=Совместная покупка состоялась: Обогреватели конвекторные | Состоялась: 2 покупателя, 2 500 ₽ за штуку. Ты участие не подтверждал — для тебя покупка не оформлена.'), [notes(D, G).at(-1), notes(A, G).at(-1)]);
  check('продавцу — итог со ссылкой на имена и «Написать всем»', notes(S, G).join('\n') === 'done=Совместная покупка состоялась: Обогреватели конвекторные | Состоялась: 2 покупателя, 2 500 ₽ за штуку. Имена покупателей и кнопка «Написать всем» — на странице группы.', notes(S, G));
  check('на подтверждение — не больше трёх сообщений человеку', [A, B, C, D, S].every(u => notes(u, G).length <= 3), [A, B, C, D, S].map(u => notes(u, G).length));
  const seller = status(S, G);
  check('продавец видит имена подтвердивших — только имя из профиля', JSON.stringify(seller.buyers.map(x => x.name)) === '["Марина К.","Олег"]' && seller.buyers.every(x => Object.keys(x).sort().join() === 'id,name'), seller.buyers);
  check('участник имён других покупателей не получает', status(B, G).buyers === null && status(D, G).buyers === null);
  check('ответ не содержит почты и телефона', !/@|phone|email|\+7/.test(JSON.stringify(seller) + JSON.stringify(status(B, G))));
}

console.log('4. п. 472: «Написать всем» — каждому в личный чат');
{
  const tell = (uid, g, body, key) => { calm(); return run(uid, `select public.gimmi_crowd_tell_buyers(p_campaign_id => ${q(g)}::uuid, p_body => ${q(body)}${key ? `, p_client_key => ${q(key)}::uuid` : ''})`); };
  const msgs = () => admin(`select count(*) from public.hochu_direct_messages_v237 where sender_id = ${q(S)}`);
  const stranger = tell(B, G, 'Всем привет, пишу не продавец');
  check('отказ: не продавец — «Написать всем может продавец состоявшейся покупки»', refused(stranger, 'Написать всем может продавец состоявшейся покупки') && msgs() === '0', stranger);
  const empty = tell(S, G, '   ');
  check('отказ: пустое сообщение — «Длина сообщения: от 1 до 2000 символов»', refused(empty, 'Длина сообщения: от 1 до 2000 символов') && msgs() === '0', empty);
  const ok = tell(S, G, 'Здравствуйте! Товар готов, напишите удобное время получения.');
  check('продавец написал всем: два личных чата, по сообщению в каждом', ok.ok && JSON.parse(ok.out).sent === 2 && msgs() === '2'
    && admin(`select count(distinct m.chat_id) from public.hochu_direct_messages_v237 m join public.hochu_direct_chats_v237 c on c.id = m.chat_id where m.sender_id = ${q(S)} and (c.user_low in (${q(B)}, ${q(C)}) or c.user_high in (${q(B)}, ${q(C)}))`) === '2', [ok, msgs()]);
  check('участник может открыть личный чат с продавцом', run(B, `select public.hochu_direct_chat_open_v237(${q(S)}::uuid)`).ok);
  // п. 719: номер отправки. Повтор после потерянного ответа отдаёт прежний итог и никому не пишет; остальное — по-прежнему.
  {
    const key = '71900000-0000-4000-8000-000000000001', casts = () => admin(`select count(*) from gimmi_crowd.broadcasts`), text = 'Самовывоз со склада с 10 до 20';
    const first = tell(S, G, text, key), after = [msgs(), casts()], repeat = tell(S, G, text, key);
    check('повтор с тем же номером: тот же итог, новых сообщений и рассылок нет', first.ok && after[0] === '4' && repeat.ok && repeat.out === first.out && msgs() === '4' && casts() === after[1], [first, repeat, msgs(), casts()]);
    const alien = tell(B, G, text, key);
    check('отказ: чужой человек с тем же номером чужого итога не получает', refused(alien, 'Написать всем может продавец состоявшейся покупки') && msgs() === '4', alien);
    admin(`delete from public.hochu_direct_messages_v237 where sender_id = ${q(S)} and body = ${q(text)}; delete from gimmi_crowd.broadcasts where id = (select max(id) from gimmi_crowd.broadcasts)`);
  }
  // чёрный список: покупатель заблокировал продавца
  admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(C)}, ${q(S)})`);
  const again = tell(S, G, 'Напоминаю про получение');
  check('чёрный список учтён: заблокировавшему не пишем, в списке имён его нет, продавца он не видит', again.ok && JSON.parse(again.out).sent === 1 && JSON.stringify(status(S, G).buyers.map(x => x.name)) === '["Марина К."]' && status(C, G).seller === null, [again, status(S, G).buyers]);
  const third = tell(S, G, 'Третье сообщение за сутки');
  const fourth = tell(S, G, 'Четвёртое сообщение за сутки');
  check('отказ: четвёртая рассылка за сутки — «Написать всем можно три раза в сутки. Дальше — каждому в его чате»', third.ok && refused(fourth, 'Написать всем можно три раза в сутки. Дальше — каждому в его чате') && msgs() === '4', [third, fourth, msgs()]);
  admin(`update gimmi_crowd.broadcasts set created_at = created_at - interval '25 hours'`);
  const next = tell(S, G, 'На следующий день');
  check('через сутки то же действие проходит', next.ok && msgs() === '5', next);
  const no = tell(S, group(A, 'Группа без покупки'), 'Привет');
  check('отказ: покупка не состоялась — писать всем нельзя', refused(no, 'Написать всем может продавец состоявшейся покупки'), no);
}

console.log('5. п. 471: итог «не состоялась» — «Не хватило 1 человека»; автозапуск и организатор');
{
  const G2 = group(A, 'Увлажнители воздуха');
  [A, B, C, D].forEach(u => join(u, G2));
  const b = bid(S, G2, 2, 1800);
  drain();
  const en = run(S, `select public.hochu_crowd_set_auto_open_v212(${q(b.out)}::uuid, true)`);
  const d = one(`select id from public.hochu_crowd_deals_v210 where campaign_id = ${q(G2)}`);
  drain();
  check('автозапуск: участникам — «Подтверди…», продавцу — «Открыто подтверждение совместной покупки: …» с товаром и суммой', en.ok && stages(B, G2) === 'opened'
    && /^opened_seller=Открыто подтверждение совместной покупки: Увлажнители воздуха \| По твоей цене 1 800 ₽ за штуку в группе «Увлажнители воздуха», в составе 4 покупателя\. Ответы принимаются до .+ \(МСК\)\.$/.test(notes(S, G2)[0]), [stages(B, G2), notes(S, G2)]);
  answer(B, d, true);
  expire(d);
  check('участникам: «Совместная покупка не состоялась: …» — «Не хватило 1 человека»', notes(B, G2).at(-1) === 'done=Совместная покупка не состоялась: Увлажнители воздуха | Не хватило 1 человека: подтвердили 1 из 2 нужных по цене 1 800 ₽ за штуку. Группа набирает дальше.', notes(B, G2).at(-1));
  check('продавцу — тот же итог и подсказка', notes(S, G2).at(-1) === 'done=Совместная покупка не состоялась: Увлажнители воздуха | Не хватило 1 человека: подтвердили 1 из 2 нужных по цене 1 800 ₽ за штуку. Группа набирает дальше — можно предложить другую цену.', notes(S, G2).at(-1));
  check('напоминание после итога не уходит', (remind(d), stages(A, G2)) === 'opened,done', stages(A, G2));

  // организатор закрыл предложение во время подтверждения
  const G3 = group(A, 'Вентиляторы напольные', null);
  [A, B, C].forEach(u => join(u, G3));
  const jb = bid(S, G3, 2, 1), jo = open(S, jb.out);
  drain();
  const c = run(A, `select public.gimmi_crowd_close_bid(${q(jb.out)}::uuid, 'Цена не настоящая')`);
  drain();
  check('закрытие предложения организатором: участникам — понятный итог, продавцу — своё уведомление о закрытии', jo.ok && c.ok
    && notes(B, G3).at(-1) === 'done=Совместная покупка не состоялась: Вентиляторы напольные | Организатор закрыл предложение продавца (1 ₽ за штуку), подтверждение отменено. Группа набирает дальше.'
    && stages(S, G3) === 'closed' && notes(S, G3)[0].startsWith('closed=Организатор закрыл твоё предложение: Вентиляторы напольные | ')
    && run(S, `select public.gimmi_crowd_notice_target((select n.id from public.notifications n where n.recipient_id = ${q(S)} order by created_at desc limit 1))`).out === G3, [notes(B, G3), notes(S, G3)]);
}

console.log('6. п. 471: «Новая доступная цена» помнит группу; «Вместе дешевле» не затронуто; права');
{
  const G4 = group(A, 'Термосы стальные');
  [A, B].forEach(u => join(u, G4));
  const b = bid(S, G4, 2, 2000);
  check('у «Новой доступной цены» есть своя группа', b.ok && notes(B, G4, true).length === 1 && notes(B, G4, true)[0].startsWith('price=👥 ТОЛПОЙ · Новая доступная цена'), notes(B, G4, true));
  const anon = run(null, `select public.gimmi_crowd_notice_target(gen_random_uuid())`);
  const anon2 = run(null, `select public.gimmi_crowd_tell_buyers(gen_random_uuid(), 'привет')`);
  check('гостю новые функции недоступны', !anon.ok && !anon2.ok && /permission denied/.test(anon.err + anon2.err), [anon, anon2]);
  const direct = run(B, 'select count(*) from gimmi_crowd.notice_links');
  check('таблицы схемы gimmi_crowd напрямую не читаются', !direct.ok && /permission denied/.test(direct.err), direct);
  check('пробелов удаления данных нет', admin('select count(*) from gimmi_core.deletion_gaps()') === '0');
  check('в очереди нет заданий с ошибкой', admin(`select count(*) from gimmi_ops_v151.jobs where kind = 'outbox:crowd' and status in ('failed', 'dead')`) === '0');
}

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
if (failed) { console.log('Не пройдено: ' + fails.join('; ')); process.exit(1); }
