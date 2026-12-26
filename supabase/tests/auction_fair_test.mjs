// Новый аудит, п. 568: ложная ставка не срывает торги.
// Проверяем: отклонённая, заблокированная и скрытая на проверке ставки не держат лучшую цену; история снятых ставок;
// продавец отзывает свою ставку в первые 10 минут; каждый новый отказ базы — точный текст, сверка «ничего не изменилось»
// и то же действие без нарушения.
//   STAND_DB=<стенд> node supabase/tests/auction_fair_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
const id = r => r.out?.split('\n')[0];
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const force = sql => admin(`set session_replication_role = replica; ${sql}`);

const A = mkUser('buyer'), B = mkUser('seller-b'), C = mkUser('seller-c'), J = mkUser('joker'), D = mkUser('seller-d'), E = mkUser('seller-e');
const wish = (owner, title, budget = 60000) => { calm(); return id(run(owner, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(owner)},${q(title)},'Доставка до двери','Диваны и кресла','Екатеринбург',${budget}) returning id`)); };
const offer = (seller, rid, price) => { calm(); return run(seller, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(seller)},${price},'Есть в наличии, привезу') returning id`); };
const start = (rid, step = 500) => run(A, `select public.hochu_auction_start_v244(${q(rid)}::uuid, 24, ${step})`);
const state = (uid, rid) => { const r = run(uid, `select public.hochu_auction_state_v244(${q(rid)}::uuid)`); return r.ok ? JSON.parse(r.out) : r; };
const lower = (uid, oid, price, expected) => run(uid, `select public.hochu_auction_lower_v244(${q(oid)}::uuid, ${price}, ${expected})`);
const reject = (rid, oid, reason = 'mistake', note = 'Такой цены не бывает') => run(A, `select public.hochu_trade_v55('feedback', jsonb_build_object('offer_id', ${q(oid)}, 'active', true, 'reason', ${q(reason)}, 'note', ${q(note)}))`);
const restore = oid => run(A, `select public.hochu_trade_v55('feedback', jsonb_build_object('offer_id', ${q(oid)}, 'active', false))`);
const withdraw = (uid, oid) => run(uid, `select public.gimmi_auction_withdraw(${q(oid)}::uuid)`);
const price = oid => admin(`select price from public.offers where id = ${q(oid)}`);
const marks = rid => admin(`select coalesce(string_agg(kind || ':' || price::text || ':' || reason, ' | ' order by id), '') from hochu_auction_private.bid_marks where request_id = ${q(rid)}`);

console.log('1. Ставка 1 ₽ останавливала торги — отклонение возвращает лучшую цену');
{
  const W = wish(A, 'Ищу холодильник двухкамерный'), st = start(W);
  const b = offer(B, W, 55000), c = offer(C, W, 54000), j = offer(J, W, 1);
  const B1 = id(b), J1 = id(j);
  check('(посев) торги запущены, ставки 55 000, 54 000 и 1 ₽ приняты', st.ok && b.ok && c.ok && j.ok, [st, b, c, j]);
  const stuck = state(D, W), blocked = offer(D, W, 53500);
  check('после 1 ₽ следующая цена — «не выше −499 ₽», честная ставка 53 500 отклоняется', Number(stuck.best_price) === 1 && Number(stuck.max_next_price) === -499 && stuck.can_bid === false && refused(blocked, /^Цена должна быть не выше -499(\.00)? ₽$/), [stuck, blocked]);
  const rej = reject(W, J1);
  const after = state(D, W);
  check('покупатель отклонил ставку 1 ₽: лучшая цена снова 54 000, следующая — не выше 53 500', rej.ok && Number(after.best_price) === 54000 && Number(after.max_next_price) === 53500 && after.can_bid === true && Number(after.offer_count) === 2, [rej, after]);
  const honest = offer(D, W, 53500);
  check('честная ставка 53 500 принимается', honest.ok && Number(state(D, W).best_price) === 53500, honest);
  check('в истории торгов: снята ставка 1 ₽, причина «Цена похожа на ошибку»', marks(W) === 'rejected:1.00:Цена похожа на ошибку', marks(W));
  const seenD = state(D, W).marks, seenA = state(A, W).marks, seenJ = state(J, W);
  check('историю видит другой продавец — без комментария покупателя; покупатель и автор ставки видят комментарий',
    seenD.length === 1 && seenD[0].kind === 'rejected' && seenD[0].note === '' && seenD[0].own === false && seenA[0].note === 'Такой цены не бывает' && seenJ.marks[0].note === 'Такой цены не бывает' && seenJ.marks[0].own === true, [seenD, seenA, seenJ.marks]);
  check('автору снятой ставки сказано, что она не участвует', seenJ.own_state === 'rejected' && seenJ.is_leader === false && seenJ.can_bid === false, seenJ);
  const note = admin(`select count(*) from public.notifications where recipient_id = ${q(J)} and title = 'Покупатель отклонил предложение' and body like 'Цена похожа на ошибку%'`);
  check('автору ставки пришло уведомление с причиной', note === '1', note);
  const back = restore(J1), again = state(D, W);
  check('покупатель вернул ставку на рассмотрение: она снова в расчёте, в истории — запись «возвращена»', back.ok && Number(again.best_price) === 1 && marks(W).endsWith('restored:1.00:'), [back, again, marks(W)]);
  reject(W, J1, 'price', '');
  check('отклонение с обычной причиной тоже снимает ставку с торгов', Number(state(D, W).best_price) === 53500 && marks(W).endsWith('rejected:1.00:Не подошла цена'), marks(W));
  const lowB = lower(B, B1, 53000, 55000);
  check('продавец с прежней ставкой снижает цену дальше', lowB.ok && Number(JSON.parse(lowB.out).best_price) === 53000, lowB);
}

console.log('2. Заблокированный продавец и ставка на проверке на цену не влияют');
{
  const W = wish(A, 'Ищу стиральную машину узкую'), st = start(W);
  const b = offer(B, W, 50000), j = offer(J, W, 2);
  check('(посев) ставки 50 000 и 2 ₽', st.ok && b.ok && j.ok && Number(state(C, W).best_price) === 2, [st, b, j]);
  admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(A)}, ${q(J)})`);
  const s = state(C, W);
  check('покупатель заблокировал шутника: лучшая цена 50 000', Number(s.best_price) === 50000 && Number(s.offer_count) === 1 && s.can_bid === true, s);
  admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(A)} and other_id = ${q(J)}`);
  check('блокировка снята — ставка снова считается (отказ давало именно правило)', Number(state(C, W).best_price) === 2);
  admin(`insert into gimmi_v151_safety.queue (kind, offer_id, user_id, status) values ('offer', ${q(id(j))}, ${q(J)}, 'pending')`);
  const hidden = state(C, W), mineJ = state(J, W);
  check('ставка скрыта на проверке: лучшая цена 50 000, автору сказано «на проверке»', Number(hidden.best_price) === 50000 && mineJ.own_state === 'review' && mineJ.is_leader === false, [hidden, mineJ]);
  const c = offer(C, W, 49500);
  check('новая ставка 49 500 принимается', c.ok, c);
  const feed = JSON.parse(run(null, `select public.hochu_auction_feed_v245(array[${q(W)}]::uuid[])`).out || '[]');
  check('лента торгов для гостя показывает 49 500, а не скрытые 2 ₽', feed.length === 1 && Number(feed[0].best_price) === 49500 && Number(feed[0].offer_count) === 2, feed);
  const mine = JSON.parse(run(B, `select public.hochu_my_auctions_v245('all', 10, 0)`).out).items.find(x => x.request_id === W);
  check('«Мои торги» продавца: лучшая цена 49 500', !!mine && Number(mine.state.best_price) === 49500 && mine.bucket === 'outbid', mine);
}

console.log('3. Продавец отзывает сниженную цену: возвращается прежняя');
{
  const W = wish(A, 'Ищу посудомоечную машину'), st = start(W);
  const b = offer(B, W, 40000), c = offer(C, W, 39000), B1 = id(b), C1 = id(c);
  const typo = lower(B, B1, 3, 40000);
  check('(посев) продавец ошибся: вместо 38 500 поставил 3 ₽', st.ok && typo.ok && price(B1) === '3.00' && Number(state(C, W).max_next_price) === -497, typo);
  const s0 = state(B, W);
  check('состояние торгов предлагает отозвать ставку', s0.can_withdraw === true && !!s0.withdraw_until, s0);
  const stranger = withdraw(C, B1);
  check('отказ: чужую ставку отозвать нельзя — «Предложение недоступно»', refused(stranger, /^Предложение недоступно$/) && price(B1) === '3.00' && marks(W) === '', stranger);
  const before = admin(`select count(*) from public.notifications where recipient_id = ${q(A)} and title = 'Продавец отозвал ставку'`);
  const w = withdraw(B, B1), s1 = w.ok ? JSON.parse(w.out) : w;
  check('ставка отозвана: цена вернулась к 40 000, лучшая — 39 000', w.ok && price(B1) === '40000.00' && Number(s1.best_price) === 39000 && Number(s1.own_price) === 40000 && s1.can_withdraw === false, [w, s1]);
  check('в истории — «продавец отозвал ставку 3 ₽»', marks(W) === 'withdrawn:3.00:', marks(W));
  const told = admin(`select body from public.notifications where recipient_id = ${q(A)} and title = 'Продавец отозвал ставку' order by created_at desc limit 1`);
  check('покупателю пришло одно уведомление с желанием и суммами', admin(`select count(*) from public.notifications where recipient_id = ${q(A)} and title = 'Продавец отозвал ставку'`) === String(Number(before) + 1) && told === 'По желанию «Ищу посудомоечную машину» отозвана ставка 3 ₽. Лучшая цена сейчас — 39 000 ₽.', told);
  const fixed = lower(B, B1, 38500, 40000);
  check('продавец ставит верную цену 38 500', fixed.ok && price(B1) === '38500.00', fixed);
  const twice = withdraw(B, B1);
  check('отказ: второй раз за торги отозвать нельзя — «…можно один раз»', refused(twice, /^Отозвать ставку в этих торгах можно один раз$/) && price(B1) === '38500.00' && marks(W) === 'withdrawn:3.00:', twice);
  const low = lower(C, C1, 38000, 39000);
  force(`update hochu_auction_private.bid_events set created_at = clock_timestamp() - interval '11 minutes' where offer_id = ${q(C1)}`);
  const late = withdraw(C, C1);
  check('отказ: через 11 минут ставку не отозвать — «…в первые 10 минут»', low.ok && refused(late, /^Отозвать ставку можно в первые 10 минут$/) && price(C1) === '38000.00', [low, late]);
  force(`update hochu_auction_private.bid_events set created_at = clock_timestamp() - interval '2 minutes' where offer_id = ${q(C1)}`);
  force(`update hochu_auction_private.auctions set ends_at = clock_timestamp() + interval '5 minutes' where request_id = ${q(W)}`);
  const tail = withdraw(C, C1);
  check('отказ: в последние 10 минут торгов ставку не отозвать', refused(tail, /^До конца торгов меньше 10 минут: ставку уже не отозвать\. Напиши покупателю — он может её отклонить$/) && price(C1) === '38000.00', tail);
  force(`update hochu_auction_private.auctions set ends_at = clock_timestamp() + interval '5 hours' where request_id = ${q(W)}`);
  const okC = withdraw(C, C1);
  check('та же ставка в срок и не в конце торгов отзывается: цена вернулась к 39 000', okC.ok && price(C1) === '39000.00', okC);
}

console.log('4. Продавец отзывает первую ставку и ставит цену заново');
{
  const W = wish(A, 'Ищу телевизор 55 дюймов', 70000), st = start(W, 1000);
  const j = offer(E, W, 1), E1 = id(j);
  check('(посев) первая ставка — опечатка 1 ₽', st.ok && j.ok && Number(state(B, W).max_next_price) === -999, [st, j]);
  const w = withdraw(E, E1), s = w.ok ? JSON.parse(w.out) : w;
  check('первая ставка отозвана: в торгах ставок нет, первая цена снова ограничена бюджетом', w.ok && s.best_price === null && Number(s.max_next_price) === 70000 && s.own_state === 'withdrawn' && s.can_bid === true && Number(s.offer_count) === 0, [w, s]);
  const b = offer(B, W, 65000);
  check('другой продавец ставит 65 000', b.ok && Number(state(B, W).best_price) === 65000, b);
  force(`update hochu_auction_private.auctions set starts_at = clock_timestamp() - interval '1 day', ends_at = clock_timestamp() - interval '1 minute' where request_id = ${q(W)}`);
  const pickGone = run(A, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(E1)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(E1)}))->'version'))`);
  check('отказ: отозванную ставку выбрать нельзя — «Продавец отозвал эту ставку…»', refused(pickGone, /^Продавец отозвал эту ставку\. Выбери другое предложение$/) && admin(`select count(*) from public.deals where request_id = ${q(W)}`) === '0', pickGone);
  const gone = withdraw(B, id(b));
  check('отказ: после конца торгов ставку не отозвать — «Торги уже не идут…»', refused(gone, /^Торги уже не идут: ставку не отозвать$/) && marks(W) === 'withdrawn:1.00:', gone);
  force(`update hochu_auction_private.auctions set ends_at = clock_timestamp() + interval '5 hours' where request_id = ${q(W)}`);
  const up = lower(E, E1, 66000, 1);
  check('отозванную ставку нельзя поставить выше лучшей минус шаг', refused(up, /^Цена должна быть не выше 64000(\.00)? ₽$/) && price(E1) === '1.00', up);
  const re = lower(E, E1, 64000, 1), s2 = re.ok ? JSON.parse(re.out) : re;
  check('продавец ставит цену заново — 64 000 (выше ошибочной): ставка снова участвует и лучшая', re.ok && price(E1) === '64000.00' && s2.own_state === null && s2.is_leader === true && Number(s2.best_price) === 64000, [re, s2]);
  check('в истории — отзыв и новая ставка', marks(W) === 'withdrawn:1.00: | rebid:64000.00:', marks(W));
  check('прежнему лидеру пришло «Твою цену перебили»', admin(`select count(*) from public.notifications where recipient_id = ${q(B)} and title = 'Твою цену перебили' and body like '%64 000 ₽%'`) === '1');
  const raise = lower(E, E1, 64500, 64000);
  check('обычную ставку поднять по-прежнему нельзя', refused(raise, /^Новая цена должна быть ниже твоей предыдущей$/) && price(E1) === '64000.00', raise);
  force(`update hochu_auction_private.auctions set starts_at = clock_timestamp() - interval '1 day', ends_at = clock_timestamp() - interval '1 minute' where request_id = ${q(W)}`);
  const pick = run(A, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(E1)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(E1)}))->'version'))`);
  check('после новой ставки это предложение выбирается', pick.ok && admin(`select count(*) from public.deals where request_id = ${q(W)} and offer_id = ${q(E1)}`) === '1', pick);
}

console.log('5. Права и запись суммы');
{
  const anon = run(null, `select public.gimmi_auction_withdraw(gen_random_uuid())`);
  check('гость не может вызвать отзыв ставки', !anon.ok && /permission denied/.test(anon.err), anon);
  const direct = run(B, `select count(*) from hochu_auction_private.bid_marks`);
  check('история торгов напрямую не читается', !direct.ok && /permission denied/.test(direct.err), direct);
  check('сумма в уведомлениях: «54 000 ₽», «1 ₽», «6 490,50 ₽»', admin(`select gimmi_market.rub(54000) || '|' || gimmi_market.rub(1) || '|' || gimmi_market.rub(6490.5)`) === '54 000 ₽|1 ₽|6 490,50 ₽');
}

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
if (failed) { console.log('Не пройдено: ' + fails.join('; ')); process.exit(1); }
