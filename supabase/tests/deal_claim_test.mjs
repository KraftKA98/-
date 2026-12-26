// Новый аудит, п. 457: 14 дней после отмены сделки — чек и претензия от того, кто её не отменял; после «Получил» отмены нет.
//   STAND_DB=<стенд> node supabase/tests/deal_claim_test.mjs
import { q, admin, run, mkUser, tally, refused, json, force, elder, growth, space, view, step, stage, trace, deal } from './deal_lib.mjs';
const { check, done } = tally('deal_claim');
const A = mkUser('buyer'), B = mkUser('seller'), M = mkUser('moderator'), X = mkUser('outsider');
elder(A, B, M, X); admin(`insert into public.hochu_admins (user_id) values (${q(M)}) on conflict do nothing`);
const day = at => admin(`select gimmi_market.day_text(${at})`);
const open = (uid, d, reason = 'Оплата переведена, а сделку отменили') => growth(uid, 'case_open', { deal_id: d, reason });
const proof = (uid, d, note = 'Чек о переводе 4 680 рублей') => growth(uid, 'evidence_add', { deal_id: d, note, path: '' });
const guard = (uid, d) => json(growth(uid, 'protection_get', { deal_id: d }));
const path = (uid, d) => `${d}/${uid}/11111111-1111-4111-8111-111111111111.jpg`;
const upload = (uid, d) => run(uid, `select hochu_growth_private.evidence_path(${q(path(uid, d))}, true)`).out;
const why = (uid, d) => run(uid, `select public.gimmi_upload_why('hochu-deal-evidence-v26', ${q(path(uid, d))})`).out;
const age = (d, days) => force(`update hochu_workspace_private.events set created_at = now() - interval '${days} days' where deal_id = ${q(d)} and stage = 'cancelled'`);
const rows = d => admin(`select (select count(*) from hochu_growth_private.cases where deal_id = ${q(d)}) || ':' || (select count(*) from hochu_growth_private.evidence where deal_id = ${q(d)})`);
const MINE = 'Сделка отменена тобой. Открыть спор может только вторая сторона';

console.log('1. Продавец взял предоплату и отменил');
const one = deal(A, B, 'Ищу кофемолку', { to: 'agreed' });
let r = step(B, one.d, 'cancel', { reason: 'Уже продали другому' });
check('(посев) сделка отменена продавцом', r.ok && stage(one.d) === 'cancelled:cancelled', r);
const until = day(`now() + interval '14 days'`);
check('покупателю в уведомлении — до какого дня можно открыть спор', admin(`select body from public.notifications where recipient_id = ${q(A)} and title = 'Сделка отменена'`).endsWith(`спор можно открыть до ${until}.`));
let c = view(A, one.d).claim;
check('в сделке: отменил продавец, срок есть', c.cancelled_by === 'seller' && c.why === null && Math.abs(new Date(c.until) - Date.now() - 14 * 864e5) < 36e5, c);
check('форма открыта покупателю, закрыта продавцу — с причиной', guard(A, one.d).can_submit === true && guard(B, one.d).can_submit === false && guard(B, one.d).claim.why === MINE);
check('файл: покупателю можно, продавцу и постороннему нет', upload(A, one.d) === 't' && why(A, one.d) === '' && upload(B, one.d) === 'f' && why(B, one.d) === MINE && upload(X, one.d) === 'f', [upload(A, one.d), why(A, one.d), why(B, one.d)]);
let before = trace(one.d), n = rows(one.d);
r = open(B, one.d); check('кто отменил сам, претензию не откроет', refused(r, MINE) && trace(one.d) === before && rows(one.d) === n, r);
r = proof(B, one.d); check('и материал не приложит', refused(r, MINE) && rows(one.d) === n, r);
r = open(X, one.d); check('посторонний — тоже', refused(r, 'Сделка недоступна') && rows(one.d) === n, r);
check('покупатель прикладывает чек и открывает претензию', proof(A, one.d).ok && open(A, one.d).ok && rows(one.d) === '1:1', rows(one.d));
check('вторая сторона теперь может ответить и приложить своё', proof(B, one.d, 'Перевод вернули в тот же день').ok && upload(B, one.d) === 't');
check('претензия одна на сделку', open(A, one.d).ok && rows(one.d) === '1:2');
check('модератор видит её в той же очереди и решает как обычно', json(growth(M, 'case_queue', { status: 'open' })).items.some(x => x.deal_id === one.d)
  && growth(M, 'case_resolve', { case_id: admin(`select id from hochu_growth_private.cases where deal_id = ${q(one.d)}`), decision: 'buyer', body: 'Предоплата не возвращена, чек приложен.' }).ok);
check('сделка при этом остаётся отменённой', stage(one.d) === 'cancelled:cancelled');

console.log('2. Пятнадцатый день');
const two = deal(A, B, 'Ищу чайник', { to: 'agreed' }); step(B, two.d, 'cancel', { reason: 'Уже продали другому' });
age(two.d, 13); check('на 13-й день ещё можно', guard(A, two.d).can_submit === true && upload(A, two.d) === 't');
age(two.d, 15);
const LATE = `Срок обращения истёк ${day(`now() - interval '1 day'`)}: после отмены сделки на него было 14 дней`;
before = trace(two.d); r = open(A, two.d);
check('на 15-й — отказ с причиной и днём, ничего не записано', refused(r, LATE) && trace(two.d) === before && rows(two.d) === '0:0', r);
r = proof(A, two.d); check('материал — тот же отказ', refused(r, LATE) && rows(two.d) === '0:0' && upload(A, two.d) === 'f' && why(A, two.d) === LATE, r);
check('в окне спора — та же причина', guard(A, two.d).claim.why === LATE && guard(A, two.d).can_submit === false);
const three = deal(A, B, 'Ищу плед', { to: 'shipped' }); step(A, three.d, 'received'); force(`update public.deals set completed_at = now() - interval '15 days' where id = ${q(three.d)}`);
r = open(B, three.d); check('завершённая сделка: прежний срок, но с объяснением', refused(r, LATE.replace('отмены', 'завершения')), r);

console.log('3. Отменил покупатель');
const four = deal(A, B, 'Ищу книгу', { to: 'shipped' }); step(A, four.d, 'cancel', { reason: 'Нашлось дешевле рядом' });
check('право — у продавца', guard(B, four.d).can_submit === true && view(B, four.d).claim.cancelled_by === 'buyer' && refused(open(A, four.d), MINE) && open(B, four.d, 'Товар отправлен, а сделку отменили').ok);
const id = admin(`select id from hochu_growth_private.cases where deal_id = ${q(four.d)}`);
check('отозвал — уведомление без совета «завершить или отменить»', growth(B, 'case_withdraw', { case_id: id, body: '' }).ok && admin(`select body from public.notifications where recipient_id = ${q(A)} and title = 'Спор по сделке отозван' order by created_at desc limit 1`) === 'Вторая сторона отозвала спор. Доказательства сохранены.');
check('открыть снова может тот же участник, отменивший — нет', guard(B, four.d).case.can_reopen === true && guard(A, four.d).case.can_reopen === false && refused(open(A, four.d), MINE) && open(B, four.d, 'Деньги за доставку не вернули').ok);

console.log('4. После «Получил» отмены нет');
const five = deal(A, B, 'Ищу рюкзак', { to: 'shipped' });
force(`update hochu_workspace_private.flow set stage = 'received', revision = revision + 1 where deal_id = ${q(five.d)}; insert into hochu_workspace_private.events (deal_id, actor_id, stage) values (${q(five.d)}, ${q(A)}, 'received')`);
before = trace(five.d);
const DONE = 'Получение уже подтверждено: отменить сделку нельзя. Если что-то не так, открой «Спор по сделке»';
check('прежняя сделка на этапе «получено»: отказ обеим сторонам', [A, B].every(u => refused(step(u, five.d, 'cancel', { reason: 'Передумали оба' }), DONE)) && trace(five.d) === before);
check('а завершить её можно', step(A, five.d, 'complete').ok && stage(five.d) === 'completed:completed');
const six = deal(A, B, 'Ищу сумку', { to: 'agreed' }); step(A, six.d, 'received');
before = trace(six.d); r = step(B, six.d, 'cancel', { reason: 'Передумали оба' });
check('после завершения отмена отклонена', refused(r, 'Сделка уже завершена') && trace(six.d) === before, r);
const seven = deal(A, B, 'Ищу зонт', { to: 'shipped' });
check('до получения отмена работает', step(A, seven.d, 'cancel', { reason: 'Передумали оба' }).ok);

console.log('5. Права');
check('внутренние функции закрыты для посетителей', ['claim(uuid, uuid)', 'claim_files(uuid, uuid)', 'day_text(timestamptz)'].every(f => ['anon', 'authenticated'].every(role => admin(`select has_function_privilege('${role}', 'gimmi_market.${f}', 'execute')`) === 'f')));
done();
