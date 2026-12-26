// Новый аудит, п. 456: согласованная скидка попадает в сделку, условия, передачу и чек одной суммой.
//   STAND_DB=<стенд> node supabase/tests/deal_price_test.mjs
import { q, admin, run, mkUser, tally, json, force, drain, elder, wish, offer, pick, dealOf, growth, deal } from './deal_lib.mjs';
const { check, done } = tally('deal_price');
const A = mkUser('buyer'), S = mkUser('seller'), M = mkUser('moderator'), X = mkUser('outsider');
elder(A, S, X); admin(`insert into public.hochu_admins (user_id) values (${q(M)})`);
const terms = d => json(run(A, `select public.gimi_deal_terms_v122('get', jsonb_build_object('deal_id', ${q(d)}))`));
const handover = d => json(run(A, `select public.hochu_trade_v55('handover', jsonb_build_object('deal_id', ${q(d)}))`));
const context = d => json(growth(A, 'deal_context', { deal_id: d }));
const sums = d => [admin(`select offer_price::numeric::int from public.deals where id = ${q(d)}`), admin(`select price::int from hochu_growth_private.receipts where deal_id = ${q(d)}`), terms(d).price, handover(d).price, context(d).receipt?.price].map(Number);
const was = d => [terms(d).was, handover(d).was, context(d).was].map(x => (x == null ? null : Number(x)));
const same = (d, n) => sums(d).every(x => x === n);
/* Скидка тем же путём, что на сайте: продавец предложил, обе стороны согласились. */
const discount = (o, price) => {
  const made = growth(S, 'discount_create', { offer_id: o, price });
  const id = admin(`select id from hochu_growth_private.quotes where offer_id = ${q(o)} order by created_at desc limit 1`);
  const sides = [growth(A, 'quote_accept', { quote_id: id }), growth(S, 'quote_accept', { quote_id: id })];
  return { id, made, sides };
};

console.log('1. Скидка → согласие → выбор');
{
  const w = wish(A, 'Ищу кофемашину'), o = offer(S, w, 52990), k = discount(o, 45000);
  const r = growth(A, 'quote_select', { quote_id: k.id }), d = dealOf(o);
  check('выбор согласованного варианта прошёл', r.ok && !!d, [k, r]);
  check('сделка, чек, условия, передача, архив — 45 000 ₽', same(d, 45000), sums(d));
  check('рядом прежняя цена 52 990 ₽', was(d).every(x => x === 52990), was(d));
  check('само предложение не изменилось', admin(`select price::int from public.offers where id = ${q(o)}`) === '52990');
}
console.log('2. Обычный выбор и истёкшая скидка');
{
  const w = wish(A, 'Ищу блендер погружной'), o = offer(S, w, 8000); discount(o, 7000);
  check('(посев) обычный выбор', pick(A, o).ok); const d = dealOf(o);
  check('обычный выбор — цена предложения, прежней цены нет', same(d, 8000) && was(d).every(x => x === null), [sums(d), was(d)]);
  const w2 = wish(A, 'Ищу миксер кухонный'), o2 = offer(S, w2, 9000), k2 = discount(o2, 7500);
  force(`update hochu_growth_private.quotes set expires_at = now() - interval '1 minute' where id = ${q(k2.id)}`);
  const r = growth(A, 'quote_select', { quote_id: k2.id });
  check('истёкший вариант не выбрать, сделки нет', !r.ok && r.err === 'Условия устарели. Запроси новое предложение' && !dealOf(o2), r);
  pick(A, o2); check('обычный выбор после него — цена предложения', same(dealOf(o2), 9000), sums(dealOf(o2)));
}
console.log('3. Цена за единицу в условиях');
{
  const text = (rate, n) => `Условия предложения:\nЕдиница цены: за штуку\nЦена за единицу, ₽: ${rate}\nКоличество единиц: ${n}\nПолучение товара: Самовывоз\n\nНовые, в плёнке`;
  const many = (title, n, was, price) => {
    const w = wish(A, title); force(`update public.requests set quantity = ${n} where id = ${q(w)}`);
    const o = offer(S, w, was, text(was / n, n)), k = discount(o, price), r = growth(A, 'quote_select', { quote_id: k.id });
    if (!r.ok) console.log(r, k); return dealOf(o);
  };
  const d = many('Ищу стулья обеденные', 4, 20000, 18000);
  check('ставка пересчитана: 4 × 4 500 = 18 000, без предупреждений', terms(d).unit?.rate_kop === 450000 && !terms(d).unit.error && same(d, 18000), terms(d).unit);
  check('остальные условия и текст на месте', /Получение товара: Самовывоз/.test(terms(d).description) && /Новые, в плёнке$/.test(terms(d).description), terms(d).description);
  const e = many('Ищу табуреты', 3, 9000, 8000);
  check('не делится нацело: общая сумма словами, без ошибки в условиях', same(e, 8000) && !terms(e).unit.error && /Согласована общая сумма: 8000 ₽\. Штук: 3$/.test(terms(e).description) && !/Цена за единицу/.test(terms(e).description), [terms(e).unit, terms(e).description]);
}
{
  const f = (text, was, price) => admin(`select gimmi_market.agreed_terms(${q(text)}, ${was}, ${price})`);
  const hour = h => `Условия предложения:\nЕдиница цены: за час\nЦена за единицу, ₽: 2000${h ? '\nСогласовано часов: ' + h : ''}\n\nМастер`;
  check('час без согласованных часов: ставка равна новой цене', /Цена за единицу, ₽: 1500/.test(f(hour(''), 2000, 1500)));
  check('часы: 2,5 ч × 1 600 = 4 000', /Цена за единицу, ₽: 1600\nСогласовано часов: 2\.5/.test(f(hour('2.5'), 5000, 4000)), f(hour('2.5'), 5000, 4000));
  const kit = 'Условия предложения:\nЕдиница цены: за комплект\nЦена за единицу, ₽: 5000\nКоличество единиц: 3\nСостав комплекта: чашка и блюдце';
  check('комплект не делится: состав сохранён', /Комплектов: 3\. Состав комплекта: чашка и блюдце$/.test(f(kit, 15000, 10000)), f(kit, 15000, 10000));
  check('за всю работу и обычный текст не меняются', f('Условия предложения:\nЕдиница цены: за всю работу', 5000, 4000) === 'Условия предложения:\nЕдиница цены: за всю работу' && f('Просто текст', 5000, 4000) === 'Просто текст');
}
console.log('4. Изменение условий и сверка');
{
  const w = wish(A, 'Ищу ноутбук'), o = offer(S, w, 60000), k = discount(o, 55000); growth(A, 'quote_select', { quote_id: k.id }); const d = dealOf(o);
  check('ежедневная сверка: расхождений нет', admin('select gimmi_market.deal_price_check()') === '0', admin('select count(*) from gimmi_market.deal_price_gaps()'));
  force(`update public.deals set offer_price = 60000, selected_at = now() - interval '40 days' where id = ${q(d)}`);
  const before = admin(`select md5(d::text) from public.deals d where id = ${q(d)}`), notes = () => admin(`select string_agg(title, '|' order by created_at) from public.notifications where recipient_id = ${q(M)} and title ~ 'чек'`);
  check('прежняя сделка с расхождением найдена, модератору — одно уведомление', admin('select gimmi_market.deal_price_check()') === '1' && notes() === 'Прежние сделки с другой ценой в чеке', notes());
  admin('select gimmi_market.deal_price_check()');
  check('второй раз о прежних не напоминаем', notes() === 'Прежние сделки с другой ценой в чеке', notes());
  check('сама сделка не изменилась', admin(`select md5(d::text) from public.deals d where id = ${q(d)}`) === before);
  force(`update public.deals set selected_at = now() where id = ${q(d)}`); admin('select gimmi_market.deal_price_check()');
  check('новое расхождение — отдельное уведомление', /Цена сделки не равна цене чека/.test(notes()), notes());
  const list = json(growth(M, 'case_queue', { status: 'open' }));
  check('модератор видит список: обе суммы', list.price_gaps?.length === 1 && Number(list.price_gaps[0].deal_price) === 60000 && Number(list.price_gaps[0].receipt_price) === 55000, list);
  const no = growth(X, 'case_queue', { status: 'open' });
  check('остальным список закрыт', !no.ok && no.err === 'Доступ только модератору', no);
  check('задача в диспетчере включена', admin(`select enabled || ':' || every from gimmi_ops_v151.tasks where name = 'gimmi-deal-prices'`) === 'true:1 day');
}
{
  const { d } = deal(A, S, 'Ищу монитор', { price: 12000 });
  json(run(S, `select public.gimi_deal_terms_v122('get', jsonb_build_object('deal_id', ${q(d)}))`));
  check('во всех новых сделках стенда цена сделки равна цене чека', same(d, 12000) && admin(`select count(*) from public.deals d join hochu_growth_private.receipts r on r.deal_id = d.id where d.selected_at > now() - interval '1 hour' and d.offer_price <> r.price`) === '1', 'одна испорчена выше намеренно');
}
drain(); done();
