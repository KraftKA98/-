// Новый аудит, п. 581: скрытый предел автоторга нельзя узнать по ответам сервера.
// Проверяем: все ответы «не сошлось» одинаковы посимвольно; 20 проб не различают два предела внутри одной ступени цены;
// четвёртая смена предела за сутки — отказ (точный текст, в базе ничего не изменилось, через сутки то же действие проходит);
// предел продавца, изменённый в обход больше трёх раз, в подборе не участвует.
//   STAND_DB=<стенд> node supabase/tests/auto_limit_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
const id = r => r.out?.split('\n')[0];
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
const NO = 'Пока не сошлось — попробуй позже';

const A = mkUser('buyer'), B = mkUser('seller');
const wish = (title, budget = 50000) => { calm(); return id(run(A, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(A)},${q(title)},'Доставка до двери','Диваны и кресла','Екатеринбург',${budget}) returning id`)); };
const offer = (rid, price) => { calm(); return id(run(B, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(B)},${price},'Есть в наличии, привезу') returning id`)); };
const api = (uid, action, data) => { const r = run(uid, `select public.hochu_growth_v26(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`); return r.ok ? { ok: true, ...JSON.parse(r.out) } : r; };
const set = (uid, oid, amount, enabled = true) => api(uid, 'auto_set', { offer_id: oid, amount, enabled });
const compute = (uid, oid) => api(uid, 'auto_compute', { offer_id: oid });
// Сутки прошли: журнал смен и прежние варианты уходят за пределы суточных окон.
const nextDay = oid => force(`update hochu_growth_private.auto_limit_log set created_at = created_at - interval '25 hours';
  update hochu_growth_private.quotes set created_at = created_at - interval '25 hours' where offer_id = ${q(oid)}`);
const logs = (side, key) => Number(admin(`select count(*) from hochu_growth_private.auto_limit_log where side = ${q(side)} and ${side === 'buyer' ? 'request_id' : 'offer_id'} = ${q(key)} and created_at > clock_timestamp() - interval '24 hours'`));

console.log('1. Один ответ на все случаи «не сошлось»');
{
  const W = wish('Ищу диван угловой серый'), O = offer(W, 40000); // ступень цены — 2 000 ₽
  const none = compute(A, O);
  check('свой предел не задан — отдельный понятный текст', none.ok && none.matched === false && none.message === 'Сначала задай свой предел и включи автоторг', none);
  const b1 = set(A, O, 20000);
  const alone = compute(A, O);
  check('вторая сторона автоторг не включила — общий ответ', b1.ok && alone.matched === false && alone.message === NO, [b1, alone]);
  const s1 = set(B, O, 33333.33);
  const far = compute(A, O); // 20 000 < 33 333,33: пределы не пересеклись
  nextDay(O);
  const b2 = set(A, O, 33500), near = compute(A, O); // пересеклись, но между ними нет ступени (32 000 и 34 000)
  check('(посев) продавец задал 33 333,33 ₽', s1.ok && s1.own_limit === 33333.33, s1);
  check('«пределы не пересеклись» и «между ними нет ступени» — ответ посимвольно один', far.matched === false && near.matched === false && b2.ok && JSON.stringify(far) === JSON.stringify(near) && far.message === NO, [far, near]);
  check('ответ не содержит ничего, кроме matched и message', Object.keys(far).sort().join() === 'matched,message,ok', far);
  nextDay(O);
  const b3 = set(A, O, 34000), hit = compute(A, O);
  check('предел покупателя дошёл до ступени 34 000 — вариант найден по ступени', b3.ok && hit.matched === true && Number(hit.price) === 34000, [b3, hit]);
  const sellerSees = compute(B, O);
  check('продавец получает тот же вариант, без чужого числа', sellerSees.matched === true && Number(sellerSees.price) === 34000 && !('maximum' in sellerSees), sellerSees);
}

console.log('2. Двадцать проб не различают два предела внутри одной ступени');
{
  // Перебор покупателя: 20 разных максимумов вокруг предела продавца, между пробами «проходят сутки».
  const probes = [20000, 30000, 35000, 32500, 33750, 33125, 33437.5, 33281.25, 33359.38, 33320.31, 33339.84, 33330.08, 33334.96, 33332.52, 33333.74, 33333.13, 33333.44, 33333.28, 33333.36, 33333.32];
  const transcript = floor => {
    const W = wish('Ищу кресло для чтения ' + floor), O = offer(W, 40000);
    const s = set(B, O, floor), out = [];
    for (const p of probes) { nextDay(O); const b = set(A, O, p), r = compute(A, O); out.push([b.ok, r.matched, r.message || '', Number(r.price) || 0].join('/')); }
    return { s, out: out.join('|') };
  };
  const a = transcript(33333.33), b = transcript(32000.01), c = transcript(34000), d = transcript(34000.01);
  check('(посев) пределы продавца заданы', a.s.ok && b.s.ok && c.s.ok && d.s.ok, [a.s, b.s, c.s, d.s]);
  check('пределы 33 333,33 и 32 000,01 (одна ступень): 20 ответов совпадают посимвольно', a.out === b.out, [a.out, b.out]);
  check('пределы 33 333,33 и 34 000,00 (одна ступень): 20 ответов совпадают посимвольно', a.out === c.out, [a.out, c.out]);
  check('пределы из соседних ступеней различимы (проверка самой проверки): 34 000,01 отвечает иначе', a.out !== d.out, [a.out, d.out]);
  const misses = a.out.split('|').filter(x => x.includes('/false/')), texts = new Set(misses.map(x => x.split('/')[2]));
  check('все ответы «не сошлось» в переборе одинаковы', misses.length >= 5 && texts.size === 1 && texts.has(NO), [...texts]);
}

console.log('3. Предел меняется не чаще трёх раз в сутки');
{
  const W = wish('Ищу письменный стол белый'), O = offer(W, 40000);
  set(B, O, 30000);
  const g0 = api(A, 'auto_get', { offer_id: O });
  check('покупателю показано: осталось три смены', g0.ok && g0.changes_left === 3 && g0.next_change_at === null, g0);
  const r1 = set(A, O, 21000), r2 = set(A, O, 22000), same = set(A, O, 22000, false), r3 = set(A, O, 23000);
  check('три смены за сутки приняты; повтор того же числа сменой не считается', r1.ok && r2.ok && same.ok && r3.ok && r3.changes_left === 0 && !!r3.next_change_at && logs('buyer', W) === 3, [r1, r2, same, r3]);
  const r4 = run(A, `select public.hochu_growth_v26('auto_set', ${q(JSON.stringify({ offer_id: O, amount: 24000, enabled: true }))}::jsonb)`);
  check('отказ: четвёртая смена за сутки — «Предел можно менять три раза в сутки. Снова — после …»', refused(r4, /^Предел можно менять три раза в сутки\. Снова — после \d\d\.\d\d \d\d:\d\d \(МСК\)$/) && admin(`select maximum from hochu_growth_private.auto_buyers where request_id = ${q(W)}`) === '23000' && logs('buyer', W) === 3, r4);
  nextDay(O);
  const r5 = set(A, O, 24000);
  check('через сутки та же смена проходит', r5.ok && r5.own_limit === 24000 && r5.changes_left === 2, r5);

  // Продавец меняет предел в обход — через «Мой личный предел цены».
  const W2 = wish('Ищу стеллаж для книг'), O2 = offer(W2, 40000);
  set(A, O2, 36000);
  const floor = v => run(B, `select public.hochu_workspace_v25('floor_set', ${q(JSON.stringify({ offer_id: O2, amount: v }))}::jsonb)`);
  const s1 = set(B, O2, 39000), c1 = compute(B, O2);
  const f2 = floor(38000), c2 = compute(B, O2), f3 = floor(37000), c3 = compute(B, O2);
  check('(посев) продавец трижды сменил предел, подбор отвечает «не сошлось»', s1.ok && f2.ok && f3.ok && [c1, c2, c3].every(x => x.matched === false && x.message === NO) && logs('seller', O2) === 3, [s1, c1, f2, c2, f3, c3]);
  const f4 = floor(35000), c4 = compute(B, O2), c4b = compute(A, O2);
  check('четвёртая смена в обход: пределы пересеклись (35 000 ≤ 36 000), но подбор молчит обеим сторонам', f4.ok && c4.matched === false && c4.message === NO && c4b.matched === false && c4b.message === NO && logs('seller', O2) === 3 && admin(`select count(*) from hochu_growth_private.quotes where offer_id = ${q(O2)}`) === '0', [f4, c4, c4b]);
  nextDay(O2);
  const c5 = compute(B, O2);
  check('через сутки тот же подбор находит вариант 36 000', c5.matched === true && Number(c5.price) === 36000, c5);
  const sellerGet = api(B, 'auto_get', { offer_id: O2 });
  check('продавцу показано, сколько смен осталось', sellerGet.ok && sellerGet.changes_left === 2, sellerGet);
}

console.log('4. Журнал смен закрыт');
{
  const direct = run(A, `select count(*) from hochu_growth_private.auto_limit_log`);
  check('журнал смен предела напрямую не читается', !direct.ok && /permission denied/.test(direct.err), direct);
  const call = run(A, `select hochu_growth_private.auto_limit_touch('buyer', gen_random_uuid(), null, 1)`);
  check('служебную функцию журнала человек вызвать не может', !call.ok && /permission denied/.test(call.err), call);
}

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
if (failed) { console.log('Не пройдено: ' + fails.join('; ')); process.exit(1); }
