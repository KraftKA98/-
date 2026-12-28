// Новый аудит, п. 516: продавец обещает ответить к сроку; автор видит, кто ищет; напоминание, пропуск, пауза после трёх.
//   STAND_DB=<стенд> node supabase/tests/promise_test.mjs
import { q, admin, run, mkUser, tally, refused, json, wish, offer, force, drain, calm } from './deal_lib.mjs';
const { check, done } = tally('Обещание ответить');
const A = mkUser('buyer'), B = mkUser('seller'), C = mkUser('seller2');
admin(`update public.profiles set display_name = 'Тимур' where id = ${q(B)}`);
const HOUR = 3600000, at = h => new Date(Date.now() + h * HOUR).toISOString();
const say = (uid, w, action = 'get', until = null) => { calm(); return run(uid, `select public.gimmi_promise(${q(w)}, ${q(action)}, ${until ? q(until) : 'null'}, 'Europe/Moscow')`); };
const row = w => admin(`select coalesce((select string_agg(x::text, ';' order by seller_id) from gimmi_market.promises x where request_id = ${q(w)}), '') || (select count(*) from gimmi_ops_v151.jobs where payload ->> 'request' = ${q(w)})`);
const held = (name, w, r, text) => { const before = row(w), res = r(); check(`${name} — «${text}»`, refused(res, text) && row(w) === before, res); };
const notes = (uid, w, title) => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(uid)} and request_id = ${q(w)} and title = ${q(title)}`));
const list = w => json(say(A, w)).list, result = (w, s) => admin(`select coalesce(result, '') from gimmi_market.promises where request_id = ${q(w)} and seller_id = ${q(s)}`);
const move = (w, s, span) => force(`update gimmi_market.promises set until = now() + interval '${span}' where request_id = ${q(w)} and seller_id = ${q(s)}`);
const tick = () => { admin('select gimmi_market.promise_tick()'); drain(); };
const WAIT = 'Покупатель ждёт твоего ответа';

console.log('1. Обещание и что видит автор');
const W = wish(A, 'Ищу кофемолку');
check('продавцу можно обещать, автору список пуст', json(say(B, W)).can === true && list(W).length === 0);
held('слишком скоро', W, () => say(B, W, 'give', at(0.05)), 'Обещай ответ не раньше чем через 10 минут и не позже чем через полтора дня');
held('слишком далеко', W, () => say(B, W, 'give', at(40)), 'Обещай ответ не раньше чем через 10 минут и не позже чем через полтора дня');
held('своё желание', W, () => say(A, W, 'give', at(2)), 'Желание недоступно');
held('неизвестное действие', W, () => say(B, W, 'hurry'), 'Неизвестное действие');
held('гость', W, () => say(null, W, 'give', at(2)), 'permission denied for function gimmi_promise');
held('«Не нашёл» без обещания', W, () => say(B, W, 'none'), 'По этому желанию ты ничего не обещал');
const until = at(2); check('обещание принято', json(say(B, W, 'give', until)).ok === true); drain();
check('автору — уведомление с именем и сроком', notes(A, W, 'Продавец ищет для тебя') === 1 && /^Тимур проверит и ответит до .* по Москве по желанию «Ищу кофемолку»/.test(admin(`select body from public.notifications where recipient_id = ${q(A)} and request_id = ${q(W)}`)));
const seen = list(W); check('автор видит, кто ищет и до какого часа', seen.length === 1 && seen[0].name === 'Тимур' && Date.parse(seen[0].until) === Date.parse(until), seen);
const other = json(say(C, W)); check('другой продавец об обещании не знает и обещать может', other.can === true && other.list === undefined && other.until === null, other);
check('повтор после обрыва — без второго уведомления', json(say(B, W, 'give', until)).ok && (drain(), notes(A, W, 'Продавец ищет для тебя') === 1));
held('второе обещание по тому же желанию', W, () => say(B, W, 'give', at(5)), 'По этому желанию ты уже обещал ответить');
tick(); check('за два часа до срока не напоминаем', notes(B, W, WAIT) === 0);
move(W, B, '14 minutes'); tick(); tick();
check('за 15 минут — одно напоминание продавцу', notes(B, W, WAIT) === 1);
offer(B, W, 3000); check('пришло предложение — строки «ищет» больше нет', list(W).length === 0);
move(W, B, '-1 minute'); tick(); check('итог: ответил вовремя', result(W, B) === 'offer', result(W, B));
held('обещать после своего предложения', W, () => say(B, W, 'give', at(3)), 'Ты уже отправил предложение на это желание');

console.log('2. «Не нашёл», закрытое желание, скрытый срок');
const W2 = wish(A, 'Ищу турку'); json(say(B, W2, 'give', at(3)));
check('«Не нашёл» снимает строку у автора', json(say(B, W2, 'none')).ok && list(W2).length === 0 && result(W2, B) === 'none');
const W3 = wish(A, 'Ищу термос'); json(say(B, W3, 'give', at(3))); force(`update public.requests set status = 'closed' where id = ${q(W3)}`);
move(W3, B, '-1 minute'); tick(); check('желание закрыли раньше срока — это не пропуск', result(W3, B) === 'none', result(W3, B));
held('обещание по закрытому', W3, () => say(C, W3, 'give', at(3)), 'Желание недоступно');

console.log('3. Пять сразу и три пропуска');
const many = Array.from({ length: 6 }, (_, i) => wish(A, 'Ищу вещь номер ' + i));
for (const w of many.slice(0, 5)) json(say(C, w, 'give', at(3)));
held('шестое обещание сразу', many[5], () => say(C, many[5], 'give', at(3)), 'Сразу можно обещать ответ не больше чем по пяти желаниям');
json(say(C, many[0], 'none')); check('место освободилось — обещание проходит', json(say(C, many[5], 'give', at(3))).ok);
for (const w of [many[1], many[2]]) move(w, C, '-1 hour'); tick();
check('срок прошёл — пропуск, у автора строки нет', result(many[1], C) === 'missed' && list(many[1]).length === 0);
const W4 = wish(A, 'Ищу чайник'); check('после двух пропусков обещать можно', json(say(C, W4)).can === true);
move(many[3], C, '-30 minutes'); // задача ещё не прошла: пропуск считается сразу
{
  const before = row(W4), r = say(C, W4, 'give', at(3));
  check('после трёх пропусков за неделю — отказ с датой, в базе ничего нового', !r.ok && /^Три обещания за неделю остались без ответа\. Обещать снова можно после \d+ [а-я]+, \d\d:\d\d по Москве$/.test(r.err) && row(W4) === before, r);
}
check('кнопка скрыта, известно до какого часа', json(say(C, W4)).can === false && Math.abs(Date.parse(json(say(C, W4)).pause) - Date.now() - 167 * HOUR) < 120000, json(say(C, W4)));
move(many[1], C, '-8 days'); check('самый ранний пропуск ушёл за неделю — обещать снова можно', json(say(C, W4, 'give', at(3))).ok);

console.log('Аудит 116, п. 708. Тридцать обещаний за сутки вместе с отменёнными; «Не нашёл» честному не мешает');
{
  const D = mkUser('seller3'), E = mkUser('buyer2'), FOUND = 'Продавец ищет для тебя', NONE = 'Продавец проверил: не нашёл';
  admin(`update public.profiles set display_name = 'Никита' where id = ${q(D)}`);
  const all = t => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(E)} and title = ${q(t)}`));
  force(`insert into public.requests (id, buyer_id, title, description, category, city, budget) select gen_random_uuid(), ${q(E)}, 'Круг ' || g, 'Нужно', 'Игрушки', 'Москва', 5000 from generate_series(1, 32) g`);
  const ring = admin(`select string_agg(id::text, ',' order by title) from public.requests where buyer_id = ${q(E)}`).split(',');
  let gave = 0, none = 0; const no = new Set();
  for (const w of ring) { const g = say(D, w, 'give', at(20)); if (g.ok) { gave++; if (gave % 2) drain(); if (say(D, w, 'none').ok) none++; } else no.add(g.err); }
  const TEXT = 'За сутки можно обещать ответ не больше чем по 30 желаниям. Предложение отправить можно и без обещания';
  check('круг по 32 желаниям: 30 обещаний прошли, дальше отказ', gave === 30 && none === 30 && no.size === 1 && no.has(TEXT), [gave, none, [...no]]);
  held('тридцать первое за сутки', ring[31], () => say(D, ring[31], 'give', at(3)), TEXT);
  drain();
  check('доставленное и непрочитанное сменилось на итог и погасло; недоставленное не пришло; второго нет', all(FOUND) === 0 && all(NONE) === 15 && admin(`select count(*) from public.notifications where recipient_id = ${q(E)} and read_at is null`) === '0', [all(FOUND), all(NONE)]);
  check('тридцать «Не нашёл» паузы не дают', json(say(D, ring[31])).pause === null);
  force(`update gimmi_market.promises set created_at = now() - interval '25 hours' where seller_id = ${q(D)}`);
  check('прошли сутки — обещать снова можно', json(say(D, ring[31], 'give', at(3))).ok);
  const FRESH = wish(mkUser('buyer708'), 'Ещё одно'); admin(`update gimmi_market.settings set promise_daily = 1`); held('предел взят из настройки', FRESH, () => say(D, FRESH, 'give', at(3)), 'За сутки можно обещать ответ не больше чем по 1 желаниям. Предложение отправить можно и без обещания'); admin(`update gimmi_market.settings set promise_daily = 30`);
}
console.log('Аудит 116, п. 661. «Не нашёл» — итог тихо виден в желании');
{
  const E = mkUser('buyer3'), names = ['Никита', 'Елена', 'Олег'], sellers = names.map((n, i) => { const id = mkUser('s661' + i); admin(`update public.profiles set display_name = ${q(n)} where id = ${q(id)}`); return id; });
  const seen = w => json(say(E, w)).checked, bell = () => admin(`select count(*) || '/' || count(*) filter (where read_at is null) from public.notifications where recipient_id = ${q(E)}`);
  const w = wish(E, 'Ищу абажур');
  check('пока никто не проверял — итога нет', seen(w) === null);
  json(say(sellers[0], w, 'give', at(3))); drain(); json(say(E, w)); // автор открыл желание и увидел «Никита ищет для тебя»
  const was = bell(); json(say(sellers[0], w, 'none')); drain();
  check('один и уже знакомый — с именем; в колокольчике ничего не прибавилось, прежнее погасло', seen(w)?.n === 1 && seen(w).name === 'Никита' && was === '1/1' && bell() === '1/0', [seen(w), was, bell()]);
  json(say(sellers[1], w, 'give', at(3))); json(say(sellers[1], w, 'none')); drain();
  check('двое — только число, без имён', seen(w).n === 2 && seen(w).name === null && bell() === '1/0', [seen(w), bell()]);
  const w2 = wish(E, 'Ищу самокат'); json(say(sellers[2], w2, 'give', at(3))); json(say(sellers[2], w2, 'none')); drain();
  check('имени автор ещё не видел — оно не называется', seen(w2).n === 1 && seen(w2).name === null, seen(w2));
  offer(sellers[2], w2, 3000); check('продавец всё-таки ответил предложением — итога «нет» больше нет', seen(w2) === null, seen(w2));
  const w3 = wish(E, 'Ищу лампу'); json(say(sellers[0], w3, 'give', at(3))); move(w3, sellers[0], '-1 minute'); tick();
  check('срок вышел молча — итога и упрёка нет', seen(w3) === null && json(say(E, w3)).list.length === 0 && result(w3, sellers[0]) === 'missed');
  check('посторонний итога не видит', json(say(sellers[1], w)).checked === undefined);
}
console.log('Аудит 116, п. 658. Торги закончились — «ответить позже» нельзя');
{
  const E = mkUser('buyer4'), F = mkUser('seller5'), w = wish(E, 'Ищу насос'), w2 = wish(E, 'Ищу кактус');
  const bids = (x, span) => force(`insert into hochu_auction_private.auctions (request_id, buyer_id, starts_at, ends_at, min_step) values (${q(x)}, ${q(E)}, now() - interval '2 hours', now() + interval '${span}', 100)`);
  bids(w, '2 hours'); bids(w2, '-1 minute');
  check('торги идут — обещать можно', json(say(F, w)).can === true && json(say(F, w, 'give', at(3))).ok);
  check('торги закончились — кнопки нет', json(say(F, w2)).can === false);
  held('обещание после торгов', w2, () => say(F, w2, 'give', at(3)), 'Торги завершены. Новые предложения к этому желанию не принимаются');
  force(`update hochu_auction_private.auctions set ends_at = now() where request_id = ${q(w)}`);
  check('торги кончились раньше срока обещания — строки у автора нет', json(say(E, w)).list.length === 0);
  move(w, F, '-1 minute'); tick(); check('и пропуском это не считается', result(w, F) === 'none', result(w, F));
}
check('личные данные удаляются вместе с аккаунтом', admin('select count(*) from gimmi_core.deletion_gaps()') === '0');
done();
