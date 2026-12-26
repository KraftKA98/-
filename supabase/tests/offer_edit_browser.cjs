// ГИММИ (новый аудит, п. 455) на закрытом стенде, Chromium: продавец исправляет цену до выбора, покупатель видит «было → стало»,
// выбор со старой страницы просит проверить новую цену, шестая правка не предлагается; 390 и 320, светлая и тёмная тема.
//   STAND_DB=<стенд> STAND_PORT=… node supabase/tests/offer_edit_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 8767), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const M = '.overlay.show #modal';
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 12000 }).then(() => true, () => false);
const text = (page, sel = M) => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' '), sel);
const see = (page, re, sel = M) => until(page, ([s, r]) => new RegExp(r).test((document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ')), [sel, re.source]);
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const enter = async (browser, who, context = {}) => { const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context }), page = await st.open(''); page.setDefaultTimeout(12000); await page.waitForFunction(() => typeof user !== 'undefined' && !!user && typeof window.gimmiOffers === 'object' && offers.length > 0); return { ...st, page }; };
const now = o => JSON.parse(admin(`select json_build_object('price', price, 'text', description, 'until', valid_until) from public.offers where id = ${q(o)}`));
const mine = async page => { await page.evaluate(() => { closeModal(); navigate('activity'); setActivityV34('offers'); }); await page.waitForSelector('.offer-row-v164'); if (!await page.$('.offer-row-v164[aria-expanded="true"]')) await page.click('.offer-row-v164'); };
const editor = async (page, o) => { await page.evaluate(id => { const b = document.createElement('button'); b.dataset.action = 'offer-edit'; b.dataset.offer = id; document.body.append(b); b.click(); b.remove(); }, o); return until(page, () => !!document.querySelector('.overlay.show #offerEditPrice')); };
const save = async page => { calm(); await page.locator(M + ' form[data-action-submit="offer-edit-save"] [type=submit]').click(); };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, A = S.addUser('oe_a' + n), B = S.addUser('oe_b' + n); calm();
    const W = S.runAs(A, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(A.id)}, 'Холодильник для дачи', 'Нужен рабочий', 'Электроника', 'Тюмень', 30000) returning id`);
    const TEXT = 'Условия предложения:\nСостояние товара: Б/у\nПолучение товара: Доставка\nОплата доставки: Фиксированная стоимость\nСтоимость доставки, ₽: 500\nСвоя строка: остаётся\n\nРабочий холодильник, привезу сам';
    const O = S.runAs(B, `insert into public.offers (request_id, seller_id, price, description) values (${q(W)}, ${q(B.id)}, 2500, ${q(TEXT)}) returning id`);
    const bs = await enter(browser, B), as = await enter(browser, A), b = bs.page, a = as.page;

    console.log('Продавец');
    await mine(b);
    check('в «Моих предложениях» есть «Изменить предложение»', await until(b, id => !!document.querySelector(`#activityContent [data-action="offer-edit"][data-offer="${id}"]`), O));
    await b.evaluate(id => openChat(id), O);
    check('и в меню переписки', await until(b, id => !!document.querySelector(`.overlay.show #modal [data-action="offer-edit"][data-offer="${id}"]`), O));
    await editor(b, O);
    const f = await b.evaluate(() => { const e = document.querySelector('.overlay.show #modal form').elements; return [e.price.value, e.description.value, e.offer_condition.value, e.offer_delivery.value, e.offer_shipping.value, e.offer_shipping_cost.value]; });
    check('в форме — действующие цена, описание и условия', f.join('|') === '2500|Рабочий холодильник, привезу сам|Б/у|Доставка|Фиксированная стоимость|500', f);
    await shot(b, 'edit-390');
    await b.fill('#offerEditPrice', '25000');
    await b.locator(M + ' .terms-fold-v87 > summary').click();
    await b.fill(M + ' [name=offer_shipping_cost]', '700');
    await save(b);
    check('правка сохранена, окно закрыто', await until(b, () => /Предложение изменено/.test(document.getElementById('toast')?.innerText || '')), await text(b));
    const after = now(O);
    check('в базе новая цена и доставка; чужая строка условий и описание на месте', Number(after.price) === 25000 && after.text === TEXT.replace('₽: 500', '₽: 700'), after);
    await mine(b);
    check('у продавца — «Цена изменена: 2 500 → 25 000 ₽»', await see(b, /Цена изменена: 2.500 → 25.000 ₽, (только что|\d+ мин назад)/, '#activityContent'), await text(b, '#activityContent'));

    console.log('Покупатель');
    await a.evaluate(id => refreshAll().then(() => showRequest(id)), W);
    await S.showOffer(a, O);
    check('в листе предложения — «Цена изменена: было → стало», рост выделен', await until(a, () => { const p = document.querySelector('.overlay.show .g-room-face [data-price-changed]'); return !!p && p.classList.contains('expired-v55') && /2.500 → 25.000 ₽/.test(p.innerText); }), await text(a));
    await shot(a, 'buyer-390');
    /* Покупатель открыл сводку выбора, продавец в это время поправил цену. */
    await a.evaluate(id => selectOffer(id), O);
    check('открыта сводка перед выбором', await see(a, /25.000/), await text(a));
    await S.settle(a, 2500);
    const old = await a.evaluate(id => db.rpc('gimi_selection_v122', { p_action: 'terms', p_data: { offer_id: id } }).then(r => r.data.version), O);
    calm(); S.rpc(B, 'gimmi_offer_edit', { p_offer: O, p_data: { price: 26000, description: after.text, valid_until: null, expected_price: 25000, expected_description: after.text } });
    const res = await a.evaluate(([id, v]) => db.rpc('gimi_selection_v122', { p_action: 'select', p_data: { offer_id: id, expected: v } }).then(r => r.data), [O, old]);
    check('выбор по прежней цене не проходит: сайт просит проверить новую', res.ok === false && res.changed === true && Number(res.version.price) === 26000, res);

    console.log('Предел и вид');
    for (const price of [25500, 25400, 25300]) { calm(); S.rpc(B, 'gimmi_offer_edit', { p_offer: O, p_data: { price, description: after.text, valid_until: null, expected_price: now(O).price, expected_description: after.text } }); }
    await b.evaluate(() => refreshAll()); await mine(b);
    check('после пятой правки кнопки нет, есть пояснение', await see(b, /Пять правок сделаны/, '#activityContent') && await b.evaluate(() => !document.querySelector('#activityContent [data-action="offer-edit"]')), await text(b, '#activityContent'));
    await editor(b, O); await b.fill('#offerEditPrice', '20000'); await save(b);
    check('шестая правка отклонена с понятным текстом, цена прежняя', await see(b, /не больше пяти раз/) && Number(now(O).price) === 25300, await text(b));
    check('без ошибок страницы', ![...bs.pageErrors, ...as.pageErrors].length, [bs.pageErrors, as.pageErrors]);
    await bs.ctx.close(); await as.ctx.close();
    admin(`delete from gimmi_market.offer_edits where offer_id = ${q(O)} and n > 1`);
    for (const [width, height, colorScheme] of [[320, 640, 'light'], [390, 844, 'dark'], [1280, 900, 'light']]) {
      const st = await enter(browser, B, { viewport: { width, height }, colorScheme, ...(width < 700 && { isMobile: true, hasTouch: true }) });
      const ready = await editor(st.page, O); await st.page.locator(M + ' .terms-fold-v87 > summary').click();
      const wide = await st.page.evaluate(() => { const m = document.querySelector('.overlay.show #modal'); return m.scrollWidth > m.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1; });
      check(`окно правки ${width} · ${colorScheme}: открыто, ничего не вылезает`, ready && !wide && !st.pageErrors.length, [ready, wide, st.pageErrors]);
      await shot(st.page, `edit-${width}-${colorScheme}`);
      await st.ctx.close();
    }
  } catch (e) { check('прогон без сбоев', false, String(e.stack || e)); }
  await browser.close(); server.close();
  console.log(`\nПравка предложения в браузере: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
