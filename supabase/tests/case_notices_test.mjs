// Аудит 164.3.118, пп. 809, 820, 846: спор не молчит, итог виден, модератор узнаёт сразу.
//  · сообщение стороны и доказательство — одно уведомление второй стороне, модератора — по одному обеим; три подряд — одна строка;
//  · в уведомлении нет слов сообщения и имени файла; открыл спор или спор закрыт — «ждёт ответа» прочитано;
//  · решение: итог, начало решения и дата у обеих сторон в ответе о сделке; закрыто по согласию — «вы договорились»; отозвано — без плашки;
//  · новый спор и обжалование — модератору одна строка на очередь с числом; участнику сделки не пишем.
//   STAND_DB=<стенд> node supabase/tests/case_notices_test.mjs
import { q, admin, run, mkUser, tally, elder, deal, view, step, growth, drain, wish, refused, together, trace, calm, force } from './deal_lib.mjs';
const { check, done } = tally('case_notices');
const A = mkUser('buyer'), B = mkUser('seller'), M = mkUser('moderator'), O = mkUser('owner'), X = mkUser('outsider'), N = mkUser('moderator2');
elder(A, B, M, O, X, N);
admin(`delete from public.hochu_admins; delete from public.hochu_owners; insert into public.hochu_admins (user_id) values (${q(M)}); insert into public.hochu_owners (user_id) values (${q(O)})`);
const list = (uid, title, d) => JSON.parse(admin(`select coalesce(json_agg(json_build_object('body', n.body, 'read', n.read_at is not null, 'kind', n.kind) order by n.created_at), '[]') from public.notifications n where n.recipient_id = ${q(uid)} and n.title = ${q(title)}${d ? ` and n.offer_id = (select offer_id from public.deals where id = ${q(d)})` : ''}`));
const total = () => Number(admin('select count(*) from public.notifications')), caseOf = d => admin(`select id from hochu_growth_private.cases where deal_id = ${q(d)}`);
const say = (uid, d, body) => growth(uid, 'case_message', { case_id: caseOf(d), body });
const ANSWER = 'Ответ в споре', ASK = 'Модератор просит ответить в споре';

console.log('1. Сообщения и доказательства (п. 809)');
{
  const { d } = deal(A, B, 'Стол письменный', { to: 'shipped' });
  let n = total(); growth(B, 'evidence_add', { deal_id: d, note: 'Квитанция транспортной компании' });
  check('спора ещё нет: доказательство никого не будит', total() === n);
  growth(A, 'case_open', { deal_id: d, reason: 'Пришёл стол с трещиной, прошу замену' });
  check('спор открыт: второй стороне — «Спор по сделке», а не «защита сделки»', list(B, 'Открыта претензия по сделке', d)[0]?.body === 'Открой «Спор по сделке», чтобы ответить и добавить доказательства.', list(B, 'Открыта претензия по сделке', d));
  n = total(); const r = say(B, d, 'Секретные слова продавца 12345');
  check('сообщение продавца — одно уведомление покупателю, продавцу и модератору ничего', r.ok && total() === n + 1 && list(A, ANSWER, d).length === 1, [r, total() - n]);
  check('в уведомлении только название и «ждёт ответа», слов сообщения нет', list(A, ANSWER, d)[0].body === '«Стол письменный»: ждёт ответа. Открой «Спор по сделке».', list(A, ANSWER, d));
  admin(`update public.notifications set created_at = now() - interval '3 hours' where recipient_id = ${q(A)} and title = ${q(ANSWER)}`);
  say(B, d, 'Второе сообщение'); say(B, d, 'Третье сообщение');
  check('три сообщения подряд — одна непрочитанная строка, время свежее', total() === n + 1 && list(A, ANSWER, d).length === 1 && admin(`select created_at > now() - interval '1 minute' from public.notifications where recipient_id = ${q(A)} and title = ${q(ANSWER)}`) === 't', list(A, ANSWER, d));
  growth(B, 'evidence_add', { deal_id: d, note: 'Фото упаковки до отправки' });
  check('новое доказательство — в той же строке, описания нет', list(A, ANSWER, d).length === 1 && list(A, ANSWER, d)[0].body === '«Стол письменный»: новое доказательство, ждёт ответа. Открой «Спор по сделке».', list(A, ANSWER, d));
  growth(M, 'protection_get', { deal_id: d });
  check('модератор посмотрел спор — уведомление покупателя не тронуто', list(A, ANSWER, d)[0].read === false);
  growth(A, 'protection_get', { deal_id: d });
  check('покупатель открыл спор — прочитано', list(A, ANSWER, d)[0].read === true);
  say(B, d, 'Четвёртое сообщение');
  check('после прочтения новое сообщение — новая строка', list(A, ANSWER, d).length === 2, list(A, ANSWER, d));
  n = total(); say(M, d, 'Пришли фото упаковки до завтра');
  check('сообщение модератора — по одному обеим сторонам', total() === n + 2 && [A, B].every(u => list(u, ASK, d).length === 1 && list(u, ASK, d)[0].body === '«Стол письменный»: ждёт ответа. Открой «Спор по сделке».'), [total() - n, list(A, ASK, d)]);
  say(M, d, 'Жду до вечера'); say(M, d, 'Напоминаю');
  check('три сообщения модератора — по одной строке', total() === n + 2);
  check('тема важная: приходит на телефон при любых настройках', admin(`select gimmi_push.topic(${q(ANSWER)}) is null and gimmi_push.topic(${q(ASK)}) is null and gimmi_push.topic('Спор решён в пользу покупателя') is null and gimmi_push.topic('Споры ждут разбора') is null and gimmi_push.topic('Обжалования ждут разбора') is null`) === 't');
  const was = trace(d), no = say(X, d, 'Чужой в споре');
  check('чужому — отказ, никто не уведомлён', refused(no, 'Претензия недоступна') && trace(d) === was, no);

  console.log('2. Решение (п. 820)');
  check('пока спор открыт, итога нет', view(A, d).verdict === null && view(A, d).case?.id === caseOf(d));
  n = total();
  const text = 'Продавец заменяет стол\nили возвращает деньги покупателю. ' + 'Подробности решения. '.repeat(12);
  const res = growth(M, 'case_resolve', { case_id: caseOf(d), decision: 'buyer', body: text });
  const note = list(A, 'Спор решён в пользу покупателя', d);
  check('обеим сторонам — итог и начало решения', res.ok && total() === n + 2 && note.length === 1 && list(B, 'Спор решён в пользу покупателя', d).length === 1 && note[0].body.startsWith('«Стол письменный»: Продавец заменяет стол или возвращает деньги покупателю.') && note[0].body.endsWith('… Полностью — в «Споре по сделке».') && note[0].body.length < 320, [res, note]);
  check('«ждёт ответа» у обеих сторон погашено', [A, B].every(u => [ANSWER, ASK].every(t => list(u, t, d).every(x => x.read))));
  check('в сделке у обеих сторон: чьё решение, слова модератора, дата', [A, B].every(u => { const v = view(u, d); return v.case === null && v.verdict.decision === 'buyer' && v.verdict.text === text.trim() && v.verdict.show === true && Date.parse(v.verdict.at) > Date.now() - 6e4; }), view(B, d).verdict);
  check('кто решал, сторонам не сообщаем', !JSON.stringify(view(A, d).verdict).includes(M));
  check('чужому служебная функция не отвечает', admin(`select gimmi_market.deal_verdict(${q(d)}, ${q(X)}) is null`) === 't' && !run(A, `select gimmi_market.deal_verdict(${q(d)}, ${q(A)})`).ok && !run(A, `select gimmi_market.case_tell(${q(d)}, ${q(A)})`).ok && !run(A, `select gimmi_market.case_seen(${q(d)}, ${q(A)})`).ok);
  step(A, d, 'received');
  check('сделка завершена — плашки больше нет, в истории итог остаётся', view(A, d).stage === 'completed' && view(A, d).verdict.show === false && view(A, d).verdict.decision === 'buyer', view(A, d).verdict);
}
{
  const { d } = deal(A, B, 'Шкаф для книг', { to: 'shipped' });
  growth(A, 'case_open', { deal_id: d, reason: 'Нет одной полки, что делать' }); say(B, d, 'Довезу полку завтра');
  growth(A, 'case_agree', { case_id: caseOf(d), agree: true }); growth(B, 'case_agree', { case_id: caseOf(d), agree: true });
  const v = view(A, d).verdict;
  check('закрыли по согласию: «вы договорились», слов модератора нет', v.decision === 'agreement' && v.text === null && v.show === true && list(A, 'Спор закрыт: вы договорились', d).length === 1 && list(A, ANSWER, d).every(x => x.read), [v, list(A, ANSWER, d)]);
  growth(A, 'case_open', { deal_id: d, reason: 'Полку так и не привезли' });
  check('открыли снова — прежнего итога нет', view(A, d).verdict === null && !!view(A, d).case);
  growth(A, 'case_withdraw', { case_id: caseOf(d), body: '' });
  check('отозвали — плашки нет, в истории отметка', view(B, d).verdict.show === false && view(B, d).verdict.decision === 'withdrawn', view(B, d).verdict);
  const z = deal(A, B, 'Лампа настольная', { to: 'shipped' }); step(B, z.d, 'cancel', { reason: 'Не смогу отправить' });
  admin(`update hochu_workspace_private.events set created_at = created_at - interval '1 hour' where deal_id = ${q(z.d)}`);
  growth(A, 'case_open', { deal_id: z.d, reason: 'Деньги уплачены, товара нет' }); growth(M, 'case_resolve', { case_id: caseOf(z.d), decision: 'no_agreement', body: 'Стороны не пришли к соглашению, обратитесь в суд' });
  check('претензию после отмены решили — итог показан и у закрытой сделки', view(A, z.d).stage === 'cancelled' && view(A, z.d).verdict.show === true && list(B, 'Спор рассмотрен: соглашения нет', z.d).length === 1, view(A, z.d).verdict);
  const y = deal(A, B, 'Полка угловая', { to: 'shipped' }); growth(A, 'case_open', { deal_id: y.d, reason: 'Скол на углу полки' }); say(B, y.d, 'Пришлю новую'); step(A, y.d, 'settle');
  check('покупатель закрыл спор вместе со сделкой — «ждёт ответа» погашено', view(A, y.d).stage === 'completed' && list(A, ANSWER, y.d).every(x => x.read), list(A, ANSWER, y.d));
}

console.log('3. Модератору — сразу (п. 846)');
{
  const CASES = 'Споры ждут разбора', APPEALS = 'Обжалования ждут разбора', A2 = mkUser('buyer2'), B2 = mkUser('seller2'); elder(A2, B2);
  drain(); admin(`delete from public.notifications where title in (${q(CASES)}, ${q(APPEALS)})`);
  const open = (buyer, seller, title) => { const { d } = deal(buyer, seller, title, { to: 'shipped' }); const r = growth(buyer, 'case_open', { deal_id: d, reason: 'Вещь не соответствует описанию' }); if (!r.ok) throw Error(r.err); return d; };
  const first = open(A2, B2, 'Стол письменный');
  check('отправка спора рассылку не ждёт', list(M, CASES).length === 0);
  drain();
  check('новый спор — по одной строке модератору и владельцу, вид ведёт в очередь споров', [M, O].every(u => { const l = list(u, CASES); return l.length === 1 && l[0].kind === 'cases' && l[0].body === 'Открытых споров: 1. Последний — «Стол письменный». Открой «Претензии по сделкам».'; }), list(M, CASES));
  open(A2, B2, 'Кресло'); open(A2, B2, 'Тумба'); drain();
  check('ещё два спора — та же строка, число 3', list(M, CASES).length === 1 && list(M, CASES)[0].body.startsWith('Открытых споров: 3. Последний — «Тумба»'), list(M, CASES));
  growth(A2, 'case_open', { deal_id: first, reason: 'Повторное нажатие кнопки' }); drain();
  check('повторное нажатие по открытому спору ничего не добавляет', list(M, CASES)[0].body.startsWith('Открытых споров: 3. Последний — «Тумба»'));
  admin(`update public.notifications set read_at = now() where title = ${q(CASES)}`);
  growth(A2, 'case_withdraw', { case_id: caseOf(first), body: '' }); growth(A2, 'case_open', { deal_id: first, reason: 'Открываю ещё раз, не решили' }); drain();
  check('прочитал — о следующем придёт новая строка; спор, открытый снова, тоже считается', list(M, CASES).length === 2 && list(M, CASES)[1].body.startsWith('Открытых споров: 3. Последний — «Стол письменный»'), list(M, CASES));
  /* модератор — сторона сделки */
  admin(`update public.notifications set read_at = now() where title = ${q(CASES)}`); const n = list(O, CASES).length;
  const own = deal(A2, N, 'Диван угловой', { to: 'shipped' }).d; admin(`insert into public.hochu_admins (user_id) values (${q(N)})`); growth(A2, 'case_open', { deal_id: own, reason: 'Вещь не соответствует описанию' }); drain();
  check('модератору — участнику сделки не пишем, владельцу пишем', list(N, CASES).length === 0 && list(O, CASES).length === n + 1 && list(O, CASES).at(-1).body.startsWith('Открытых споров: 4'), [n, list(N, CASES)]);
  const A3 = mkUser('buyer3'), B3 = mkUser('seller3'); elder(A3, B3);
  const more = open(A3, B3, 'Пуфик для ног'); drain();
  check('и в его числе своего спора нет', list(N, CASES).at(-1).body.startsWith('Открытых споров: 4. Последний — «Пуфик для ног»') && list(O, CASES).at(-1).body.startsWith('Открытых споров: 5'), [list(N, CASES).at(-1), list(O, CASES).at(-1)]);
  /* успели решить до рассылки */
  admin(`delete from public.notifications where title = ${q(CASES)}`);
  const quick = open(A3, B3, 'Вешалка'); growth(A3, 'case_withdraw', { case_id: caseOf(quick), body: '' }); drain();
  check('спор отозвали до рассылки — уведомлять не о чем', list(M, CASES).length === 0, list(M, CASES));

  const hidden = uid => { const w = wish(uid, 'Желание на проверке ' + Math.random().toString(36).slice(2, 7)); force(`insert into gimmi_v151_safety.queue (kind, request_id, user_id, status, rules) values ('request', ${q(w)}, ${q(uid)}, 'rejected', '{test}')`); return w; };
  const appeal = (uid, w) => { calm(); return run(uid, `select public.gimmi_safety_v151('appeal', jsonb_build_object('target_id', ${q(w)}, 'text', 'Прошу пересмотреть решение'))`); };
  const w1 = hidden(X), r = appeal(X, w1); drain();
  check('обжалование — по одной строке, вид ведёт в «Обжалования»', r.ok && [M, O].every(u => { const l = list(u, APPEALS); return l.length === 1 && l[0].kind === 'appeals' && l[0].body.startsWith('Обжалований в очереди: 1.'); }), [r, list(M, APPEALS)]);
  check('слов обжалования в уведомлении нет', !/пересмотреть/.test(JSON.stringify(list(M, APPEALS))));
  appeal(X, hidden(X)); appeal(X, hidden(X)); drain();
  check('ещё два — та же строка, число 3', list(M, APPEALS).length === 1 && list(M, APPEALS)[0].body.startsWith('Обжалований в очереди: 3.'), list(M, APPEALS));
  const again = appeal(X, w1); drain();
  check('повторное обжалование отклонено, строка прежняя', refused(again, 'Обжалование уже рассматривается или не требуется') && list(M, APPEALS).length === 1, again);
  appeal(M, hidden(M)); drain();
  check('своё обжалование модератору не приходит, владельцу приходит', list(M, APPEALS)[0].body.startsWith('Обжалований в очереди: 3.') && list(O, APPEALS)[0].body.startsWith('Обжалований в очереди: 4.'), [list(M, APPEALS), list(O, APPEALS)]);
  check('служебная функция с сайта не вызывается', !run(M, `select gimmi_moderation.queue_notify('{"queue":"cases"}')`).ok);
  /* две рассылки одновременно — одна строка */
  admin(`delete from public.notifications where title = ${q(CASES)}`);
  const id = caseOf(more), job = `select gimmi_moderation.queue_notify(jsonb_build_object('queue', 'cases', 'id', ${q(id)}))`;
  const both = await together([null, job], [null, job]);
  check('две рассылки разом — одна строка', both.every(x => x.ok) && list(M, CASES).length === 1, [both, list(M, CASES)]);
}
done();
