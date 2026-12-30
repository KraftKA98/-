// Аудит 164.3.118, п. 817: способ передачи товара спрашиваем один раз, ответ хранится в сделке.
//  · оба «Самовывоз»; «Самовывоз» и «Доставка 900 ₽»; «Договоримся в чате» — этап, условия и ровно одно уведомление на шаг;
//  · одновременные ответы: одинаковые совпадают, на разные второй сначала видит ответ первого;
//  · отказы — точный текст, в базе ничего не изменилось, то же без нарушения проходит.
//   STAND_DB=<стенд> node supabase/tests/deal_way_test.mjs
import { randomUUID as uuid } from 'node:crypto';
import { q, admin, run, mkUser, tally, json, elder, deal, view, step, stage, together, calm, refused } from './deal_lib.mjs';
const { check, done } = tally('deal_way');
let A = mkUser('buyer'), S = mkUser('seller'); const X = mkUser('outsider');
elder(A, S, X);
const terms = (uid, action, data) => { calm(); return run(uid, `select public.gimi_deal_terms_v122(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`); };
const way = (uid, d, answer, more = {}) => terms(uid, 'way', { deal_id: d, revision: view(uid, d).card.rev, way: answer, key: uuid(), ...more });
const agree = (uid, d) => { const s = json(terms(uid, 'get', { deal_id: d })); return terms(uid, 'agree', { deal_id: d, revision: s.revision, flow_revision: s.flow_revision }); };
const count = uid => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(uid)}`));
const last = uid => admin(`select title || ' | ' || body from public.notifications where recipient_id = ${q(uid)} order by created_at desc, id desc limit 1`);
const waits = (uid, d) => admin(`select count(*) from public.notifications n join public.deals d on d.offer_id = n.offer_id where d.id = ${q(d)} and n.recipient_id = ${q(uid)} and n.title = 'Сделка · как передать товар' and n.read_at is null`);
const flow = d => admin(`select stage || ' ' || buyer_agreed || ' ' || seller_agreed from hochu_workspace_private.flow where deal_id = ${q(d)}`);
const text = d => admin(`select offer_description from public.deals where id = ${q(d)}`);
const trace = d => admin(`select md5(concat_ws('|', (select x::text from public.deals x where x.id = ${q(d)}), (select f::text from hochu_workspace_private.flow f where f.deal_id = ${q(d)}),
  (select string_agg(t::text, ';' order by t.id) from gimi_v122_private.term_changes t where t.deal_id = ${q(d)}), (select t::text from gimi_v122_private.deal_terms t where t.deal_id = ${q(d)}),
  (select count(*) from hochu_workspace_private.events e where e.deal_id = ${q(d)}), (select string_agg(n::text, ';' order by n.id) from public.notifications n)))`);
const same = (name, d, act, message) => { const was = trace(d), r = act(); check(name, refused(r, message) && trace(d) === was, [r, trace(d) === was]); };

console.log('1. Оба «Самовывоз»');
{
  const { d } = deal(A, S, 'Ищу стол письменный'), n = [count(A), count(S)];
  check('до ответа: способа нет, вопрос открыт', view(A, d).card.way === null && view(A, d).card.rev === 1 && view(A, d).card.delivery === null, view(A, d).card);
  const r = way(A, d, 'pickup');
  check('покупатель ответил «Самовывоз» — своё согласие записано, ждём продавца', r.ok && flow(d) === 'selected true false', [r, flow(d)]);
  check('продавец видит ответ, покупатель — что ждёт', JSON.stringify([view(S, d).card.way, view(A, d).card.way].map(w => [w.way, w.cost, w.own])) === '[["pickup",null,false],["pickup",null,true]]', [view(S, d).card.way, view(A, d).card.way]);
  check('одно уведомление продавцу, покупателю — ничего', count(S) === n[1] + 1 && count(A) === n[0] && last(S) === 'Сделка · как передать товар | Покупатель хочет забрать сам. Если подходит — нажми «Согласен» в сделке.', [last(S), count(S) - n[1], count(A) - n[0]]);
  check('в переписку ничего не пишем', admin(`select count(*) from public.messages m join public.deals d on d.offer_id = m.offer_id where d.id = ${q(d)}`) === '0');
  check('состояние сделки у продавца знает ответ', json(run(S, 'select public.gimi_states_v121()')).deals.find(x => x.deal_id === d)?.way?.way === 'pickup');
  const todo = json(run(S, `select public.hochu_outcomes_v33('actions', '{}'::jsonb)`));
  check('«Нужно сделать» продавца: одно дело — согласие', JSON.stringify((todo.rows || []).filter(x => x.id === d).map(x => x.kind)) === '["agree"]', todo);
  const again = way(S, d, 'pickup');
  check('продавец тоже ответил «Самовывоз» — условия согласованы без повторной проверки', again.ok && flow(d) === 'agreed true true' && view(A, d).card.delivery === 'Самовывоз' && view(A, d).card.way === null, [again, flow(d)]);
  check('покупателю одно уведомление: согласовано', count(A) === n[0] + 1 && last(A) === 'Условия сделки согласованы | Как передать товар: самовывоз. Продавец готовит заказ. Сообщим, когда он будет готов.', last(A));
  check('у продавца вопрос погашен', waits(S, d) === '0' && count(S) === n[1] + 1);
  check('чек сделки показывает способ', /Получение товара: Самовывоз/.test(admin(`select offer_description from hochu_growth_private.receipts where deal_id = ${q(d)}`)));
  check('история: кто что выбрал', JSON.stringify(view(A, d).events.slice(-2).map(e => [e.stage, e.actor, e.note])) === '[["agreement","buyer","Как передать товар: самовывоз"],["agreed","seller","Как передать товар: самовывоз"]]', view(A, d).events);
  same('спросить ещё раз нельзя — уже согласовано', d, () => way(S, d, 'pickup'), 'Этот способ передачи уже согласован. Обнови сделку.');
  check('подготовка идёт дальше', step(S, d, 'ready').ok);
  same('после подготовки способ не меняется', d, () => way(A, d, 'ship'), 'На этом этапе условия уже не меняются');
}

console.log('2. Покупатель — «Самовывоз», продавец — «Доставка 900 ₽»');
{
  const { d } = deal(A, S, 'Ищу шкаф'); way(A, d, 'pickup');
  const n = [count(A), count(S)], id = view(S, d).card.way.id;
  same('ответ вслепую: продавец ещё не видел ответа покупателя', d, () => way(S, d, 'ship', { cost: '900' }), 'Вторая сторона уже ответила. Посмотри её ответ.');
  const r = way(S, d, 'ship', { cost: '900', change_id: id });
  check('подготовка не началась: согласие покупателя снято, решает он', r.ok && flow(d) === 'selected false true' && !/Доставка/.test(text(d)), [r, flow(d), text(d)]);
  const w = view(A, d).card.way;
  check('покупатель видит доставку и цену', w.way === 'ship' && w.cost === 900 && w.own === false, w);
  check('одно уведомление покупателю, продавцу — ничего', count(A) === n[0] + 1 && count(S) === n[1] && last(A) === 'Сделка · как передать товар | Продавец предлагает: доставка за 900 ₽. Если подходит — нажми «Согласен» в сделке.', last(A));
  check('готовить заказ до согласия нельзя', refused(step(S, d, 'ready'), 'Этот переход недоступен твоей роли на текущем этапе'));
  same('на свой ответ сам не соглашаюсь', d, () => way(S, d, 'accept', { change_id: w.id }), 'На твоё предложение отвечает вторая сторона');
  same('и прежним путём тоже', d, () => terms(S, 'accept', { deal_id: d, change_id: w.id, revision: 1 }), 'Ответить на изменение условий может покупатель');
  same('чужому — нельзя', d, () => terms(X, 'way', { deal_id: d, revision: 1, way: 'accept', change_id: w.id }), 'Сделка недоступна');
  const ok = way(A, d, 'accept', { change_id: w.id });
  check('покупатель согласен — условия согласованы, цена доставки в условиях', ok.ok && flow(d) === 'agreed true true' && /Оплата доставки: Фиксированная стоимость\nСтоимость доставки, ₽: 900/.test(text(d)), [ok, flow(d), text(d)]);
  check('продавцу одно уведомление', count(S) === n[1] + 1 && last(S) === 'Условия сделки согласованы | Как передать товар: доставка за 900 ₽. Твой шаг: приступай к заказу и отметь это в сделке.', last(S));
  const was = trace(d), twice = way(A, d, 'accept', { change_id: w.id });
  check('потерянный ответ: повтор ничего не меняет', twice.ok && json(twice).repeated === true && trace(d) === was, twice);
}

// 963: NULL в ответе «в чате» не пропускает проверку увиденной версии.
{
  const {d}=deal(A,S,'Товар · 963');
  const sent=way(S,d,'ship',{cost:'900'});
  check('963: продавец предложил доставку 900 ₽',sent.ok && view(A,d).card.way.cost===900,sent);
  same('963: покупатель не видел доставку, «в чате» отклонено',d,()=>way(A,d,'chat'),'Вторая сторона уже ответила. Посмотри её ответ.');
  const seen=view(A,d).card.way.id;
  const updated=way(A,d,'chat',{change_id:seen});
  check('963: после просмотра доставки осознанный выбор чата проходит',updated.ok,updated);
}
console.log('3. «Договоримся в чате»');
{
  const { d } = deal(A, S, 'Ищу лампу'), n = [count(A), count(S)], r = way(A, d, 'chat');
  check('покупатель согласен с ценой, передача — в чате; продавец это видит', r.ok && flow(d) === 'selected true false' && view(S, d).card.way?.way === 'chat' && view(A, d).card.way === null, [r, view(S, d).card.way]);
  check('одно уведомление продавцу', count(S) === n[1] + 1 && last(S) === 'Вторая сторона согласилась с условиями | Как передать товар — решим в чате. Открой сделку, чтобы продолжить.', last(S));
  const beforeWait = trace(d);
  for (let i=0; i<30; i++) { const repeat = way(A,d,'chat'); if (!repeat.ok || !json(repeat).repeated) { check('повтор до согласия возвращает уже записанное', false, repeat); break; } }
  check('30 повторов до согласия не добавляют историю и уведомления', trace(d) === beforeWait);
  const ok = way(S, d, 'chat');
  check('продавец согласен — условия согласованы, способ не назван', ok.ok && flow(d) === 'agreed true true' && view(S, d).card.delivery === null, [ok, flow(d)]);
  check('одно уведомление покупателю', count(A) === n[0] + 1 && last(A) === 'Условия сделки согласованы | Как передать товар — решим в чате. Продавец готовит заказ. Сообщим, когда он будет готов.', last(A));
  const before = trace(d);
  for (let i=0; i<30; i++) { const repeat = way(A,d,'chat'); if (!repeat.ok || !json(repeat).repeated) { check('повтор после согласия возвращает уже записанное', false, repeat); break; } }
  check('30 повторов после согласия не добавляют историю и уведомления', trace(d) === before);
  const z = deal(A, S, 'Ищу торшер'); way(A, z.d, 'chat'); const p = way(S, z.d, 'pickup');
  check('на «в чате» продавец назвал самовывоз — решает покупатель', p.ok && flow(z.d) === 'selected false true' && view(A, z.d).card.way?.way === 'pickup', [p, flow(z.d)]);
  const y = deal(A, S, 'Ищу кресло'); way(A, y.d, 'pickup'); const c = way(S, y.d, 'chat', { change_id: view(S, y.d).card.way.id });
  check('на «самовывоз» продавец ответил «в чате» — условия согласованы, ответ снят', c.ok && flow(y.d) === 'agreed true true' && view(S, y.d).card.way === null && view(S, y.d).card.delivery === null, [c, flow(y.d)]);
}

console.log('4. Доставка без цены, передумал, отозвал');
{
  const { d } = deal(A, S, 'Ищу диван'); way(A, d, 'ship');
  check('покупатель просит доставку, цену называет продавец', /Покупатель просит доставку\. Укажи цену/.test(last(S)) && view(S, d).card.way.cost === null, last(S));
  const free = way(S, d, 'ship', { cost: '0', change_id: view(S, d).card.way.id });
  check('продавец: бесплатно — вопрос закрыт', free.ok && flow(d) === 'agreed true true' && /Оплата доставки: Бесплатно/.test(text(d)), [free, text(d)]);
  const z = deal(A, S, 'Ищу комод'); way(A, z.d, 'pickup'); const change = way(A, z.d, 'ship');
  check('передумал — новый ответ вместо прежнего, уведомление одно', change.ok && view(S, z.d).card.way.way === 'ship' && waits(S, z.d) === '1', [change, waits(S, z.d)]);
  same('чужое предложение прежним путём не отозвать', z.d, () => terms(S, 'withdraw', { deal_id: z.d, change_id: view(S, z.d).card.way.id }), 'Это предложение покупателя: ответь на него в сделке');
  same('своё предложение сам не принимаю и прежним путём', z.d, () => terms(A, 'accept', { deal_id: z.d, change_id: view(A, z.d).card.way.id, revision: 1 }), 'На твоё предложение отвечает вторая сторона');
  const back = terms(A, 'withdraw', { deal_id: z.d, change_id: view(A, z.d).card.way.id });
  check('отозвал — вопрос снова открыт, уведомление погашено', back.ok && view(S, z.d).card.way === null && waits(S, z.d) === '0', [back, waits(S, z.d)]);
  same('согласиться с отозванным нельзя', z.d, () => way(S, z.d, 'accept'), 'Это предложение уже неактуально. Обнови условия сделки.');
  same('неизвестный ответ', z.d, () => way(S, z.d, 'дрон'), 'Выбери, как передать товар');
  same('цена доставки — целое число', z.d, () => way(S, z.d, 'ship', { cost: '9,5' }), 'Стоимость доставки — целое число рублей от 0 до 1 000 000 000');
  same('без ключа запроса', z.d, () => way(S, z.d, 'pickup', { key: '' }), 'Нет ключа запроса');
  same('старая версия условий', z.d, () => way(S, z.d, 'pickup', { revision: 7 }), 'Условия сделки изменились. Проверь их заново.');
  check('то же без нарушений проходит', way(S, z.d, 'pickup').ok);
}

A = mkUser('buyer2'); S = mkUser('seller2'); elder(A, S); // не больше десяти желаний в сутки
console.log('5. Прежний сайт: согласие, потом отдельное предложение; просьба с другой ценой');
{
  const { d } = deal(A, S, 'Ищу коляску'); agree(A, d); agree(S, d);
  const p = terms(S, 'propose', { deal_id: d, revision: 1, key: uuid(), comment: '', terms: { delivery: 'Доставка', shipping: 'fixed', shipping_cost: '900' } });
  check('старая вкладка продавца: предложение после согласования видно как ответ', p.ok && flow(d) === 'agreed true true' && view(A, d).card.way?.cost === 900, [p, view(A, d).card.way]);
  const ok = terms(A, 'accept', { deal_id: d, change_id: view(A, d).card.way.id, revision: 1 });
  check('покупатель принял прежней кнопкой', ok.ok && flow(d) === 'agreed true true' && view(A, d).card.delivery === 'Доставка' && /^Покупатель принял новые условия/.test(last(S)), [ok, last(S)]);
  const z = deal(A, S, 'Ищу велокресло');
  const both = terms(S, 'propose', { deal_id: z.d, revision: 1, key: uuid(), comment: '', terms: { unit: 'piece', unit_price: '4500', delivery: 'Самовывоз' } });
  check('другая цена вместе со способом — обычная просьба об условиях', both.ok && view(A, z.d).card.way === null, [both, view(A, z.d).card.way]);
  same('на неё отвечают отдельно', z.d, () => way(A, z.d, 'pickup'), 'Сначала ответь на предложенное изменение условий');
  const yes = terms(A, 'accept', { deal_id: z.d, change_id: json(terms(A, 'get', { deal_id: z.d })).pending.id, revision: 1 });
  check('и принимают как раньше: подтверждение условий — отдельным шагом', yes.ok && flow(z.d) === 'selected false false', [yes, flow(z.d)]);
}

console.log('6. Одновременные ответы');
{
  const sql = (d, answer, cost) => `select public.gimi_deal_terms_v122('way', jsonb_build_object('deal_id', ${q(d)}, 'revision', 1, 'way', ${q(answer)}, 'cost', ${q(cost || '')}, 'key', ${q(uuid())}))`;
  const one = deal(A, S, 'Ищу тумбу'); calm();
  const eq = await together([A, sql(one.d, 'pickup')], [S, sql(one.d, 'pickup')]);
  check('одинаковые ответы разом — согласовано', eq.every(r => r.ok) && flow(one.d) === 'agreed true true', [eq, flow(one.d)]);
  const two = deal(A, S, 'Ищу полку'); calm();
  const ne = await together([A, sql(two.d, 'pickup')], [S, sql(two.d, 'ship', '900')]);
  check('разные разом — записан первый, второй узнаёт о нём', ne.filter(r => r.ok).length === 1 && ne.find(r => !r.ok).err === 'Вторая сторона уже ответила. Посмотри её ответ.' && /^selected (true false|false true)$/.test(flow(two.d)), [ne, flow(two.d)]);
}

console.log('7a. Общий предел способов передачи');
{
  const b = mkUser('limited-buyer'), seller = mkUser('limited-seller'); elder(b,seller);
  const { d } = deal(b,seller,'Ищу банкетку');
  admin(`insert into hochu_workspace_private.events (deal_id, actor_id, stage, note) select ${q(d)}, ${q(b)}, 'agreement', 'Как передать товар — решим в чате' from generate_series(1,20)`);
  same('после 20 ответов новый способ отклонён', d, () => way(b,d,'pickup'), 'Слишком много изменений условий за час. Попробуй позже');
  admin(`update hochu_workspace_private.events set created_at=clock_timestamp()-interval '2 hours' where deal_id=${q(d)} and actor_id=${q(b)}`);
  check('после снятия часового предела можно ответить', way(b,d,'pickup').ok);
}

console.log('7. Права');
for (const f of [`gimmi_market.way_of('')`, `gimmi_market.way_ask(${q(uuid())})`, `gimmi_market.way_card(${q(uuid())}, ${q(A)})`, `gimmi_market.way_text('pickup', null)`, `gimi_v122_private.deal_way(${q(uuid())}, ${q(A)}, '{}')`])
  check('служебная функция с сайта не вызывается: ' + f.slice(0, 32), !run(X, 'select ' + f).ok);
check('сделки проходят до конца', (() => { const { d } = deal(A, S, 'Ищу пуф'); way(A, d, 'pickup'); way(S, d, 'pickup'); return step(A, d, 'received').ok && stage(d) === 'completed:completed'; })());
done();
