// Новый аудит, пп. 459 и 590 (и запрет вступления из п. 472): правила совместной покупки.
//  459 — покупка считается по порогу продавца; отменённый запуск не мешает новому;
//  590 — чёрный список организатора, цена ниже трети желаемой, «Закрыть это предложение», два срыва, исправление цены.
// Каждый новый отказ: запрещённое действие → точный текст → в базе ничего не изменилось → то же действие без нарушения.
//   STAND_DB=<стенд> node supabase/tests/crowd_rules_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const refused = (r, text) => !r.ok && r.err === text;
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const one = sql => admin(sql).split('\n')[0];

const group = (creator, title, wanted = 3000, target = 10) => one(`insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at, wanted_price)
  values (${q(creator)}, ${q(title)}, 'Техника', 'Екатеринбург', 'Берём вместе, доставка в один адрес', ${target}, now() + interval '5 days', ${wanted ?? 'null'}) returning id`);
const join = (uid, g) => { calm(); return run(uid, `select public.hochu_crowd_membership_v200(${q(g)}::uuid, true)`); };
const bid = (uid, g, min, price) => { calm(); return run(uid, `select public.hochu_crowd_bid_v200(${q(g)}::uuid, ${min}, ${price}, 'Новые, с гарантией')`); };
const auto = (uid, b) => run(uid, `select public.hochu_crowd_set_auto_open_v212(${q(b)}::uuid, true)`);
const open = (uid, b) => run(uid, `select public.hochu_crowd_open_deal_v211(${q(b)}::uuid)`);
const answer = (uid, d, yes) => run(uid, `select public.hochu_crowd_respond_deal_v211(${q(d)}::uuid, ${q(yes ? 'confirmed' : 'declined')})`);
const close = (uid, b, reason) => run(uid, `select public.gimmi_crowd_close_bid(${q(b)}::uuid, ${q(reason)})`);
const status = (uid, g) => JSON.parse(run(uid, `select public.hochu_crowd_deal_status_v213(${q(g)}::uuid)`).out);
const detail = (uid, g) => JSON.parse(run(uid, `select public.hochu_crowd_v43('detail', ${q(JSON.stringify({ id: g }))}::jsonb)`).out);
const deals = g => admin(`select coalesce(string_agg(status, ',' order by created_at, id), '') from public.hochu_crowd_deals_v210 where campaign_id = ${q(g)}`);
const dealOf = g => one(`select id from public.hochu_crowd_deals_v210 where campaign_id = ${q(g)} order by created_at desc, id desc limit 1`);
const bidRow = b => admin(`select unit_price || ':' || (closed_at is not null) from public.hochu_crowd_bids_v200 where id = ${q(b)}`);
// Срок подтверждения вышел: сдвигаем сделку в прошлое и запускаем ту же задачу, что и расписание.
const expire = d => { admin(`update public.hochu_crowd_deals_v210 set created_at = now() - interval '49 hours', confirmation_deadline = now() - interval '1 hour' where id = ${q(d)}`); return admin('select public.hochu_crowd_expire_batch_v215()'); };
const people = (g, list) => list.map(u => join(u, g)).every(r => r.ok);

const A = mkUser('org'), B = mkUser('b'), C = mkUser('c'), D = mkUser('d'), E = mkUser('e');
const S = mkUser('seller'), T = mkUser('honest'), J = mkUser('joker'), X = mkUser('blocked');

console.log('1. п. 459: четверо, порог 2 — двое «да», отказ и молчун → состоялась');
{
  const G = group(A, 'Кофемашины рожковые вместе');
  check('(посев) четверо в группе', people(G, [A, B, C, D]));
  const b = bid(S, G, 2, 2500), o = open(S, b.out);
  const d = o.out;
  check('(посев) продавец открыл подтверждение', b.ok && o.ok && deals(G) === 'confirming', [b, o]);
  const r1 = answer(B, d, true), r2 = answer(D, d, false);
  check('отказ одного покупку не отменяет: подтверждение идёт', r1.ok && r2.ok && deals(G) === 'confirming', [r1, r2, deals(G)]);
  const r3 = answer(C, d, true);
  let s = status(B, G);
  check('двое согласны, один молчит: до срока — «идёт», счёт 2 из 4, нужно 2', r3.ok && s.status === 'confirming' && s.confirmed_count === 2 && s.declined_count === 1 && s.total_count === 4 && s.min_buyers === 2, s);
  expire(d);
  s = status(B, G);
  check('срок вышел: согласных 2 ≥ порога 2 → «Состоялась»', s.status === 'completed' && deals(G) === 'completed', s);
  check('продавец видит тот же итог', status(S, G).status === 'completed');

  // п. 472: набор закрыт
  const before = admin(`select count(*) from public.hochu_crowd_members_v200 where campaign_id = ${q(G)}`);
  const late = join(E, G);
  check('отказ: вступить после состоявшейся покупки — «Покупка уже состоялась — набор закрыт»', refused(late, 'Покупка уже состоялась — набор закрыт') && admin(`select count(*) from public.hochu_crowd_members_v200 where campaign_id = ${q(G)}`) === before, late);
  const lateBid = bid(T, G, 3, 2400);
  check('отказ: цена после состоявшейся покупки — тот же текст, предложений не прибавилось', refused(lateBid, 'Покупка уже состоялась — набор закрыт') && admin(`select count(*) from public.hochu_crowd_bids_v200 where campaign_id = ${q(G)}`) === '1', lateBid);
  const dt = detail(E, G);
  check('постороннему группа отдаётся с пометкой «покупка состоялась»', dt.done === true && dt.joined === false, dt);
  check('в ленте открытых групп её больше нет', !JSON.parse(run(E, `select public.hochu_crowd_v43('feed', '{}'::jsonb)`).out).items.some(x => x.id === G));
}

console.log('2. п. 459: один «да» → не хватило 1; пятый вступает, новая цена принимается, повторный запуск работает');
{
  const G = group(A, 'Пылесосы роботы вместе');
  people(G, [A, B, C, D]);
  const b = bid(S, G, 2, 2500), en = auto(S, b.out);
  check('(посев) автозапуск открыл подтверждение', b.ok && en.ok && deals(G) === 'confirming', [b, en, deals(G)]);
  const d1 = dealOf(G);
  answer(B, d1, true);
  expire(d1);
  let s = status(B, G);
  check('срок вышел с одним согласием: не состоялась, не хватило 1 человека', s.status === 'expired' && s.min_buyers - s.confirmed_count === 1, s);
  const j = join(E, G);
  check('пятый участник вступает без ошибки; ту же цену сайт сам второй раз не запускает', j.ok && deals(G) === 'expired', [j, deals(G)]);
  const again = open(S, b.out);
  check('повторный ручной запуск той же цены работает', again.ok && deals(G) === 'expired,confirming', [again, deals(G)]);
  const d2 = again.out;
  const fix = bid(S, G, 2, 2400);
  check('отказ: исправить цену, пока её подтверждают, — «Эту цену сейчас подтверждают — изменить её нельзя»', refused(fix, 'Эту цену сейчас подтверждают — изменить её нельзя') && bidRow(b.out) === '2500.00:false', [fix, bidRow(b.out)]);
  // четверо из пяти отказались: порог 2 уже не набрать — подтверждение закрывается сразу, не дожидаясь срока
  const no = [A, B, C].map(u => answer(u, d2, false));
  check('трое отказались: набрать порог ещё можно — подтверждение идёт', no.every(r => r.ok) && deals(G) === 'expired,confirming', deals(G));
  const no4 = answer(D, d2, false);
  check('четвёртый отказ: порог не набрать — закрыто сразу, группа набирает дальше', no4.ok && deals(G) === 'expired,cancelled' && detail(A, G).done === false, deals(G));
  const fix2 = bid(S, G, 2, 2400);
  check('после отмены новая цена принимается (то же действие без нарушения), запись та же', fix2.ok && fix2.out === b.out && bidRow(b.out) === '2400.00:false', [fix2, bidRow(b.out)]);

  // п. 590: два несостоявшихся подтверждения — третье этот продавец не открывает
  check('новую цену продавца с двумя срывами сайт сам не запускает', deals(G) === 'expired,cancelled', deals(G));
  const third = open(S, b.out);
  check('отказ: третье подтверждение — «Два подтверждения по ценам этого продавца в группе уже не состоялись — третье открыть нельзя»', refused(third, 'Два подтверждения по ценам этого продавца в группе уже не состоялись — третье открыть нельзя') && deals(G) === 'expired,cancelled', third);
  check('продавцу показано число срывов', status(S, G).failed_count === 2, status(S, G));
  const tb = bid(T, G, 2, 2450), topen = open(T, tb.out);
  check('другой продавец в той же группе подтверждение открывает', tb.ok && topen.ok && deals(G) === 'expired,cancelled,confirming', [tb, topen, deals(G)]);
}

console.log('3. п. 459: ответили все — итог сразу');
{
  const G = group(A, 'Электросамокаты вместе');
  people(G, [A, B, C]);
  const b = bid(S, G, 2, 2500), d = open(S, b.out).out;
  answer(A, d, true); answer(B, d, false);
  check('двое из трёх ответили: ждём третьего', deals(G) === 'confirming', deals(G));
  answer(C, d, true);
  check('ответили все, согласных 2 ≥ 2: состоялась сразу, срока не ждём', deals(G) === 'completed', deals(G));
}

console.log('4. п. 590: чёрный список организатора');
{
  const G = group(A, 'Мультиварки вместе');
  people(G, [A, B, C]);
  admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(A)}, ${q(X)})`);
  const r = bid(X, G, 2, 2000);
  check('отказ: цена от человека из чёрного списка — «Взаимодействие с этим пользователем ограничено»', refused(r, 'Взаимодействие с этим пользователем ограничено') && admin(`select count(*) from public.hochu_crowd_bids_v200 where campaign_id = ${q(G)}`) === '0', r);
  admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(A)} and other_id = ${q(X)}`);
  const ok = bid(X, G, 2, 2000);
  check('без блокировки та же цена принимается и становится лучшей', ok.ok && Number(detail(B, G).best_price) === 2000, [ok, detail(B, G).best_price]);
  // организатор заблокировал продавца уже после ставки
  admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(A)}, ${q(X)})`);
  const dt = detail(B, G);
  check('после блокировки цена в группе не участвует: лучшей цены нет, в списке её нет', dt.best_price === null && dt.bids.length === 0, dt);
  const o = open(X, ok.out);
  check('отказ: открыть сделку из чёрного списка — тот же текст, сделки нет', refused(o, 'Взаимодействие с этим пользователем ограничено') && deals(G) === '', o);
  const en = auto(X, ok.out);
  check('автозапуск такую цену не запускает', en.ok && deals(G) === '', [en, deals(G)]);
  const tb = bid(T, G, 2, 2600), topen = open(T, tb.out);
  check('честный продавец открывает сделку', tb.ok && topen.ok && deals(G) === 'confirming', [tb, topen]);
}

console.log('5. п. 590: цена 1 ₽ — ниже трети желаемой');
{
  const G = group(A, 'Термопоты вместе', 3000);
  people(G, [A, B, C]);
  const jb = bid(J, G, 2, 1), en = auto(J, jb.out);
  let dt = detail(B, G);
  check('цена 1 ₽ принята, но помечена и лучшей не считается; сама не запускается', jb.ok && en.ok && dt.best_price === null && dt.bids.length === 1 && dt.bids[0].low === true && deals(G) === '', dt);
  check('«Новая доступная цена» по ней не рассылается', admin(`select count(*) from public.notifications where recipient_id = ${q(B)} and body like '%Термопоты вместе%' and title like '%Новая доступная цена%'`) === '0');
  const jo = open(J, jb.out);
  check('отказ: продавец открывает сделку по 1 ₽ — «Цена намного ниже желаемой: подтверждение по ней открывает организатор группы»', refused(jo, 'Цена намного ниже желаемой: подтверждение по ней открывает организатор группы') && deals(G) === '', jo);
  const stranger = open(B, jb.out);
  check('отказ: участник (не организатор) открыть её не может — «Нет прав продавца»', refused(stranger, 'Нет прав продавца') && deals(G) === '', stranger);

  // «Закрыть это предложение»
  const c0 = close(B, jb.out, 'Это явно шутка, а не цена');
  check('отказ: закрыть может только организатор — «Закрыть предложение может только организатор группы»', refused(c0, 'Закрыть предложение может только организатор группы') && bidRow(jb.out) === '1.00:false', c0);
  const c1 = close(A, jb.out, 'нет');
  check('отказ: без причины — «Напиши причину: от 5 до 300 знаков»', refused(c1, 'Напиши причину: от 5 до 300 знаков') && bidRow(jb.out) === '1.00:false', c1);
  const c2 = close(A, jb.out, 'Это явно шутка, а не цена');
  check('организатор закрыл предложение с причиной', c2.ok && JSON.parse(c2.out).closed === true && bidRow(jb.out) === '1.00:true', c2);
  const c3 = close(A, jb.out, 'Это явно шутка, а не цена');
  check('отказ: закрыть второй раз — «Это предложение уже закрыто»', refused(c3, 'Это предложение уже закрыто'), c3);
  dt = detail(B, G);
  check('участники закрытое предложение не видят', dt.bids.length === 0 && dt.closed_bids.length === 0, dt);
  check('организатор и автор видят его в закрытых с причиной', detail(A, G).closed_bids[0]?.reason === 'Это явно шутка, а не цена' && detail(J, G).closed_bids[0]?.mine === true, [detail(A, G).closed_bids, detail(J, G).closed_bids]);
  const note = admin(`select title || ' | ' || body from public.notifications where recipient_id = ${q(J)} order by created_at desc limit 1`);
  check('автору пришло уведомление с товаром, суммой и причиной', note === 'Организатор закрыл твоё предложение: Термопоты вместе | В совместной покупке «Термопоты вместе» закрыто твоё предложение 1 ₽ за штуку от 2 покупателей. Причина: Это явно шутка, а не цена.', note);
  const jr = bid(J, G, 2, 2);
  check('отказ: поставить цену заново на закрытую ступень — «Организатор закрыл твоё предложение для этого числа покупателей»', refused(jr, 'Организатор закрыл твоё предложение для этого числа покупателей') && bidRow(jb.out) === '1.00:true', jr);
  const jo2 = open(J, jb.out);
  check('отказ: открыть сделку по закрытому предложению — «Организатор закрыл это предложение»', refused(jo2, 'Организатор закрыл это предложение') && deals(G) === '', jo2);
  const tb = bid(T, G, 2, 2600), topen = open(T, tb.out);
  check('честный продавец сразу открывает сделку', tb.ok && topen.ok && deals(G) === 'confirming' && Number(detail(B, G).best_price) === 2600, [tb, topen]);

  // организатор сам открывает подтверждение по низкой цене (распродажа, а не шутка)
  const G2 = group(A, 'Чайники электрические вместе', 3000);
  people(G2, [A, B, C]);
  const lb = bid(S, G2, 2, 900), lo = open(A, lb.out);
  check('организатор открывает подтверждение по цене ниже трети желаемой', lb.ok && lo.ok && deals(G2) === 'confirming' && status(B, G2).locked_price === 900, [lb, lo]);
  const nb = bid(T, G2, 2, 2500), no = open(A, nb.out);
  check('отказ: обычную цену организатор за продавца не открывает — «Нет прав продавца»', nb.ok && refused(no, 'Нет прав продавца'), no);
}

console.log('6. п. 590: желаемая цена не указана — шутника снимает организатор');
{
  const G = group(A, 'Блендеры погружные вместе', null);
  people(G, [A, B, C]);
  const hb = bid(T, G, 2, 2600), hen = auto(T, hb.out);
  check('(посев) честное предложение с автозапуском открыло подтверждение', hb.ok && hen.ok && deals(G) === 'confirming', deals(G));
  const d = dealOf(G);
  [A, B, C].forEach(u => answer(u, d, false));
  check('(посев) все отказались — отменено', deals(G) === 'cancelled', deals(G));
  const jb = bid(J, G, 2, 1), jo = open(J, jb.out);
  check('(посев) шутник поставил 1 ₽ и сам открыл подтверждение', jb.ok && jo.ok && deals(G) === 'cancelled,confirming', [jb, jo]);
  admin(`update public.hochu_crowd_bids_v200 set unit_price = 2550 where id = ${q(hb.out)}`); // честный продавец тем временем снизил цену
  const c = close(A, jb.out, 'Цена 1 ₽ — не настоящая');
  const res = c.ok ? JSON.parse(c.out) : {};
  check('«Закрыть»: ложное подтверждение отменено, честное предложение запущено сразу', c.ok && res.deal_cancelled === true && !!res.next_deal_id && deals(G) === 'cancelled,cancelled,confirming' && status(B, G).locked_price === 2550, [c, deals(G)]);
  check('участники видят в отменённом подтверждении, что предложение закрыл организатор', admin(`select count(*) from public.hochu_crowd_deals_v210 d join public.hochu_crowd_bids_v200 b on b.id = d.bid_id where d.campaign_id = ${q(G)} and d.status = 'cancelled' and b.closed_at is not null`) === '1');
}

console.log('7. Права');
{
  const anon = run(null, `select public.gimmi_crowd_close_bid(gen_random_uuid(), 'причина закрытия')`);
  check('гость закрыть предложение не может', !anon.ok && /permission denied/.test(anon.err), anon);
  const inner = run(A, `select gimmi_crowd.failed(gen_random_uuid(), gen_random_uuid())`);
  check('служебные функции схемы gimmi_crowd человеку недоступны', !inner.ok && /permission denied/.test(inner.err), inner);
  check('новая схема внесена в реестр модулей', admin(`select domain || ':' || deletion from gimmi_core.modules where schema_name = 'gimmi_crowd'`) === 'market:cascade');
  check('пробелов удаления данных нет', admin('select count(*) from gimmi_core.deletion_gaps()') === '0');
}

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
if (failed) { console.log('Не пройдено: ' + fails.join('; ')); process.exit(1); }
