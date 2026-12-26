// ГИММИ 164 (новый аудит, п. 518) · Отзывы продавца с другой площадки: заявка, код, проверка модератором, строка в профиле (Chromium).
//  · переключатель выключен: в профиле ничего нового, файл функции не скачивается;
//  · продавец в своём профиле даёт ссылку и получает код; чужая ссылка не из списка — отказ словами;
//  · модератор без кода подтвердить не может; с кодом вносит год, оценку и число отзывов;
//  · покупатель видит в профиле продавца строку «На Авито с 2019 года: 4,8, 132 отзыва. Проверено …»;
//  · та же строка — в списке предложений и в открытом предложении;
//  · через 90 дней строка исчезает.
// Запуск: STAND_DB=<база> PORT=<порт> node supabase/tests/repute_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8774), ORIGIN = `http://localhost:${PORT}/`, { q } = S;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 900))); };
const M = '#overlay.show #modal', R = M + ' [data-repute]', Q = '[data-repute-queue]';
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/repute-${name}.png` }); };
const flag = on => S.admin(`update gimmi_v156_private.flags set enabled = ${on} where key = 'outside_reviews'`);
const claim = () => S.admin(`select coalesce((select status || '|' || url || '|' || coalesce(rating::text, '') || '|' || coalesce(reviews::text, '') || '|' || coalesce(since_year::text, '') from gimmi_repute.claims), '')`);
const text = (page, sel) => page.evaluate(s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ') || '', sel);
const profile = async (page, id) => { await page.evaluate(x => { closeModal(); showSeller(x); }, id); if (!await until(page, sel => !!document.querySelector(sel), M + ' .public-seller-v234')) throw Error('профиль не открылся: ' + await text(page, '#modal')); };
const start = async (st) => { const page = await st.open(''); page.setDefaultTimeout(20000); await page.waitForFunction(() => !!user && !!profile); await S.settle(page, 8000, 600); return page; };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, seller = S.addUser('rpseller' + n), buyer = S.addUser('rpbuyer' + n), mod = S.addUser('rpmod' + n);
    S.admin(`insert into public.hochu_admins (user_id) values (${q(mod.id)})`);
    const URL = 'https://www.avito.ru/user/abc' + n + '/profile';
    // Профиль продавца открыт, если он что-то предлагал (hochu_seller_reputation_v18): одно предложение по желанию покупателя.
    const wish = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q('Стол ' + n)}, '', 'Мебель', 'Пермь', 3000) returning id`).trim();
    S.admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
    S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(seller.id)}, 2500, 'Новый') returning id`);

    console.log('1. Переключатель выключен');
    const A0 = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller }), a0 = await start(A0);
    await profile(a0, seller.id);
    await S.settle(a0, 1500);
    check('в своём профиле блока нет, файл функции не скачан', !(await a0.$(R)) && !(await a0.evaluate(() => !!window.gimmiRepute)));
    await A0.ctx.close();
    flag(true);

    console.log('2. Продавец подаёт заявку');
    const A = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller }), a = await start(A);
    await profile(a, seller.id);
    await a.waitForSelector(R + ' #reputeUrlV164');
    check('в своём профиле — «Отзывы с другой площадки» и поле ссылки', /Отзывы с другой площадки Есть отзывы на другой площадке\?/.test(await text(a, R)) && /В рейтинг ГИММИ они не входят/.test(await text(a, R)), await text(a, R));
    await shot(a, 'empty-390');
    await a.fill(R + ' #reputeUrlV164', 'https://example.com/my-shop');
    await a.click(R + ' [data-action="repute-claim"]');
    check('ссылка не на площадку из списка — отказ словами, заявки нет', await until(a, () => /Нужна ссылка на твою страницу продавца: Авито, Юла, Озон/.test(document.getElementById('toast')?.innerText || '')) && claim() === '', claim());
    await a.fill(R + ' #reputeUrlV164', URL);
    await a.click(R + ' [data-action="repute-claim"]');
    check('ссылка на Авито принята: показан код и что с ним делать', await until(a, sel => /Вставь этот код на день в описание своей страницы на площадке Авито: ГИММИ-\d{6}/.test(document.querySelector(sel)?.innerText.replace(/\s+/g, ' ') || ''), R) && claim() === `pending|${URL}|||`, [await text(a, R), claim()]);
    const code = S.admin('select code from gimmi_repute.claims');
    const fit = await a.evaluate(sel => { const b = document.querySelector(sel).getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 1; }, R);
    check('блок не шире экрана телефона', fit);
    await shot(a, 'code-390');

    console.log('3. Модератор');
    const Mo = await S.openBrowser(browser, { origin: ORIGIN, startAs: mod, desktop: true }), m = await start(Mo);
    await m.waitForFunction(() => isAdmin === true);
    await m.evaluate(() => navigate('admin'));
    await m.waitForSelector(Q + ' form');
    check('в модерации — заявка: кто, площадка, ссылка; кода продавца на экране нет', (await text(m, Q)).includes(URL) && /Авито/.test(await text(m, Q)) && !(await text(m, Q)).includes(code), await text(m, Q));
    await shot(m, 'queue-1280');
    const fill = async (c) => { await m.fill(Q + ' [name=code]', c); await m.fill(Q + ' [name=since_year]', '2019'); await m.fill(Q + ' [name=rating]', '4,8'); await m.fill(Q + ' [name=reviews]', '132'); await m.click(Q + ' form button.btn'); };
    await fill('ГИММИ-000000');
    check('чужой или выдуманный код — отказ, заявка не подтверждена', await until(m, () => /Код не совпадает/.test(document.getElementById('toast')?.innerText || '')) && claim().startsWith('pending|'), claim());
    await fill(code);
    check('с верным кодом — подтверждено, заявка ушла из очереди', await until(m, sel => !document.querySelector(sel), Q) && claim() === `verified|${URL}|4.8|132|2019`, claim());

    console.log('4. Покупатель');
    const B = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }), b = await start(B);
    await profile(b, seller.id);
    check('в профиле продавца — строка с площадкой, годом, оценкой, числом отзывов и датой проверки', await until(b, sel => /^На Авито с 2019 года: 4,8, 132 отзыва\. Проверено \d+ [а-я]+ Модератор ГИММИ видел страницу/.test(document.querySelector(sel)?.innerText.replace(/\s+/g, ' ') || ''), R), await text(b, R));
    check('ссылки и кода покупателю нет', !(await text(b, R)).includes('avito.ru') && !(await text(b, R)).includes(code));
    await shot(b, 'line-390');
    await b.evaluate(id => { closeModal(); showRequest(id); }, wish);
    const LINE = /На Авито с 2019 года: 4,8, 132 отзыва\. Проверено \d+ [а-я]+/;
    check('в списке предложений у продавца — та же строка, видна целиком (не обрезана)', await until(b, ([sel, re]) => { const x = document.querySelector(sel); return !!x && new RegExp(re).test(x.innerText) && x.scrollWidth <= x.clientWidth + 1 && getComputedStyle(x).whiteSpace === 'normal'; }, [M + ' .g-room-row .g-room-repute', LINE.source]), await text(b, M + ' .g-room-rows'));
    await b.locator(M + ' .g-room-rows').scrollIntoViewIfNeeded();
    await shot(b, 'offers-390');
    await b.click(M + ' .g-room-row');
    check('в открытом предложении — строка один раз и с пометкой «в рейтинг не входит»', await until(b, () => { const x = [...document.querySelectorAll('.g-room-sheet .g-room-repute, .g-room-sheet [data-repute-line]')].filter(n => n.offsetHeight > 0); return x.length === 1 && /132 отзыва\. Проверено \d+ [а-я]+\. В рейтинг ГИММИ не входит\./.test(x[0].innerText); }), await text(b, '.g-room-sheet'));
    await b.locator('.g-room-sheet .g-room-repute').first().scrollIntoViewIfNeeded();
    await shot(b, 'offer-390');
    await profile(a, seller.id);
    check('продавец видит свою строку и срок', await until(a, sel => /На Авито с 2019 года: 4,8, 132 отзыва.*Покупатели видят эту строку до/.test(document.querySelector(sel)?.innerText.replace(/\s+/g, ' ') || ''), R), await text(a, R));
    S.admin(`update gimmi_repute.claims set checked_at = now() - interval '91 days'`);
    await profile(b, seller.id);
    await S.settle(b, 1500);
    check('через 90 дней строки у покупателя нет', !(await b.$(R)));
    check('ошибок страницы нет', !A.pageErrors.length && !B.pageErrors.length && !Mo.pageErrors.length, [A.pageErrors, B.pageErrors, Mo.pageErrors]);
    await A.ctx.close(); await B.ctx.close(); await Mo.ctx.close();
  } catch (e) { check('сценарий без исключений', false, e.stack || e.message); }
  try { flag(false); } catch (e) { console.log('переключатель не возвращён: ' + e.message); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
