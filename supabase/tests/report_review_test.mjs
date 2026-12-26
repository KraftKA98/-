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
  check('снимок удаляется вместе с аккаунтом автора (правило удаления данных)', admin(`select confdeltype from pg_constraint where conrelid = 'gimmi_moderation.report_material'::regclass and confrelid = 'auth.users'::regclass`) === 'c'
    && admin('select count(*) from gimmi_core.deletion_gaps()') === '0');
  // Удаление аккаунта до конца своей транзакции проверяет все ссылки сразу; жалоба в такой транзакции должна приниматься.
  const W9 = wish(A, 'Ищу полку', 'Навесную');
  calm();
  const strict = run(D, `set constraints all immediate; insert into public.hochu_reports (reporter_id,target_type,target_id,reason) values (${q(D)},'request',${q(W9)},'spam') returning id`);
  check('жалоба принимается и там, где ссылки проверяются сразу; снимок сделан', strict.ok && admin(`select count(*) from gimmi_moderation.report_material where report_id = ${q(id(strict))}`) === '1', strict);
  const self = report(A, 'request', W, 'spam');
  check('прежний отказ на месте: на себя пожаловаться нельзя, снимка нет', refused(self, /^Нельзя жаловаться на себя$/) && admin(`select count(*) from gimmi_moderation.report_material m join public.hochu_reports h on h.id = m.report_id where h.reporter_id = ${q(A)} and h.target_id = ${q(W)}`) === '0', self);
}

console.log(`\nreport_review: пройдено ${passed}, не пройдено ${failed}`);
if (fails.length) { console.log('Не прошли: ' + fails.join(' | ')); process.exitCode = 1; }
