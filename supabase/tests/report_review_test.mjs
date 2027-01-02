// Новый аудит, п. 419: разбор жалоб по одной. Сервер отдаёт одну жалобу целиком (gimmi_report_review): материал сейчас
// и таким, каким он был в момент жалобы, автора и его прошлые меры. Решения принимают прежние функции (п. 486).
// На новый отказ — запрещённое действие, точный текст, сверка, что ничего не изменилось, и то же действие без нарушения.
//   STAND_DB=<стенд> node supabase/tests/report_review_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
const id = r => r.out?.split('\n')[0];
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
const json = r => { try { return JSON.parse(r.out); } catch { return null; } };

const A = mkUser('author'), B = mkUser('seller'), C = mkUser('reporter'), D = mkUser('reporter2'), M = mkUser('moderator'), L = mkUser('limited-moderator');
admin(`insert into public.hochu_admins (user_id) values (${q(M)}), (${q(L)})`);
admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(L)}, 'Проверка: ограниченный модератор')`);
const wish = (owner, title, text) => { calm(); return id(run(owner, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(owner)},${q(title)},${q(text)},'Диваны и кресла','Екатеринбург',60000) returning id`)); };
const report = (who, type, target, reason, details = '') => { calm(); return run(who, `insert into public.hochu_reports (reporter_id,target_type,target_id,reason,details) values (${q(who)},${q(type)},${q(target)},${q(reason)},${q(details)}) returning id`); };
const old = (rep, hours) => force(`update public.hochu_reports set created_at = now() - interval '${hours} hours' where id = ${q(rep)}`);
const review = (uid, rep = null, skip = []) => run(uid, `select public.gimmi_report_review(${rep ? q(rep) : 'null'}, ${q('{' + skip.join(',') + '}')}::uuid[])`);
const state = () => admin(`select (select count(*) from public.hochu_reports where status = 'new') || '/' || (select count(*) from public.requests where is_hidden) || '/' || (select count(*) from public.notifications where title ~ 'модератор')`);

const W1 = wish(A, 'Продам запрещённое', 'Привезу что угодно, пиши в личку'), W2 = wish(A, 'Ищу кресло для чтения', 'Мягкое, с подлокотниками');
const R1 = id(report(C, 'request', W1, 'prohibited', 'Это запрещённый товар')), R1b = id(report(D, 'request', W1, 'spam'));
const R2 = id(report(C, 'request', W2, 'other', 'Странное желание'));
old(R1, 30); old(R1b, 20); old(R2, 10);

console.log('1. Кто видит разбор (gimmi_report_review)');
{
  const before = state();
  const stranger = review(C), limited = review(L), guest = run(null, 'select public.gimmi_report_review()');
  check('отказ: обычный человек — «Доступ запрещён», ничего не изменилось', refused(stranger, /^Доступ запрещён$/) && state() === before, stranger);
  check('отказ: ограниченный модератор — «Доступ запрещён» (п. 580)', refused(limited, /^Доступ запрещён$/) && state() === before, limited);
  check('отказ: гость функцию не вызывает', !guest.ok && /permission denied/.test(guest.err || ''), guest);
  const ok = json(review(M));
  check('модератор получает самую старую открытую жалобу', ok?.report?.id === R1 && ok.open === 3 && state() === before, ok?.report);
  const ghost = review(M, '00000000-0000-4000-8000-000000000419');
  check('отказ: жалобы с таким номером нет — «Жалоба не найдена»', refused(ghost, /^Жалоба не найдена$/), ghost);
  check('к снимкам материалов у сайта доступа нет', admin(`select has_table_privilege('authenticated', 'gimmi_moderation.report_material', 'select') or has_table_privilege('anon', 'gimmi_moderation.report_material', 'select')`) === 'f');
}

console.log('2. Что видно в одной жалобе');
{
  const d = json(review(M));
  check('причина, слова жалобщика и число других жалоб на то же', d?.report?.reason === 'prohibited' && d.report.details === 'Это запрещённый товар' && d.report.same === 1, d?.report);
  check('сам материал: название и текст желания, автор по имени', d?.card?.title === 'Продам запрещённое' && /Привезу что угодно/.test(d.card.text) && d.author?.name === 'Тест author' && d.author.id === A, [d?.card, d?.author]);
  check('материал не менялся — «как было» не показывается', d?.was === null, d?.was);
  check('у автора пока нет мер и подтверждённых жалоб', d?.author?.measures?.length === 0 && d.author.confirmed === 0 && d.author.limited === false, d?.author);
  check('в ответе нет жалобщика: ни номера, ни имени', !JSON.stringify(d).includes(C) && !/Тест reporter/.test(JSON.stringify(d)), d?.report);
  // Автор исправил желание после жалобы.
  force(`update public.requests set title = 'Продам диван', description = 'Обычный диван' where id = ${q(W1)}`);
  const e = json(review(M));
  check('автор исправил текст после жалобы: модератор видит и новое, и то, на что жаловались',
    e?.card?.title === 'Продам диван' && e.was?.title === 'Продам запрещённое' && /Привезу что угодно/.test(e.was?.text || ''), [e?.card?.title, e?.was]);
  const skip = json(review(M, null, [R1]));
  check('пропуск: следующая по времени жалоба, счёт открытых прежний', skip?.report?.id === R1b && skip.open === 3, skip?.report);
  const end = json(review(M, null, [R1, R1b, R2]));
  check('жалобы кончились — пустой ответ без ошибки', end?.report === null && end.open === 3, end);
}

console.log('3. Решения — прежними функциями, очередь двигается');
{
  const none = run(M, `select public.hochu_admin_action_v10('dismiss_report', ${q(R2)}, '')`);
  check('«Нарушения нет»: жалоба отклонена, желание на месте, автору ничего не ушло',
    none.ok && admin(`select status from public.hochu_reports where id = ${q(R2)}`) === 'dismissed' && admin(`select is_hidden from public.requests where id = ${q(W2)}`) === 'f'
      && admin(`select count(*) from public.notifications where recipient_id = ${q(A)} and request_id = ${q(W2)}`) === '0', none);
  const hide = run(M, `select public.gimmi_moderate('request', ${q(W1)}, true, 'forbidden', 'Запрещённый товар по правилам', null, ${q(R1)})`);
  check('«Скрыть желание»: желание скрыто, обе жалобы на него закрыты, автор уведомлён',
    hide.ok && admin(`select is_hidden from public.requests where id = ${q(W1)}`) === 't' && admin(`select count(*) from public.hochu_reports where target_id = ${q(W1)} and status = 'resolved'`) === '2'
      && admin(`select count(*) from public.notifications where recipient_id = ${q(A)} and title = 'Желание скрыто модератором'`) === '1', hide);
  const empty = json(review(M));
  check('после решений открытых жалоб нет', empty?.report === null && empty.open === 0, empty);
  // Новая жалоба на того же автора: прошлые меры видны.
  const W3 = wish(A, 'Ищу торшер', 'Напольный'), R3 = id(report(C, 'request', W3, 'spam'));
  const d = json(review(M));
  check('у автора видна прошлая мера с пунктом правил и подтверждённые жалобы', d?.report?.id === R3 && d.author?.measures?.length === 1 && d.author.measures[0].action === 'hide_request'
    && /раздел 2/.test(d.author.measures[0].rule || '') && d.author.measures[0].reason === 'Запрещённый товар по правилам' && d.author.confirmed === 2, d?.author);
  const decided = json(review(M, R1));
  check('решённую жалобу можно открыть по номеру: видно, что она уже принята', decided?.report?.status === 'resolved' && decided.card?.hidden === true, decided?.report);
}

console.log('4. Жалоба из переписки и удаление');
{
  const W = wish(A, 'Ищу письменный стол', 'Белый');
  calm();
  const O = id(run(B, `insert into public.offers (request_id,seller_id,price,description) values (${q(W)},${q(B)},15000,'Есть в наличии, привезу') returning id`));
  force(`insert into public.messages (offer_id, sender_id, body) values (${q(O)}, ${q(A)}, 'Переведи предоплату на карту')`);
  const onBuyer = id(report(B, 'offer', O, 'prepay', 'Просит деньги вперёд'));
  const d = json(review(M, onBuyer));
  check('жалоба продавца на покупателя: автор — покупатель, чужое предложение материалом не считается, текст переписки снят',
    d?.author?.id === A && d.card === null && /предоплату на карту/.test(d.report?.evidence || ''), [d?.author?.id, d?.card, d?.report?.evidence]);
  check('снимок предложения в такой жалобе не делается', admin(`select count(*) from gimmi_moderation.report_material where report_id = ${q(onBuyer)}`) === '0');
  force(`insert into public.messages (offer_id, sender_id, body) values (${q(O)}, ${q(B)}, 'Оплата только вперёд')`);
  const onSeller = id(report(A, 'offer', O, 'prepay'));
  const e = json(review(M, onSeller));
  check('жалоба покупателя на продавца: материал — предложение, автор — продавец', e?.author?.id === B && e.card?.kind === 'offer' && /Есть в наличии/.test(e.card.text || ''), [e?.author?.id, e?.card?.kind]);
  check('снимок сделан и привязан к автору', admin(`select author_id || ' ' || (material ->> 'text') from gimmi_moderation.report_material where report_id = ${q(onSeller)}`) === `${B} Есть в наличии, привезу`);
  admin(`delete from public.hochu_reports where id = ${q(onSeller)}`);
  check('жалобу удалили — снимок удалён вместе с ней', admin(`select count(*) from gimmi_moderation.report_material where report_id = ${q(onSeller)}`) === '0');
  check('автор удалил аккаунт — снимок остаётся без связи с ним (LAW-006, report_leave_test.sql)', admin(`select confdeltype from pg_constraint where conrelid = 'gimmi_moderation.report_material'::regclass and confrelid = 'auth.users'::regclass`) === 'n'
    && admin('select count(*) from gimmi_core.deletion_gaps()') === '0');
  // Удаление аккаунта до конца своей транзакции проверяет все ссылки сразу; жалоба в такой транзакции должна приниматься.
  const W9 = wish(A, 'Ищу полку', 'Навесную');
  calm();
  const strict = run(D, `set constraints all immediate; insert into public.hochu_reports (reporter_id,target_type,target_id,reason) values (${q(D)},'request',${q(W9)},'spam') returning id`);
  check('жалоба принимается и там, где ссылки проверяются сразу; снимок сделан', strict.ok && admin(`select count(*) from gimmi_moderation.report_material where report_id = ${q(id(strict))}`) === '1', strict);
  const self = report(A, 'request', W, 'spam');
  check('прежний отказ на месте: на себя пожаловаться нельзя, снимка нет', refused(self, /^Нельзя жаловаться на себя$/) && admin(`select count(*) from gimmi_moderation.report_material m join public.hochu_reports h on h.id = m.report_id where h.reporter_id = ${q(A)} and h.target_id = ${q(W)}`) === '0', self);
}

console.log('Аудит 116, п. 706. О новом случае можно пожаловаться снова; открытую жалобу — дополнить');
{
  const more = (who, rep, text, reason = null) => { calm(); return run(who, `select public.gimmi_report_more(${q(rep)}, ${q(text)}, ${reason ? q(reason) : 'null'})`); };
  const act = (action, rep, reason = '') => run(M, `select public.hochu_admin_action_v10(${q(action)}, ${q(rep)}, ${q(reason)})`);
  const all = () => admin(`select coalesce(string_agg(id || status || reason || details || coalesce(evidence, ''), ',' order by id), '') from public.hochu_reports`);
  const first = id(report(C, 'seller', B, 'spam', 'Долго отвечает'));
  const snap = all();
  const twice = report(C, 'seller', B, 'prepay', 'Просит предоплату');
  check('отказ: вторая жалоба при открытой первой не создаётся (23505), ничего не изменилось', !twice.ok && /hochu_reports_one_open/.test(twice.err || '') && all() === snap, twice);
  const foreign = more(D, first, 'Я тоже'), short = more(C, first, ' а '), long = more(C, first, 'я'.repeat(1001)), odd = more(C, first, 'Ещё случай', 'nope');
  check('отказ: дополнить чужую — «Жалоба не найдена»', refused(foreign, /^Жалоба не найдена$/), foreign);
  check('отказ: слишком коротко и слишком длинно — «Напиши, что случилось: от 3 до 1000 знаков»', refused(short, /^Напиши, что случилось: от 3 до 1000 знаков$/) && refused(long, /^Напиши, что случилось: от 3 до 1000 знаков$/), [short, long]);
  check('отказ: неизвестная причина', refused(odd, /^Неизвестная причина$/) && all() === snap, odd);
  const guest = run(null, `select public.gimmi_report_more(${q(first)}, 'Ещё случай')`);
  check('отказ: гость функцию не вызывает', !guest.ok && /permission denied/.test(guest.err || ''), guest);
  const added = more(C, first, 'Сегодня просил предоплату на карту', 'prepay'), again = more(C, first, 'Сегодня просил предоплату на карту', 'prepay');
  const text = admin(`select reason || '|' || details from public.hochu_reports where id = ${q(first)}`);
  check('жалоба дополнена: прежние слова на месте, причина новая, прежняя названа; повтор после обрыва текст не удваивает',
    added.ok && again.ok && /^prepay\|Долго отвечает\n\nДополнение \d\d\.\d\d, \d\d:\d\d по Москве \(причина была: Спам\):\nСегодня просил предоплату на карту$/.test(text), [added, again, text]);
  const tooLong = report(C, 'seller', A, 'other', 'я'.repeat(1001));
  check('отказ: первая жалоба длиннее 1000 знаков', refused(tooLong, /^Описание жалобы — до 1000 знаков$/) && admin(`select count(*) from public.hochu_reports where reporter_id = ${q(C)} and target_id = ${q(A)}`) === '0', tooLong);
  for (const l of 'абв') more(C, first, l.repeat(990));
  const full = all(), over = more(C, first, 'г'.repeat(990));
  check('отказ: жалоба уже длинная', refused(over, /^Больше дополнить нельзя: жалоба уже длинная\. Модератор её увидит$/) && all() === full, over);
  // Модератор закрыл жалобу — новая принимается, прежняя видна рядом.
  act('dismiss_report', first);
  const closed = all(), late = more(C, first, 'Опять просит деньги');
  check('отказ: рассмотренную не дополнить — «Эту жалобу уже рассмотрели. Отправь новую»', refused(late, /^Эту жалобу уже рассмотрели\. Отправь новую$/) && all() === closed, late);
  const second = report(C, 'seller', B, 'prepay', 'Сегодня просил предоплату на карту');
  check('после решения новая жалоба на того же человека принимается', second.ok && admin(`select count(*) from public.hochu_reports where reporter_id = ${q(C)} and target_id = ${q(B)}`) === '2', second);
  const d = json(review(M, id(second)));
  check('модератору рядом — прежняя жалоба и решение; кто жаловался, не раскрыто', d?.report?.prev?.length === 1 && d.report.prev[0].status === 'dismissed' && /^Долго отвечает/.test(d.report.prev[0].details) && d.report.prev[0].reviewed_at && !JSON.stringify(d).includes(C), d?.report?.prev);
  const both = all(), back = act('reopen_report', first, 'Пересматриваю решение по новым данным');
  check('отказ: вернуть прежнюю при открытой новой нельзя', refused(back, /^Этот человек уже подал новую жалобу на то же самое\. Рассмотри её: прежняя показана рядом$/) && all() === both, back);
  act('dismiss_report', id(second));
  check('новая закрыта — прежнюю вернуть можно', act('reopen_report', first, 'Пересматриваю решение по новым данным').ok && admin(`select status from public.hochu_reports where id = ${q(first)}`) === 'new');
  // Жалоба на переписку: к дополнению сервер берёт свежие слова собеседника.
  const W = wish(A, 'Ищу торшер', 'Высокий'); calm();
  const O = id(run(B, `insert into public.offers (request_id,seller_id,price,description) values (${q(W)},${q(B)},5000,'Есть в наличии') returning id`));
  force(`insert into public.messages (offer_id, sender_id, body, created_at) values (${q(O)}, ${q(B)}, 'Старые слова', now() - interval '1 hour')`);
  const chat = id(report(A, 'offer', O, 'abuse'));
  force(`insert into public.messages (offer_id, sender_id, body) values (${q(O)}, ${q(B)}, 'Переведи на карту 4276')`);
  more(A, chat, 'Теперь просит перевести');
  check('жалоба на переписку: после дополнения в тексте для модератора и новые слова, и прежние', /^Старые слова\n— Переведи на карту 4276\n\nРаньше:\nСтарые слова$/.test(admin(`select evidence from public.hochu_reports where id = ${q(chat)}`)), admin(`select evidence from public.hochu_reports where id = ${q(chat)}`));
  calm(); run(A, 'select 1');
  let ok = 0, last; for (let i = 0; i < 11; i++) { last = run(A, `select public.gimmi_report_more(${q(chat)}, 'Случай ${i}')`); if (last.ok) ok++; }
  check('отказ: одиннадцатое дополнение за час', ok === 10 && refused(last, /^Слишком часто дополняешь жалобы\. Повтори /), [ok, last]);
}

console.log('Аудит 118, п. 804. Заявитель узнаёт итог, каким бы путём жалобу ни закрыли');
{
  const E = mkUser('author804'), F = mkUser('reporter804'), G = mkUser('reporter804b');
  const inbox = who => { admin('select gimmi_outbox.drain()'); return admin(`select coalesce(string_agg(ref || '|' || body, E'\\n' order by created_at, body), '') from public.notifications where recipient_id = ${q(who)} and title = 'Мы проверили твою жалобу'`).split('\n').filter(Boolean); };
  const status = rep => admin(`select status from public.hochu_reports where id = ${q(rep)}`);
  const measure = (kind, target, hide, rep) => run(M, `select public.gimmi_moderate(${q(kind)}, ${q(target)}, ${hide}, ${hide ? `'forbidden'` : 'null'}, 'Нарушает правила площадки', null, ${q(rep)})`);
  const W = wish(E, 'Ищу редкость 804', 'Любую'), r1 = id(report(F, 'request', W, 'prohibited')), r2 = id(report(G, 'request', W, 'spam'));
  const hide = measure('request', W, true, r1), f1 = inbox(F), g1 = inbox(G);
  check('желание скрыто мерой: обе жалобы приняты, у каждого заявителя ровно одно сообщение «приняты меры»',
    hide.ok && status(r1) === 'resolved' && status(r2) === 'resolved' && f1.length === 1 && g1.length === 1 && f1[0].startsWith(r1 + '|Жалоба на желание от ') && /: приняты меры\. Спасибо/.test(f1[0]) && g1[0].startsWith(r2), [hide, f1, g1]);
  check('автору о жалобах и заявителях не говорится', !/жалоб|reporter804/i.test(admin(`select coalesce(string_agg(title || body, ' '), '') from public.notifications where recipient_id = ${q(E)}`)));
  measure('user', E, true, r1);
  check('вторая мера по своей же решённой жалобе: второго сообщения нет', inbox(F).length === 1 && inbox(G).length === 1);
  // Автор уже ограничен: вторая жалоба на него закрывается как верная.
  const r3 = id(report(F, 'seller', E, 'fraud', 'Опять обманывает'));
  check('автор уже ограничен — разбор это видит', json(review(M, r3))?.author?.limited === true);
  const close = run(M, `select public.hochu_admin_action_v10('resolve_report', ${q(r3)}, '')`), f3 = inbox(F);
  check('жалоба на ограниченного закрыта как верная, сообщение «приняты меры»', close.ok && status(r3) === 'resolved' && f3.length === 2 && f3.some(x => x.startsWith(r3) && /на продавца .*приняты меры/.test(x)), [close, f3]);
  // Ограничение автора из жалобы на встречу.
  const H = mkUser('host804'), meet = force(`insert into gimi_meet_private.meets (author_id, title, format, city, needed, description) values (${q(H)}, 'Встреча 804', 'other', 'Екатеринбург', 5, 'Приходите') returning id`).split('\n')[0];
  const r4 = id(report(F, 'meet', meet, 'spam')), stop = measure('user', H, true, r4), f4 = inbox(F);
  check('«Ограничить автора» из жалобы на встречу: заявителю пришло сообщение', stop.ok && status(r4) === 'resolved' && f4.length === 3 && f4.some(x => x.startsWith(r4) && /на встречу .*приняты меры/.test(x)), [stop, f4]);
  // Публикацию вернули из жалобы.
  run(M, `select public.hochu_admin_action_v10('unsuspend_user', ${q(E)}, '')`);
  const r5 = id(report(F, 'request', W, 'other')), back = measure('request', W, false, r5), f5 = inbox(F);
  check('«Вернуть» из жалобы: жалоба отклонена, сообщение «нарушений не нашли»', back.ok && status(r5) === 'dismissed' && f5.length === 4 && f5.some(x => x.startsWith(r5) && /: нарушений не нашли\./.test(x)), [back, f5]);
  // Пересмотр: то же решение второй раз не сообщается, другое — сообщается.
  const act = (action, rep, reason = '') => run(M, `select public.hochu_admin_action_v10(${q(action)}, ${q(rep)}, ${q(reason)})`);
  act('reopen_report', r5, 'Пересматриваю решение'); act('dismiss_report', r5);
  check('пересмотрели и решили так же — второго сообщения нет', status(r5) === 'dismissed' && inbox(F).length === 4);
  act('reopen_report', r5, 'Пересматриваю решение'); act('resolve_report', r5);
  check('пересмотрели и решили иначе — заявитель узнаёт новое решение', status(r5) === 'resolved' && inbox(F).length === 5);
}

console.log('Аудит 118, п. 844. Жалобу на модератора и его собственную решает другой');
{
  const OWN = /^Эту жалобу решает другой модератор или владелец$/;
  const N = mkUser('moderator2'), O = mkUser('owner844'), X = mkUser('reporter844'), Y = mkUser('author844');
  admin(`insert into public.hochu_admins (user_id) values (${q(N)})`);
  const act = (who, action, rep, reason = '') => run(who, `select public.hochu_admin_action_v10(${q(action)}, ${q(rep)}, ${q(reason)})`);
  const measure = (who, kind, target, hide, rep = null) => run(who, `select public.gimmi_moderate(${q(kind)}, ${q(target)}, ${hide}, ${hide ? `'forbidden'` : 'null'}, 'Нарушает правила площадки', null, ${rep ? q(rep) : 'null'})`);
  // «Скрыть и закрыть» сайт больше не вызывает (права сняты) — проверяем саму функцию под именем модератора.
  const hideClose = (who, rep) => { try { admin(`select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: who, role: 'authenticated' }))}, false); select public.gimmi_report_hide_close_v158(${q(rep)}, 'Нарушает правила площадки')`); return { ok: true }; } catch (e) { return { ok: false, err: String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] }; } };
  const snap = () => admin(`select (select string_agg(id || status || coalesce(reviewed_at::text, ''), ',' order by id) from public.hochu_reports) || (select string_agg(id || is_hidden::text, ',' order by id) from public.requests) || (select count(*) from public.hochu_admin_audit_v16) || '/' || (select count(*) from public.notifications) || '/' || (select count(*) from gimmi_ops_v151.jobs)
      || coalesce((select string_agg(id || status || coalesce(decided_by::text, ''), ',' order by id) from gimmi_v151_safety.queue), '') || coalesce((select string_agg(id || status, ',' order by id) from gimmi_v151_safety.chat_events), '')`);
  const status = rep => admin(`select status from public.hochu_reports where id = ${q(rep)}`);
  const note = (who, rep) => json(review(who, rep))?.report?.own;

  // 1. Жалоба на желание модератора.
  const Wm = wish(M, 'Ищу кресло 844', 'Мягкое'), r1 = id(report(X, 'request', Wm, 'spam', 'Реклама')); let was = snap();
  const no = [act(M, 'dismiss_report', r1), act(M, 'resolve_report', r1), measure(M, 'request', Wm, true, r1), hideClose(M, r1)];
  check('отказ: жалоба на самого модератора — отклонить, принять, скрыть, «скрыть и закрыть»; ничего не изменилось', no.every(r => refused(r, OWN)) && snap() === was, no);
  check('CONTROL видит причину: «Это жалоба на тебя», кто может решить', note(M, r1) === 'Это жалоба на тебя. Решит другой модератор или владелец. Кроме тебя могут решить: 1.' && note(N, r1) === null, [note(M, r1), note(N, r1)]);
  const list = who => run(who, `select public.gimmi_report_own(array[${q(r1)}]::uuid[])`);
  check('списку жалоб — та же причина; другому модератору пусто; постороннему — «Доступ запрещён»', json(list(M))?.[r1]?.startsWith('Это жалоба на тебя.') && list(N).out === '{}' && refused(list(X), /^Доступ запрещён$/), [list(M), list(N), list(X)]);
  check('то же решение другого модератора проходит', act(N, 'dismiss_report', r1).ok && status(r1) === 'dismissed');
  was = snap(); const again = act(M, 'reopen_report', r1, 'Хочу пересмотреть сам');
  check('отказ: пересмотреть решение по жалобе на себя', refused(again, OWN) && snap() === was, again);
  check('пересмотреть другому модератору можно', act(N, 'reopen_report', r1, 'Появились новые данные').ok && status(r1) === 'new');

  // 2. Модератор пожаловался сам.
  const Wy = wish(Y, 'Ищу стол 844', 'Большой'), r2 = id(report(M, 'request', Wy, 'spam')); was = snap();
  const mine = [act(M, 'resolve_report', r2), measure(M, 'request', Wy, true, r2), hideClose(M, r2)];
  check('отказ: своя жалоба на чужое желание — ни принять, ни скрыть', mine.every(r => refused(r, OWN)) && snap() === was && note(M, r2)?.startsWith('Это твоя жалоба.'), [mine, note(M, r2)]);
  const r3 = id(report(X, 'request', Wy, 'other')); was = snap();
  const side = measure(M, 'request', Wy, true, r3);
  check('отказ: чужая жалоба на то же самое, пока открыта и своя', refused(side, OWN) && snap() === was && note(M, r3)?.startsWith('На это есть и твоя жалоба.'), [side, note(M, r3)]);
  check('другой модератор скрывает желание — обе жалобы приняты', measure(N, 'request', Wy, true, r2).ok && status(r2) === 'resolved' && status(r3) === 'resolved');

  // 3. Очередь проверки: своё желание, предложение и сообщение.
  const safety = (who, action, data) => run(who, `select public.gimmi_safety_admin_v151(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`);
  const hold = (kind, col, target, user) => admin(`insert into gimmi_v151_safety.queue (kind, ${col}, user_id, status, rules, reason) values (${q(kind)}, ${q(target)}, ${q(user)}, 'pending', '{}', null) returning id`).split('\n')[0];
  force(`update public.requests set is_hidden = true where id = ${q(Wm)}`);
  const h1 = hold('request', 'request_id', Wm, M); was = snap();
  const self = [safety(M, 'decide', { id: h1, decision: 'approve' }), safety(M, 'decide', { id: h1, decision: 'reject', reason: 'Проверка отказа' })];
  check('отказ: своё задержанное желание — «Свою публикацию проверяет другой модератор или владелец»', self.every(r => refused(r, /^Свою публикацию проверяет другой модератор или владелец$/)) && snap() === was, self);
  const seen = json(safety(M, 'queue', { filter: 'listings' }))?.find(x => String(x.id) === h1), seenN = json(safety(N, 'queue', { filter: 'listings' }))?.find(x => String(x.id) === h1);
  check('в очереди у своего — причина, у другого модератора её нет', seen?.own?.startsWith('Это твоя публикация.') && seenN && seenN.own === null, [seen?.own, seenN?.own]);
  const back = measure(M, 'request', Wm, false);
  check('отказ: вернуть своё скрытое желание мерой — «Свою публикацию возвращает другой модератор или владелец»', refused(back, /^Свою публикацию возвращает другой модератор или владелец$/) && snap() === was, back);
  check('другой модератор одобряет — желание снова видно', safety(N, 'decide', { id: h1, decision: 'approve' }).ok && admin(`select is_hidden from public.requests where id = ${q(Wm)}`) === 'f');
  const Wo = wish(X, 'Ищу лампу 844', 'Настольную'); calm();
  const off = id(run(M, `insert into public.offers (request_id,seller_id,price,description) values (${q(Wo)},${q(M)},900,'Есть в наличии') returning id`));
  const h2 = hold('offer', 'offer_id', off, M); was = snap();
  const offer = safety(M, 'decide', { id: h2, decision: 'approve' });
  check('отказ: своё предложение; другому модератору — можно', refused(offer, /^Свою публикацию проверяет другой модератор или владелец$/) && snap() === was && safety(N, 'decide', { id: h2, decision: 'approve' }).ok, offer);
  const rule = admin(`select code from gimmi_v151_safety.rules where scope = 'chat' order by code limit 1`);
  const ev = admin(`insert into gimmi_v151_safety.chat_events (source, message_id, sender_id, rule_code, level, fragment) values ('offer', gen_random_uuid(), ${q(M)}, ${q(rule)}, 'high', 'карта') returning id`).split('\n')[0]; was = snap();
  const event = safety(M, 'event', { id: ev, decision: 'false_positive' });
  check('отказ: своё помеченное сообщение; другому модератору — можно', refused(event, /^Своё сообщение проверяет другой модератор или владелец$/) && snap() === was && safety(N, 'event', { id: ev, decision: 'false_positive' }).ok, event);

  // 4. Модератор остался один: владельца нет — причина названа; владелец решает сам, только если больше некому.
  admin(`delete from public.hochu_admins where user_id = ${q(N)}; delete from public.hochu_owners`);
  was = snap(); const alone = act(M, 'dismiss_report', r1);
  check('модератор один: отказ и причина — решить некому, что сделать', refused(alone, OWN) && snap() === was && /^Это жалоба на тебя\. Сейчас решить некому: других модераторов нет\. Попроси владельца назначить второго/.test(note(M, r1)), [alone, note(M, r1)]);
  admin(`insert into public.hochu_owners (user_id) values (${q(O)}); insert into public.hochu_admins (user_id) values (${q(O)})`);
  const Wb = wish(O, 'Ищу полку 844', 'Навесную'), r4 = id(report(X, 'request', Wb, 'spam')), r5 = id(report(M, 'request', Wb, 'spam'));
  const Wc = wish(O, 'Ищу ковёр 844', 'Круглый'), r6 = id(report(X, 'request', Wc, 'spam')); was = snap();
  const boss = act(O, 'dismiss_report', r6);
  check('отказ и владельцу, пока есть незаинтересованный модератор', refused(boss, OWN) && snap() === was && /Кроме тебя могут решить: 1\.$/.test(note(O, r6)), [boss, note(O, r6)]);
  check('второй модератор сам пожаловался на то же — решать больше некому, владелец решает сам', note(O, r4) === null && act(O, 'dismiss_report', r4).ok && status(r4) === 'dismissed' && refused(act(M, 'dismiss_report', r5), OWN) && status(r5) === 'new');
  admin(`delete from public.hochu_admins where user_id = ${q(M)}`);
  check('владелец остался один — решает жалобу на себя сам', act(O, 'dismiss_report', r6).ok && status(r6) === 'dismissed');
  admin(`insert into public.hochu_admins (user_id) values (${q(M)})`);
  check('помощники закрыты от сайта', admin(`select has_function_privilege('authenticated', 'gimmi_moderation.report_own(public.hochu_reports)', 'execute') or has_function_privilege('authenticated', 'gimmi_moderation.own_note(text,uuid[])', 'execute') or has_function_privilege('anon', 'public.gimmi_report_own(uuid[])', 'execute')`) === 'f');
}

console.log(`\nreport_review: пройдено ${passed}, не пройдено ${failed}`);
if (fails.length) { console.log('Не прошли: ' + fails.join(' | ')); process.exitCode = 1; }
