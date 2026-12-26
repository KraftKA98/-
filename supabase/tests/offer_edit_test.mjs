// Новый аудит, п. 455: продавец исправляет цену, текст и срок предложения, пока его не выбрали. До пяти правок, вне торгов;
// покупатель видит «было → стало», а выбор по прежней цене просит проверить новую. На каждый отказ — точный текст,
// сверка, что в базе ничего не изменилось, и то же действие без нарушения.
//   STAND_DB=<стенд> node supabase/tests/offer_edit_test.mjs
import { q, admin, run, mkUser, tally, refused, json, wish, offer, pick, pickSql, force, drain, calm, together } from './deal_lib.mjs';
const { check, done } = tally('Правка предложения');
const A = mkUser('buyer'), B = mkUser('seller'), C = mkUser('seller2'), M = mkUser('moderator');
admin(`insert into public.hochu_admins (user_id) values (${q(M)})`);
const now = o => JSON.parse(admin(`select json_build_object('price', price, 'text', description, 'until', valid_until) from public.offers where id = ${q(o)}`));
const editSql = (o, x) => { const s = now(o); return `select public.gimmi_offer_edit(${q(o)}, ${q(JSON.stringify({ price: s.price, description: s.text, valid_until: s.until, expected_price: s.price, expected_description: s.text, ...x }))}::jsonb)`; };
const edit = (uid, o, x) => { calm(); return run(uid, editSql(o, x)); };
const meta = (uid, o) => json(run(uid, `select public.hochu_trade_v55('meta', jsonb_build_object('ids', jsonb_build_array(${q(o)})))`))[0];
/* Всё, что правка могла бы изменить. */
const trace = o => admin(`select md5(concat_ws('|', (select x::text from public.offers x where x.id = ${q(o)}), (select count(*) from gimmi_market.offer_edits where offer_id = ${q(o)}),
  (select string_agg(x::text, ';') from hochu_trade_private.renewals x where x.offer_id = ${q(o)}), (select count(*) from gimmi_ops_v151.jobs where payload ->> 'offer' = ${q(o)})))`);
const held = (name, o, r, text) => { const before = trace(o), res = r(); check(name + ` — «${text}»`, refused(res, text) && trace(o) === before, res); };

console.log('1. Опечатка: 2 500 вместо 25 000');
{
  const W = wish(A, 'Ищу холодильник для дачи'), O = offer(B, W, 2500, 'Хороший холодильник, привезу сам');
  const seen = json(run(A, `select public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(O)}))`)).version;
  check('до правки у предложения нет отметки об изменении', meta(A, O).edit === null, meta(A, O));
  const r = json(edit(B, O, { price: 25000 })), m = meta(A, O);
  check('продавец исправил цену', r.ok === true && r.changed === true && r.edit?.used === 1 && Number(now(O).price) === 25000, r);
  check('покупатель видит «было → стало» и время', Number(m.edit?.was) === 2500 && Number(m.edit?.now) === 25000 && !!m.edit.price_at, m);
  check('продавец видит, сколько правок сделано', meta(B, O).edit?.used === 1, meta(B, O));
  drain();
  const n = JSON.parse(admin(`select json_build_object('title', title, 'body', body) from public.notifications where recipient_id = ${q(A)} and offer_id = ${q(O)} and title = 'Продавец изменил предложение'`) || 'null');
  check('покупателю пришло уведомление с обеими ценами', /2.500 ₽/.test(n?.body) && /25.000 ₽/.test(n?.body) && /холодильник/.test(n?.body), n);
  calm();
  const old = json(run(A, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(O)}, 'expected', ${q(JSON.stringify(seen))}::jsonb))`));
  check('выбор со старой страницы не проходит: сайт просит проверить новую цену', old.ok === false && old.changed === true && Number(old.version.price) === 25000 && admin(`select count(*) from public.deals where offer_id = ${q(O)}`) === '0', old);
  const again = edit(B, O, { price: 25000 });
  check('повтор той же правки после обрыва — не ошибка и не вторая правка', json(again).changed === false && meta(B, O).edit.used === 1, again);
  const ok = pick(A, O);
  check('по новой цене выбор создаёт сделку на 25 000', ok.ok && admin(`select offer_price from public.deals where offer_id = ${q(O)}`) === '25000.00', ok);
  held('после выбора правка отклонена', O, () => edit(B, O, { price: 26000 }), 'Продавец уже выбран: условия меняются в сделке, с согласия покупателя');
}

console.log('2. Текст, срок и предел в пять правок');
{
  const W = wish(A, 'Ищу кресло для чтения'), O = offer(B, W, 20000, 'Кресло новое, в упаковке'), day = 86400000;
  const until = new Date(Date.now() + 3 * day).toISOString(), renewed = new Date(Date.now() + 5 * day).toISOString();
  const t = json(edit(B, O, { description: 'Условия предложения:\nПолучение товара: Самовывоз\n\nКресло новое, в упаковке' }));
  check('условия и текст меняются без смены цены: строки «было → стало» о цене нет', t.changed === true && meta(A, O).edit.was === undefined && /Самовывоз/.test(now(O).text), [t, meta(A, O)]);
  drain();
  check('об изменении условий покупателю написано иначе', /Цена прежняя, изменились условия/.test(admin(`select body from public.notifications where recipient_id = ${q(A)} and offer_id = ${q(O)} and title = 'Продавец изменил предложение'`)));
  check('срок цены меняется', json(edit(B, O, { valid_until: until })).changed === true && Date.parse(now(O).until) === Date.parse(until), now(O));
  force(`insert into hochu_trade_private.renewals (offer_id, valid_until) values (${q(O)}, ${q(renewed)})`);
  check('после подтверждения прежней цены форма отправляет действующий срок — это не правка', json(edit(B, O, { valid_until: renewed })).changed === false);
  check('срок можно убрать: остаток прежнего подтверждения не мешает', json(edit(B, O, { valid_until: null })).changed === true && meta(A, O).valid_until === null, meta(A, O));
  held('прошедший срок', O, () => edit(B, O, { valid_until: new Date(Date.now() - day).toISOString() }), 'Срок предложения должен быть в будущем, не дальше 90 дней');
  held('цена с тремя знаками', O, () => edit(B, O, { price: '100.123' }), 'Проверь цену: больше нуля, до 1 000 000 000 ₽, не больше двух знаков после запятой');
  held('вместо цены слово', O, () => edit(B, O, { price: 'дорого' }), 'Проверь цену и срок');
  held('пустой текст', O, () => edit(B, O, { description: ' а ' }), 'Описание — от 4 до 2000 символов');
  held('форма открыта до чужой правки (вторая вкладка)', O, () => edit(B, O, { price: 21000, expected_price: 19999 }), 'Предложение уже изменилось. Открой его заново');
  check('четвёртая и пятая правки проходят', json(edit(B, O, { price: 19000 })).ok && json(edit(B, O, { price: 18000 })).edit?.used === 5);
  held('шестая правка', O, () => edit(B, O, { price: 17000 }), 'Предложение можно изменить не больше пяти раз. Договорись о другом в переписке');
}

console.log('3. Кому и когда нельзя');
{
  const W = wish(A, 'Ищу письменный стол'), O = offer(B, W, 9000);
  held('чужое предложение', O, () => edit(C, O, { price: 1 }), 'Предложение недоступно');
  held('покупатель правит предложение продавца', O, () => edit(A, O, { price: 1 }), 'Предложение недоступно');
  const guest = edit(null, O, { price: 1 });
  check('гость функцию вызвать не может', refused(guest, 'permission denied for function gimmi_offer_edit'), guest);
  const direct = run(B, `update public.offers set price = 1 where id = ${q(O)}`);
  check('прямой UPDATE по-прежнему запрещён', refused(direct, 'permission denied for table offers') && Number(now(O).price) === 9000, direct);
  let raw; try { admin(`select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: B, role: 'authenticated' }))}, false); update public.offers set price = 1 where id = ${q(O)}`); raw = 'прошло'; } catch (e) { raw = String(e.stderr); }
  check('правка мимо функции не проходит и под владельцем базы: «Изменение цены доступно только в торгах»', /Изменение цены доступно только в торгах/.test(raw) && Number(now(O).price) === 9000, raw);
  admin(`insert into hochu_workspace_private.floors (offer_id, amount) values (${q(O)}, 8000)`);
  held('цена ниже личного предела', O, () => edit(B, O, { price: 7000 }), 'Цена ниже твоего личного предела');
  force(`update public.requests set status = 'closed' where id = ${q(W)}`);
  held('желание закрыто', O, () => edit(B, O, { price: 9500 }), 'Желание уже не принимает предложения');
  force(`update public.requests set status = 'open' where id = ${q(W)}`);
  check('желание снова открыто — та же правка проходит', json(edit(B, O, { price: 9500 })).changed === true);
  admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(A)}, ${q(B)})`);
  held('покупатель добавил продавца в чёрный список', O, () => edit(B, O, { price: 9400 }), 'Желание уже не принимает предложения');
  admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(A)}`);
  const T = wish(A, 'Ищу стиральную машину'); run(A, `select public.hochu_auction_start_v244(${q(T)}::uuid, 24, 500)`);
  const bid = offer(C, T, 50000);
  held('идут торги', bid, () => edit(C, bid, { price: 51000 }), 'В торгах цену меняет ставка: снизь её в торгах');
}

console.log('4. Проверка текста и одновременные нажатия');
{
  const W = wish(A, 'Ищу велосипед детский'), O = offer(B, W, 5000);
  const before = trace(O), bad = edit(B, O, { description: 'Велосипед и закладка, наркотики в подарок' });
  check('запрещённый текст не проходит и в правке', !bad.ok && /наркот|правил|запрещ/i.test(bad.err) && trace(O) === before, bad);
  const W2 = wish(A, 'Ищу самокат взрослый'), P = offer(B, W2, 7000); calm();
  const [e, s] = await together([B, editSql(P, { price: 7700 })], [A, pickSql(P)]);
  const deal = admin(`select offer_price from public.deals where offer_id = ${q(P)}`), price = Number(now(P).price);
  check('правка и выбор одновременно: сделка — только по цене, которую видел покупатель', (deal === '' && e.ok && price === 7700) || (Number(deal) === price && s.ok), [e, s, deal, price]);
}
done();
