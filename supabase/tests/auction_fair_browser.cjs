// ГИММИ (новый аудит, п. 568) на закрытом стенде, Chromium: ложная ставка не срывает торги.
//  · покупатель видит подсказку, отклоняет ставку 1 ₽ с причиной «Цена похожа на ошибку» — лучшая цена возвращается,
//    в панели торгов появляется история снятых ставок;
//  · продавец перед слишком низкой ценой получает вопрос «Точно 1 ₽ за всё?»; «Исправить цену» ничего не отправляет;
//  · продавец отзывает ошибочную ставку кнопкой в панели торгов.
// Запуск: STAND_DB=<стенд> PORT=<порт> node supabase/tests/auction_fair_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 12101), ORIGIN = `http://localhost:${PORT}/`;
const SHOTS = process.argv[2] || process.env.SHOTS || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const panelText = page => page.evaluate(() => document.querySelector('.overlay.show [data-auction-panel]')?.innerText.replace(/\s+/g, ' ') || '');
const wish = (buyer, title, budget) => { calm(); return S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q(title)}, 'Доставка до двери', 'Электроника', 'Екатеринбург', ${budget}) returning id`); };
const bid = (seller, w, price) => { calm(); return S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(w)}, ${q(seller.id)}, ${price}, 'Новый, в упаковке, привезу') returning id`); };
const best = w => Number(JSON.parse(admin(`select hochu_auction_private.feed(array[${q(w)}]::uuid[])`))[0]?.best_price);
const openWish = async (page, w) => { await page.evaluate(id => { showRequest(id); }, w); return until(page, () => /Лучшая цена|Ставок пока нет/.test(document.querySelector('.overlay.show [data-auction-panel]')?.innerText || '')); };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('af_b' + n), s1 = S.addUser('af_s' + n), s2 = S.addUser('af_t' + n), joker = S.addUser('af_j' + n), s4 = S.addUser('af_u' + n);
    admin(`update auth.users set created_at = now() - interval '90 days' where id in (${[buyer, s1, s2, joker, s4].map(u => q(u.id)).join(',')})`);
    const W = wish(buyer, 'Ноутбук для работы 16 ГБ', 60000);
    S.rpc(buyer, 'hochu_auction_start_v244', { p_request_id: W, p_hours: 24, p_min_step: 500 });
    bid(s1, W, 55000); bid(s2, W, 54000); const J = bid(joker, W, 1);
    check('(посев) ставки 55 000, 54 000 и 1 ₽: лучшая цена 1 ₽', best(W) === 1, best(W));

    /* ── Покупатель (телефон): подсказка, отклонение ложной ставки, история ── */
    const bs = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }), bp = await bs.open('');
    bp.setDefaultTimeout(12000);
    await bp.waitForFunction(() => !!user && !!profile);
    check('покупатель: панель торгов открылась', await openWish(bp, W));
    check('покупатель: есть подсказка, как снять ложную ставку', await until(bp, () => /Нажми «Отклонить с причиной»/.test(document.querySelector('.overlay.show [data-fair-hint]')?.textContent || '')), await panelText(bp));
    await shot(bp, 'fair-buyer-before');
    await bp.evaluate(id => openOfferFeedbackV55(id), J);
    await bp.waitForSelector('.overlay.show select[name=reason]');
    check('в причинах отказа есть «Цена похожа на ошибку»', await bp.evaluate(() => [...document.querySelectorAll('.overlay.show select[name=reason] option')].some(o => o.value === 'mistake' && o.textContent === 'Цена похожа на ошибку')));
    await bp.selectOption('.overlay.show select[name=reason]', 'mistake');
    await bp.fill('.overlay.show textarea[name=note]', 'Такой цены не бывает');
    await bp.click('.overlay.show form button[type=submit]');
    check('покупатель: после отклонения лучшая цена — 54 000 ₽', await until(bp, () => /Лучшая цена: 54\s000 ₽/.test(document.querySelector('.overlay.show [data-auction-panel]')?.innerText || '')) && best(W) === 54000, [await panelText(bp), best(W)]);
    check('покупатель: в панели история — «покупатель отклонил ставку 1 ₽: Цена похожа на ошибку»', await until(bp, () => /Снятые ставки · 1/.test(document.querySelector('.overlay.show [data-fair-marks]')?.textContent || '') && /покупатель отклонил ставку 1 ₽: Цена похожа на ошибку \(«Такой цены не бывает»\)/.test(document.querySelector('.overlay.show [data-fair-marks]').textContent)), await panelText(bp));
    await bp.evaluate(() => { const d = document.querySelector('.overlay.show [data-fair-marks]'); d.open = true; d.scrollIntoView({ block: 'center' }); });
    await shot(bp, 'fair-buyer-after');

    /* ── Автор снятой ставки видит, что она не участвует ── */
    const js = await S.openBrowser(browser, { origin: ORIGIN, startAs: joker }), jp = await js.open('');
    await jp.waitForFunction(() => !!user && !!profile);
    await openWish(jp, W);
    check('автор снятой ставки: «Покупатель отклонил твою ставку — в торгах она не участвует»', await until(jp, () => /Покупатель отклонил твою ставку/.test(document.querySelector('.overlay.show [data-fair-own]')?.textContent || '')), await panelText(jp));
    await js.ctx.close();

    /* ── Новый продавец (компьютер): вопрос о слишком низкой цене, честная ставка, отзыв ошибочной ── */
    const ss = await S.openBrowser(browser, { origin: ORIGIN, startAs: s4, desktop: true }), sp = await ss.open('');
    sp.setDefaultTimeout(12000);
    await sp.waitForFunction(() => !!user && !!profile);
    await openWish(sp, W);
    check('продавец: историю снятых ставок видит без комментария покупателя', await until(sp, () => /покупатель отклонил ставку 1 ₽: Цена похожа на ошибку$/.test((document.querySelector('.overlay.show [data-fair-marks] li')?.textContent || '').trim())), await panelText(sp));
    calm();
    await sp.evaluate(id => openOffer(id), W);
    await sp.waitForSelector('.overlay.show form [name=price]');
    await until(sp, () => document.querySelector('.overlay.show form')?.dataset.fairGuard === '1');
    await sp.fill('.overlay.show form [name=price]', '5');
    await sp.fill('.overlay.show form [name=description]', 'Новый ноутбук, гарантия год');
    await sp.click('.overlay.show form button[type=submit]');
    const asked = await sp.waitForSelector('dialog.g-ask', { timeout: 8000 }).then(() => true, () => false);
    check('продавец: перед ценой 5 ₽ — вопрос «Точно 5 ₽ за всё?» с лучшей ценой', asked && await sp.evaluate(() => /Точно 5 ₽ за всё\?/.test(document.querySelector('dialog.g-ask h3').textContent) && /Лучшая цена сейчас — 54\s000 ₽/.test(document.querySelector('dialog.g-ask p').textContent)), asked);
    await shot(sp, 'fair-ask-desktop');
    await sp.click('dialog.g-ask button[value="cancel"]');
    await until(sp, () => !document.querySelector('dialog.g-ask') && document.activeElement?.name === 'price');
    check('«Исправить цену»: предложение не отправлено, форма на месте', admin(`select count(*) from public.offers where request_id = ${q(W)} and seller_id = ${q(s4.id)}`) === '0' && await sp.evaluate(() => !!document.querySelector('.overlay.show form [name=price]')));
    await sp.fill('.overlay.show form [name=price]', '53500');
    await sp.click('.overlay.show form button[type=submit]');
    check('честная ставка 53 500 отправлена без вопроса', await until(sp, () => !document.querySelector('dialog.g-ask') && !document.querySelector('.overlay.show form [name=price]'), null, 20000) && admin(`select price from public.offers where request_id = ${q(W)} and seller_id = ${q(s4.id)}`) === '53500.00', admin(`select price from public.offers where request_id = ${q(W)} and seller_id = ${q(s4.id)}`));

    /* Аудит 116, п. 660: пока человек думал, цену снизили — отказ не прячется, форма показывает новую лучшую и подставляет допустимую. */
    const W2 = wish(buyer, 'Монитор для работы 27', 60000); S.rpc(buyer, 'hochu_auction_start_v244', { p_request_id: W2, p_hours: 24, p_min_step: 500 }); bid(s1, W2, 55000);
    const lower = (who, w, price, was) => { calm(); return S.rpc(who, 'hochu_auction_lower_v244', { p_offer_id: admin(`select id from public.offers where request_id = ${q(w)} and seller_id = ${q(who.id)}`), p_price: price, p_expected_price: was }); };
    calm(); // обновление, начатое предыдущей отправкой, могло уйти до создания W2 — просим ещё, пока желание не придёт
    for (let n = 0; n < 10 && !await sp.evaluate(async id => { if (!requests.some(r => r.id === id)) await refreshAll(); return requests.some(r => r.id === id); }, W2); n++); // не waitForFunction: async-условие он проверяет один раз
    await sp.evaluate(id => openOffer(id), W2); await until(sp, () => document.querySelector('.overlay.show form')?.dataset.fairGuard === '1');
    await sp.fill('.overlay.show form [name=price]', '54500'); await sp.fill('.overlay.show form [name=description]', 'Новый монитор, гарантия год'); bid(s2, W2, 54000);
    await sp.click('.overlay.show form button[type=submit]');
    const late = await until(sp, () => document.querySelector('.overlay.show form [name=price]')?.value === '53500') && await sp.evaluate(() => ({ now: document.querySelector('.overlay.show [data-auction-form]').innerText, say: document.querySelector('.overlay.show [data-submit-feedback-v52]').innerText }));
    check('первая ставка опоздала: в форме новая лучшая 54 000 ₽ и допустимая 53 500, двойных точек нет', /Лучшая цена: 54\s000 ₽/.test(late.now) && /не выше/.test(late.say) && !/\.\./.test(late.say), late);
    await sp.click('.overlay.show form button[type=submit]');
    check('повтор с подставленной ценой принят', await until(sp, () => !document.querySelector('.overlay.show form [name=price]'), null, 20000) && best(W2) === 53500, best(W2));
    const O2 = admin(`select id from public.offers where request_id = ${q(W2)} and seller_id = ${q(s4.id)}`);
    await sp.evaluate(() => refreshAll()); await until(sp, id => offers.some(o => o.id === id), O2); await sp.evaluate(id => openAuctionBid(id), O2); await sp.waitForSelector('#auctionBidForm [name=price]');
    lower(s2, W2, 52000, 54000); await sp.click('#auctionBidForm button[type=submit]');
    const moved = await until(sp, () => document.querySelector('#auctionBidForm [name=price]')?.value === '51500') && await sp.evaluate(() => document.getElementById('modal').innerText.replace(/\s+/g, ' '));
    check('снижение опоздало: «Лучшая цена уже 52 000 ₽. Подставили 51 500 ₽ — проверь и подтверди»', /Лучшая цена: 52 000 ₽/.test(moved) && /Лучшая цена уже 52 000 ₽\. Подставили 51 500 ₽ — проверь и подтверди\./.test(moved) && best(W2) === 52000, moved);
    await shot(sp, '660-bid-desktop');
    await sp.click('#auctionBidForm button[type=submit]');
    check('подтвердил — ставка 51 500 принята', await until(sp, () => !document.querySelector('#auctionBidForm'), null, 20000) && best(W2) === 51500, best(W2));

    /* Опечатка при снижении: вопрос → «Да, цена верная» → ставка 3 ₽ → «Отозвать ставку». */
    const O4 = admin(`select id from public.offers where request_id = ${q(W)} and seller_id = ${q(s4.id)}`);
    await sp.evaluate(() => closeModal());
    await sp.evaluate(() => refreshAll());
    await until(sp, id => offers.some(o => o.id === id), O4);
    await sp.evaluate(id => openAuctionBid(id), O4);
    await sp.waitForSelector('#auctionBidForm [name=price]');
    await until(sp, () => document.querySelector('#auctionBidForm')?.dataset.fairGuard === '1');
    await sp.fill('#auctionBidForm [name=price]', '3');
    await sp.click('#auctionBidForm button[type=submit]');
    await sp.waitForSelector('dialog.g-ask');
    await sp.click('dialog.g-ask button[value="ok"]');
    check('после «Да, цена верная» ставка 3 ₽ принята', await until(sp, () => !document.querySelector('#auctionBidForm'), null, 20000) && admin(`select price from public.offers where id = ${q(O4)}`) === '3.00', admin(`select price from public.offers where id = ${q(O4)}`));
    check('продавец: в панели торгов появилась кнопка «Отозвать ставку»', await until(sp, () => !!document.querySelector('.overlay.show [data-auction-panel] [data-action="auction-withdraw"]'), null, 20000), await panelText(sp));
    await sp.evaluate(() => document.querySelector('.overlay.show [data-action="auction-withdraw"]').scrollIntoView({ block: 'center' }));
    await shot(sp, 'fair-withdraw-desktop');
    await sp.click('.overlay.show [data-action="auction-withdraw"]');
    await sp.waitForSelector('dialog.g-ask');
    check('вопрос перед отзывом называет сумму', await sp.evaluate(() => /Отозвать ставку 3 ₽\?/.test(document.querySelector('dialog.g-ask h3').textContent)));
    await sp.click('dialog.g-ask button[value="ok"]');
    check('ставка отозвана: цена вернулась к 53 500, в истории — «ты отозвал ставку 3 ₽»', await until(sp, () => /ты отозвал ставку 3 ₽/.test(document.querySelector('.overlay.show [data-fair-marks]')?.textContent || '') && !document.querySelector('.overlay.show [data-action="auction-withdraw"]'), null, 20000) && admin(`select price from public.offers where id = ${q(O4)}`) === '53500.00', [await panelText(sp), admin(`select price from public.offers where id = ${q(O4)}`)]);
    check('лучшая цена торгов — 53 500 ₽', best(W) === 53500, best(W));
    const wrong = [...bs.errors, ...bs.pageErrors, ...ss.errors, ...ss.pageErrors].filter(e => !/22023 Цена должна быть не выше/.test(e)); // два отказа опоздавшим ставкам — намеренные
    check('ошибок на страницах нет', !wrong.length, wrong);
    await bs.ctx.close(); await ss.ctx.close();

    /* ── Снимки панели: 390 и 1280, светлая и тёмная тема ── */
    for (const width of [390, 1280]) for (const scheme of ['light', 'dark']) {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer, desktop: width > 600, context: width > 600 ? { viewport: { width, height: 900 }, colorScheme: scheme } : { colorScheme: scheme } });
      const page = await st.open('');
      await page.waitForFunction(() => !!user && !!profile);
      await openWish(page, W);
      check(`${width} · ${scheme}: история и подсказка не выходят за панель`, await until(page, () => !!document.querySelector('.overlay.show [data-fair-marks]')) && await page.evaluate(() => {
        const d = document.querySelector('.overlay.show [data-fair-marks]'); d.open = true;
        const p = document.querySelector('.overlay.show [data-auction-panel]').getBoundingClientRect();
        return [...document.querySelectorAll('.overlay.show [data-fair] > *')].every(x => { const r = x.getBoundingClientRect(); return r.left >= p.left - 1 && r.right <= p.right + 1; });
      }));
      await page.evaluate(() => document.querySelector('.overlay.show [data-fair]').scrollIntoView({ block: 'center' }));
      await shot(page, `fair-panel-${width}-${scheme}`);
      check(`${width} · ${scheme}: ошибок нет`, !st.errors.length && !st.pageErrors.length, [...st.errors, ...st.pageErrors]);
      await st.ctx.close();
    }
  } catch (e) { failed++; console.log('FAIL  исключение — ' + (e.stack || e.message).slice(0, 900)); }
  finally { await browser.close(); server.close(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
