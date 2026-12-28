// Новый аудит, п. 515: покупатель просит придержать предложение, продавец отвечает, в назначенный час — «Пора решить».
// На каждый отказ — точный текст, сверка, что в базе ничего не изменилось, и то же действие без нарушения.
//   STAND_DB=<стенд> node supabase/tests/offer_hold_test.mjs
import { q, admin, run, mkUser, tally, refused, json, wish, offer, pick, force, drain, calm, together } from './deal_lib.mjs';
const { check, done } = tally('Просьба придержать');
const A = mkUser('buyer'), B = mkUser('seller'), C = mkUser('seller2');
const HOUR = 3600000, at = h => new Date(Date.now() + h * HOUR).toISOString();
const hold = (uid, o, action, until = null) => { calm(); return run(uid, `select public.gimmi_offer_hold(${q(o)}, ${q(action)}, ${until ? q(until) : 'null'}, 'Asia/Yekaterinburg')`); };
const row = o => admin(`select coalesce((select x::text from gimmi_market.holds x where offer_id = ${q(o)}), '') || (select count(*) from gimmi_ops_v151.jobs where payload ->> 'offer' = ${q(o)})`);
const held = (name, o, r, text) => { const before = row(o), res = r(); check(`${name} — «${text}»`, refused(res, text) && row(o) === before, res); };
const notes = (uid, o, title) => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(uid)} and offer_id = ${q(o)} and title = ${q(title)}`));
const meta = (uid, o) => json(run(uid, `select public.hochu_trade_v55('meta', jsonb_build_object('ids', jsonb_build_array(${q(o)})))`))[0].hold;
const past = o => force(`update gimmi_market.holds set until = now() - interval '1 minute' where offer_id = ${q(o)}`);
const tick = () => { admin('select gimmi_market.hold_tick()'); drain(); };
const guard = () => admin(`do $$ declare g text; v boolean; begin select guard into g from gimmi_ops_v151.tasks where name = 'gimmi-hold-remind' and enabled; execute 'select ' || g into v; perform set_config('t.v', coalesce(v, false)::text, false); end $$; select current_setting('t.v')`).split('\n').pop();
const LATE = 'Пора решить: выбираешь это предложение?';

console.log('1. Просьба, согласие, напоминание, «ещё день»');
const W = wish(A, 'Ищу коляску'), O = offer(B, W, 9000);
held('срок дальше трёх дней', O, () => hold(A, O, 'ask', at(80)), 'Придержать можно не дольше чем на три дня');
held('срок в прошлом', O, () => hold(A, O, 'ask', at(-1)), 'Придержать можно не дольше чем на три дня');
held('просит продавец', O, () => hold(B, O, 'ask', at(5)), 'Предложение недоступно');
held('неизвестное действие', O, () => hold(A, O, 'sell'), 'Неизвестное действие');
held('гость', O, () => hold(null, O, 'ask', at(5)), 'permission denied for function gimmi_offer_hold');
held('ответ без просьбы', O, () => hold(B, O, 'yes'), 'Покупатель не просил придержать это предложение');
held('«ещё день» без просьбы', O, () => hold(A, O, 'more'), 'Покупатель не просил придержать это предложение');
const until = at(5), asked = json(hold(A, O, 'ask', until));
check('просьба принята, срок видят обе стороны', asked.ok && asked.hold.answer === null && Date.parse(meta(A, O).until) === Date.parse(until) && Date.parse(meta(B, O).until) === Date.parse(until), asked);
drain();
check('продавцу пришло уведомление со сроком его пояса', notes(B, O, 'Покупатель просит придержать предложение') === 1 && /МСК\+2/.test(admin(`select body from public.notifications where offer_id = ${q(O)} and recipient_id = ${q(B)} and title like '%придержать%'`)));
check('повтор той же просьбы после обрыва — не ошибка и не второе уведомление', json(hold(A, O, 'ask', until)).ok && (drain(), notes(B, O, 'Покупатель просит придержать предложение') === 1));
held('вторая просьба по тому же предложению', O, () => hold(A, O, 'ask', at(9)), 'Придержать это предложение ты уже просил');
held('отвечает посторонний', O, () => hold(C, O, 'yes'), 'Предложение недоступно');
check('«Придержу» записано', json(hold(B, O, 'yes')).hold.answer === true); drain();
check('покупателю пришёл ответ', notes(A, O, 'Продавец придержит предложение') === 1);
held('«ещё день» раньше срока', O, () => hold(A, O, 'more'), 'Ещё день можно взять, когда подойдёт срок');
tick(); check('до срока напоминания нет, задаче нечего делать', notes(A, O, LATE) === 0 && guard() === 'false', guard());
past(O); check('срок подошёл — задача включается', guard() === 'true', guard());
tick(); tick();
check('«Пора решить» приходит один раз', notes(A, O, LATE) === 1 && guard() === 'false', notes(A, O, LATE));
held('продавец отвечает после срока', O, () => hold(B, O, 'no'), 'Срок просьбы уже прошёл');
const more = json(hold(A, O, 'more')); drain();
check('«Ещё день» — сутки от этой минуты, продавец знает', more.hold.extended === true && Math.abs(Date.parse(more.hold.until) - Date.now() - 24 * HOUR) < 60000 && notes(B, O, 'Покупатель просит ещё день') === 1, more);
check('повтор «Ещё день» после обрыва срок не двигает', json(hold(A, O, 'more')).hold.until === more.hold.until);
past(O); tick();
check('и ещё одно напоминание в новый срок', notes(A, O, LATE) === 2);
held('второй раз «Ещё день»', O, () => hold(A, O, 'more'), 'Ещё день можно взять только один раз');

console.log('2. Отказ продавца и предел в две просьбы');
const W2 = wish(A, 'Ищу кроватку'), O2 = offer(B, W2, 7000), W3 = wish(A, 'Ищу комод'), O3 = offer(B, W3, 5000), W4 = wish(A, 'Ищу пеленальный стол'), O4 = offer(C, W4, 4000);
json(hold(A, O2, 'ask', at(4))); json(hold(A, O3, 'ask', at(4)));
held('третья просьба сразу', O4, () => hold(A, O4, 'ask', at(4)), 'Одновременно можно просить придержать не больше двух предложений');
check('«Не могу» записано', json(hold(B, O2, 'no')).hold.answer === false); drain();
check('покупателю пришёл отказ', notes(A, O2, 'Продавец не может придержать предложение') === 1);
held('после «Не могу» — «Придержу»', O2, () => hold(B, O2, 'yes'), 'Ты уже ответил, что придержать не можешь');
check('отказ освобождает место: третья просьба проходит', json(hold(A, O4, 'ask', at(4))).ok);
past(O2); tick(); check('после отказа «Пора решить» не приходит', notes(A, O2, LATE) === 0);
held('«ещё день» после отказа', O2, () => hold(A, O2, 'more'), 'Продавец ответил, что придержать не может');
check('обещал, но продал: «Придержу» → «Не могу»', json(hold(C, O4, 'yes')).ok && json(hold(C, O4, 'no')).hold.answer === false);

{
  const D = mkUser('buyer2'), rows = [1, 2, 3].map(i => offer(B, wish(D, 'Ищу стул ' + i), 1000 + i));
  json(hold(D, rows[0], 'ask', at(4))); calm();
  const both = await together(...rows.slice(1).map(o => [D, `select public.gimmi_offer_hold(${q(o)}, 'ask', ${q(at(4))}, null)`]));
  check('вторая и третья просьбы одновременно с двух экранов: проходит одна', both.filter(x => x.ok).length === 1 && refused(both.find(x => !x.ok), 'Одновременно можно просить придержать не больше двух предложений'), both);
}

console.log('3. Выбор, отказ покупателя, торги');
calm(); run(A, `select public.hochu_trade_v55('feedback', jsonb_build_object('offer_id', ${q(O3)}, 'reason', 'price'))`);
past(O3); tick(); check('покупатель уже отклонил — напоминания нет', notes(A, O3, LATE) === 0);
const W5 = wish(A, 'Ищу манеж'), O5 = offer(B, W5, 3000);
calm(); run(A, `select public.hochu_trade_v55('feedback', jsonb_build_object('offer_id', ${q(O5)}, 'reason', 'price'))`);
held('просьба по отклонённому', O5, () => hold(A, O5, 'ask', at(3)), 'Предложение отклонено. Сначала верни его на рассмотрение');
calm(); run(A, `select public.hochu_trade_v55('feedback', jsonb_build_object('offer_id', ${q(O5)}, 'active', false))`);
check('вернул на рассмотрение — просьба проходит', json(hold(A, O5, 'ask', at(3))).ok);
check('выбор во время просьбы работает как раньше', pick(A, O5).ok);
past(O5); tick(); check('продавец выбран — напоминания нет', notes(A, O5, LATE) === 0);
held('ответ после выбора', O5, () => hold(B, O5, 'yes'), 'Желание уже закрыто или продавец выбран');
const T = wish(A, 'Ищу холодильник'); calm(); run(A, `select public.hochu_auction_start_v244(${q(T)}::uuid, 24, 500)`); const bid = offer(C, T, 50000);
held('идут торги', bid, () => hold(A, bid, 'ask', at(3)), 'Пока идут торги, придержать предложение нельзя');
check('после удаления аккаунта ничего не остаётся', admin('select count(*) from gimmi_core.deletion_gaps()') === '0');
console.log('Аудит 116, п. 710. «Придержу» и цена: дороже — с подтверждением, обещание снимается');
{
  const E = mkUser('buyer710'), F = mkUser('seller710'), W = wish(E, 'Ищу тостер'), P = offer(F, W, 3000);
  const text = () => admin(`select description from public.offers where id = ${q(P)}`), price = () => Number(admin(`select price from public.offers where id = ${q(P)}`));
  const edit = (to, more = {}, words = text()) => { calm(); return run(F, `select public.gimmi_offer_edit(${q(P)}, ${q(JSON.stringify({ price: to, description: words, valid_until: '', expected_price: price(), expected_description: text(), tz: 'Asia/Yekaterinburg', ...more }))}::jsonb)`); };
  const state = () => admin(`select o::text || coalesce((select h::text from gimmi_market.holds h where h.offer_id = o.id), '-') || (select count(*) from gimmi_market.offer_edits e where e.offer_id = o.id) || (select count(*) from gimmi_ops_v151.jobs where payload ->> 'offer' = ${q(P)}) from public.offers o where o.id = ${q(P)}`);
  const bell = () => admin(`select coalesce(string_agg(body, '|' order by created_at), '') from public.notifications where recipient_id = ${q(E)} and title = 'Продавец изменил предложение'`);
  json(hold(E, P, 'ask', at(20))); json(hold(F, P, 'yes')); drain();
  const before = state(), no = edit(6000, { drop_hold: false });
  check('отказ: дороже без подтверждения — с датой обещания, в базе ничего не изменилось', !no.ok && /^Ты обещал держать предложение до \d+ [а-я]+, \d\d:\d\d.* — обещание снимется\. Подтверди новую цену$/.test(no.err) && state() === before, no);
  check('дешевле — без вопросов, обещание на месте', edit(2900, { drop_hold: false }).ok && meta(E, P).answer === true && price() === 2900);
  check('правка текста без повышения — тоже', edit(2900, { drop_hold: false }, 'Есть, привезу завтра').ok && meta(E, P).answer === true); drain();
  const said = bell(), up = edit(5800, { drop_hold: true }); drain();
  const last = bell().slice(said.length);
  check('подтвердил: цена выросла, обещание снято', up.ok && price() === 5800 && meta(E, P) === null, [up, meta(E, P)]);
  check('покупателю — одно уведомление: новая цена и снятое обещание', /^\|Цена была 2900\.00 ₽, стала 5800 ₽ по желанию «Ищу тостер»\. Обещание придержать снято: нужно время — попроси снова\.$|^\|Цена была [^|]+Обещание придержать снято: нужно время — попроси снова\.$/.test(last), last);
  check('просить придержать можно заново, «Придержу» — тоже', json(hold(E, P, 'ask', at(10))).ok && json(hold(F, P, 'yes')).hold.answer === true);
  check('прежний сайт (без drop_hold): цена меняется, обещание снимается', edit(6000).ok && price() === 6000 && meta(E, P) === null);
  json(hold(E, P, 'ask', at(10)));
  check('просьба без ответа повышению не мешает и остаётся', edit(6100, { drop_hold: false }).ok && meta(E, P)?.answer === null, meta(E, P));
}

done();
