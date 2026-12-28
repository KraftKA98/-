// ГИММИ (новый аудит, пп. 515, 516) на закрытом стенде, Chromium: «Попроси придержать» от просьбы до «Пора решить»
// и «Нужно проверить? Ответь позже» от обещания до строки у автора; 390 и 320, светлая и тёмная тема.
//   STAND_DB=<стенд> STAND_PORT=… node supabase/tests/offer_pact_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 8767), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || process.env.SHOTS || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const M = '.overlay.show #modal', LIST = '#activityContent';
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 15000 }).then(() => true, () => false);
const text = (page, sel = M) => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' '), sel);
const see = (page, re, sel = M) => until(page, ([s, r]) => new RegExp(r).test((document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ')), [sel, re.source]);
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const enter = async (browser, who, context = {}) => { const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context }), page = await st.open(''); page.setDefaultTimeout(15000); await page.waitForFunction(() => typeof user !== 'undefined' && !!user && typeof window.gimmiOffers === 'object' && requests.length > 0); return { ...st, page }; };
const wide = page => page.evaluate(() => { const m = document.querySelector('.overlay.show #modal'); return !!m && m.scrollWidth > m.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1; });
const fresh = async (page, id) => { await page.evaluate(id => { closeModal(); return refreshAll().then(() => showRequest(id)); }, id); };
/* «Мои дела → Предложения», строка раскрыта */
const row = async (page, o) => { await page.evaluate(() => { closeModal(); return refreshAll().then(() => { navigate('activity'); setActivityV34('offers'); }); }); const sel = `.offer-row-v164[data-offer="${o}"]`; await page.waitForSelector(sel); if (await page.getAttribute(sel, 'aria-expanded') !== 'true') await page.click(sel); };
const FACE = '.overlay.show .g-room-face';

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, A = S.addUser('pa_a' + n), B = S.addUser('pa_b' + n), C = S.addUser('pa_c' + n); calm();
    admin(`update public.profiles set display_name = 'Тимур' where id = ${q(B.id)}`);
    const wish = t => S.runAs(A, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(A.id)}, ${q(t)}, 'Нужен рабочий', 'Электроника', 'Тюмень', 30000) returning id`);
    const W = wish('Холодильник для дачи'), W2 = wish('Кофемашина для дома');
    const O = S.runAs(B, `insert into public.offers (request_id, seller_id, price, description) values (${q(W)}, ${q(B.id)}, 25000, 'Рабочий холодильник, привезу сам') returning id`);
    const as = await enter(browser, A), bs = await enter(browser, B), cs = await enter(browser, C), a = as.page, b = bs.page, c = cs.page;
    const held = () => JSON.parse(admin(`select coalesce((select json_build_object('until', until, 'answer', answer, 'extended', extended, 'left', extract(epoch from until - now())) from gimmi_market.holds where offer_id = ${q(O)}), 'null')`));

    console.log('Придержать');
    await fresh(a, W); await S.showOffer(a, O);
    check('у покупателя в листе предложения — «Ещё думаешь? Попроси придержать»', await see(a, /Ещё думаешь\? Попроси придержать/, FACE), await text(a));
    await a.click(FACE + ' [data-hold] > summary');
    check('сказано: договорённость, а не бронь', /договорённость, а не бронь/.test(await text(a, FACE)), await text(a, FACE));
    check('список сроков не закрывается сам', await a.evaluate(() => new Promise(r => { renderTradeOffersV55(); requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r(!!document.querySelector('.overlay.show .g-room-face details[data-hold][open]'))))); })));
    await shot(a, 'hold-ask-390');
    calm(); await a.click(FACE + ' [data-action="hold-ask"]:has-text("До завтра")');
    check('после просьбы — «Ждём ответ продавца»', await see(a, /Ты просишь придержать до завтра, 20:00\. Ждём ответ продавца/, FACE), await text(a, FACE));
    check('в базе — просьба без ответа, не дальше трёх дней', held()?.answer === null && held().left < 3 * 86400, held());
    await row(b, O);
    check('у продавца просьба — в группе «Твой шаг»', await see(b, /Твой шаг · 1 Холодильник для дачи Просит придержать · ответь/, LIST), await text(b, LIST));
    check('и в карточке — «Придержу» и «Не могу»', await until(b, () => ['hold-yes', 'hold-no'].every(x => document.querySelector(`#activityContent [data-action="${x}"]`)?.checkVisibility())), await text(b, LIST));
    await shot(b, 'hold-answer-390');
    calm(); await b.click(LIST + ' [data-action="hold-yes"]');
    check('ответ «Придержу» записан', await see(b, /Ты держишь предложение до завтра, 20:00/, LIST) && held().answer === true, held());
    await fresh(a, W); await S.showOffer(a, O);
    check('покупатель видит, до какого часа держат', await see(a, /Продавец придержит до завтра, 20:00/, FACE), await text(a, FACE));
    /* Аудит 116, п. 710: дороже, пока держишь, — вопрос; согласие снимает обещание, покупатель просит заново */
    const priceOf = () => Number(admin(`select price from public.offers where id = ${q(O)}`)), ASK = 'dialog.g-ask[open]';
    const reprice = async to => { calm(); await b.evaluate(id => gimmiCore.lazy('offer-edit-v164.js', () => window.gimmiOfferEdit).then(() => gimmiOfferEdit.open(id)), O); await b.waitForSelector('#offerEditPrice'); await b.fill('#offerEditPrice', String(to)); await b.click('#modal form[data-action-submit="offer-edit-save"] button[type=submit]'); };
    await reprice(27000);
    check('710: дороже — «обещание снимется»', await see(b, /Поднять цену\? Ты обещал держать предложение до завтра, 20:00 — обещание снимется/, ASK), await text(b, ASK)); await shot(b, 'hold-price-390');
    await b.click(ASK + ' button[value=cancel]');
    check('710: передумал — цена и обещание прежние, форма на месте', await until(b, () => !document.querySelector('dialog.g-ask') && !!document.querySelector('.overlay.show #offerEditPrice')) && priceOf() === 25000 && held()?.answer === true, held());
    await b.click('#modal form[data-action-submit="offer-edit-save"] button[type=submit]'); await b.waitForSelector(ASK); await b.click(ASK + ' button[value=ok]');
    check('710: согласился — цена новая, обещания нет', await until(b, () => !document.querySelector('.overlay.show #offerEditPrice')) && priceOf() === 27000 && held() === null, [priceOf(), held()]);
    await fresh(a, W); await S.showOffer(a, O);
    check('710: у покупателя снова «Попроси придержать»', await see(a, /Ещё думаешь\? Попроси придержать/, FACE), await text(a, FACE));
    await a.click(FACE + ' [data-hold] > summary'); calm(); await a.click(FACE + ' [data-action="hold-ask"]:has-text("До завтра")'); await see(a, /Ждём ответ продавца/, FACE);
    await row(b, O); calm(); await b.click(LIST + ' [data-action="hold-yes"]'); await see(b, /Ты держишь предложение/, LIST);
    await reprice(26000);
    check('710: дешевле — без вопроса, обещание на месте', await until(b, () => !document.querySelector('.overlay.show #offerEditPrice')) && priceOf() === 26000 && held()?.answer === true, held());
    admin(`update gimmi_market.holds set until = now() - interval '1 minute' where offer_id = ${q(O)}; select gimmi_market.hold_tick(); select gimmi_outbox.drain()`);
    check('в назначенный час покупателю пришло «Пора решить»', admin(`select count(*) from public.notifications where recipient_id = ${q(A.id)} and title like 'Пора решить%'`) === '1', admin(`select title from public.notifications where recipient_id = ${q(A.id)}`));
    await fresh(a, W); await S.showOffer(a, O);
    check('в листе — «Выбираю», «Ещё день», «Не подходит»', await until(a, () => ['hold-pick', 'hold-more', 'hold-bad'].every(x => document.querySelector(`.overlay.show .g-room-face [data-action="${x}"]`))), await text(a, FACE));
    await shot(a, 'hold-decide-390');
    calm(); await a.click(FACE + ' [data-action="hold-more"]');
    check('«Ещё день» продлевает один раз', await see(a, /до завтра/, FACE) && held().extended === true && held().left > 82800, held());
    admin(`update gimmi_market.holds set until = now() - interval '1 minute' where offer_id = ${q(O)}`);
    await fresh(a, W); await S.showOffer(a, O);
    check('второй раз «Ещё день» не предлагают', await until(a, () => !!document.querySelector('.overlay.show .g-room-face [data-action="hold-pick"]') && !document.querySelector('.overlay.show .g-room-face [data-action="hold-more"]')), await text(a, FACE));
    await a.click(FACE + ' [data-action="hold-bad"]');
    check('«Не подходит» спрашивает причину', await see(a, /причин/i), await text(a));

    console.log('Отвечу позже');
    await fresh(b, W2);
    check('у продавца на чужом желании — «Нужно проверить? Ответь позже»', await see(b, /Нужно проверить\? Ответь позже/), await text(b));
    check('подсказка стоит сразу под главной кнопкой', await b.evaluate(() => { const x = document.querySelector('#modal [data-promise]'), m = document.querySelector('#modal aside.next-step-v58'); return !!x && !!m && x.getBoundingClientRect().top >= m.getBoundingClientRect().bottom - 1 && x.getBoundingClientRect().top - m.getBoundingClientRect().bottom < 60; }));
    await b.click(M + ' [data-promise] > summary');
    await shot(b, 'promise-390');
    calm(); await b.click(M + ' [data-action="promise-give"]:has-text("Завтра до 12:00")');
    check('обещание дано: срок и «Не нашёл»', await see(b, /Ты обещаешь ответить до завтра, 12:00/) && await until(b, () => !!document.querySelector('#modal [data-action="promise-none"]')), await text(b));
    await fresh(a, W2);
    check('автор видит «Тимур ищет для тебя, ответит до …»', await see(a, /Тимур ищет для тебя, ответит до завтра, 12:00/), await text(a));
    await shot(a, 'promise-author-390');
    admin('select gimmi_outbox.drain()');
    check('и получил уведомление', admin(`select count(*) from public.notifications where recipient_id = ${q(A.id)} and request_id = ${q(W2)}`) === '1', admin(`select title from public.notifications where recipient_id = ${q(A.id)}`));
    await fresh(c, W2);
    check('другой продавец об обещании не знает и может ответить сам', await see(c, /Нужно проверить\? Ответь позже/) && !/Тимур/.test(await text(c)), await text(c));
    calm(); await b.click(M + ' [data-action="promise-none"]');
    check('«Не нашёл» снимает обещание', await until(b, () => !document.querySelector('#modal [data-action="promise-none"]')) && admin(`select result from gimmi_market.promises where request_id = ${q(W2)}`) === 'none', admin(`select result from gimmi_market.promises where request_id = ${q(W2)}`));
    await fresh(a, W2); await S.settle(a, 2500);
    /* Аудит 116, п. 661: вместо пропавшего обещания — тихий итог; имя автор уже видел */
    check('661: у автора — «Тимур проверил — такого варианта нет» и ссылка знакомому', await see(a, /Тимур проверил — такого варианта нет/) && !/ищет для тебя/.test(await text(a)) && await a.locator('#modal [data-promise] [data-action="invite-seller-v158"]').isVisible(), await text(a));
    check('661: в колокольчике одна запись, прежняя погашена', admin(`select string_agg(title || (read_at is not null)::text, ',') from public.notifications where recipient_id = ${q(A.id)} and request_id = ${q(W2)}`) === 'Продавец проверил: не нашёлtrue', '');
    await a.evaluate(() => document.querySelector('#modal [data-promise]').scrollIntoView({ block: 'center' })); await shot(a, 'promise-none-390');

    console.log('Торги без ставок (п. 658)');
    const T = wish('Насос для колодца'), T2 = wish('Кактус в горшке'), stage = id => admin(`select (ends_at <= clock_timestamp())::text from hochu_auction_private.auctions where request_id = ${q(id)}`);
    await fresh(a, T); await a.waitForSelector('#modal .more-v72 [data-on-click^="openAuctionSetup"]', { state: 'attached' }); await a.click('#modal .more-v72 > summary'); await a.click('#modal .more-v72 [data-on-click^="openAuctionSetup"]'); // п. 750
    check('658: в окне включения сказано про «один раз»', await see(a, /Торги запускаются один раз; после них новые предложения не принимаются/), await text(a)); await shot(a, 'auction-setup-390');
    for (const id of [T, T2]) S.runAs(A, `select public.hochu_auction_start_v244(${q(id)}, 24, 100)`);
    calm(); S.runAs(B, `insert into public.offers (request_id, seller_id, price, description) values (${q(T2)}, ${q(B.id)}, 20000, 'Отдам кактус с горшком') returning id`);
    const finish = async id => { await fresh(a, id); await a.waitForSelector('#modal [data-auction-finish-v42]'); calm(); await a.click('#modal [data-auction-finish-v42]'); await a.waitForSelector(ASK); };
    await finish(T);
    check('658: ставок нет — вопрос о последствиях, главная кнопка «Оставить торги»', /Ставок пока нет\. Если завершить, предложений к этому желанию больше не будет — понадобится новое/.test(await text(a, ASK)) && await a.evaluate(() => { const [x, y] = document.querySelectorAll('dialog.g-ask button'); return x.textContent === 'Оставить торги' && !x.classList.contains('ghost') && document.activeElement === x && y.textContent === 'Завершить' && y.classList.contains('ghost'); }), await text(a, ASK)); await shot(a, 'auction-empty-390');
    await a.keyboard.press('Escape'); await until(a, () => !document.querySelector('dialog.g-ask'));
    check('658: Esc и «Оставить торги» ничего не завершают', stage(T) === 'false', stage(T));
    await a.click('#modal [data-auction-finish-v42]'); await a.waitForSelector(ASK); await a.click(ASK + ' button[value=ok]');
    check('658: завершил — «Ставок не было», выбирать продавца не зовём', await see(a, /Торги завершены\. Ставок не было/, 'body') && stage(T) === 'true' && !/Можно выбрать продавца/.test(await text(a, 'body')), await text(a, 'body'));
    await fresh(a, T); await see(a, /Новые предложения к этому желанию уже не придут/);
    check('658: кнопки «Смотреть предложения» нет', await until(a, () => ![...document.querySelectorAll('#modal button')].some(x => /Смотреть предложения/.test(x.textContent) && x.checkVisibility())), await text(a)); await shot(a, 'auction-over-390');
    await finish(T2);
    check('658: ставка есть — прежний вопрос', /полученные предложения сохранятся.*можно выбрать продавца/.test(await text(a, ASK)), await text(a, ASK)); await a.click(ASK + ' button[value=ok]');
    check('658: и прежний ответ', await see(a, /Торги завершены\. Можно выбрать продавца/, 'body') && stage(T2) === 'true', stage(T2));
    await fresh(c, T); await see(c, /Новые предложения не принимаются/); await S.settle(c, 2500);
    check('658: продавцу «Ответь позже» не предлагают', !/Ответь позже/.test(await text(c)), await text(c));
    check('без ошибок страницы', ![...as.pageErrors, ...bs.pageErrors, ...cs.pageErrors].length, [as.pageErrors, bs.pageErrors, cs.pageErrors]);
    for (const s of [as, bs, cs]) await s.ctx.close();

    console.log('Вид');
    admin(`delete from gimmi_market.holds; delete from gimmi_market.promises`);
    for (const [width, height, colorScheme] of [[320, 640, 'light'], [390, 844, 'dark'], [1280, 900, 'light']]) {
      const context = { viewport: { width, height }, colorScheme, ...(width < 700 && { isMobile: true, hasTouch: true }) }, bad = [];
      const x = await enter(browser, A, context);
      await fresh(x.page, W); await S.showOffer(x.page, O); await see(x.page, /Попроси придержать/, FACE);
      await x.page.click(FACE + ' [data-hold] > summary');
      if (await wide(x.page)) bad.push('придержать');
      await shot(x.page, `hold-${width}-${colorScheme}`);
      const y = await enter(browser, C, context);
      await fresh(y.page, W2); await see(y.page, /Ответь позже/); await y.page.click(M + ' [data-promise] > summary');
      if (await wide(y.page)) bad.push('отвечу позже');
      await shot(y.page, `promise-${width}-${colorScheme}`);
      check(`${width} · ${colorScheme}: ничего не вылезает, ошибок нет`, !bad.length && !x.pageErrors.length && !y.pageErrors.length, [bad, x.pageErrors, y.pageErrors]);
      await x.ctx.close(); await y.ctx.close();
    }
  } catch (e) { check('прогон без сбоев', false, String(e.stack || e)); }
  await browser.close(); server.close();
  console.log(`\nДоговорённости до выбора: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
