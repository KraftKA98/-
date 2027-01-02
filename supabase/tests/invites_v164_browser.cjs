// ГИММИ 164.3.79 (аудит, пп. 256 и 289): приглашение знакомому продавцу и отзыв о несостоявшейся сделке — на закрытом стенде.
//  · автор желания отправляет ссылку, видит «отправлено / открыто / с ответом»; закрытое окно «Поделиться» в счёт не идёт;
//  · гость по ссылке сразу видит желание с кнопкой «Предложить цену», код из адреса убирается; после предложения — «с ответом»;
//  · продавец отменил сделку — покупателю предложен отзыв с пометкой; в профиле он виден, средняя не меняется.
// Нужна собранная страница (node build.mjs). Запуск: STAND_DB=<база> PORT=8794 node supabase/tests/invites_v164_browser.cjs
const { chromium } = require('playwright');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8794), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 600))); };
const M = '.overlay.show .modal';
const text = (page, sel) => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim(), sel);
const seedWish = (who, title) => { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, 'Нужен новый, с чеком', 'Электроника', 'Екатеринбург', 70000) returning id`).trim(); };
const seedOffer = (who, wish) => S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(who.id)}, 65000, 'Новый, с чеком, гарантия год') returning id`).trim();
/* «Поделиться» телефона: запоминаем, что отправляется; window.testShare = 'cancel' — человек закрыл окно. */
const fakeShare = page => page.addInitScript(() => { window.shared = []; navigator.share = async d => { if (window.testShare === 'cancel') throw new DOMException('закрыто', 'AbortError'); window.shared.push(d); }; });
const open = async (browser, who, path = '', context = {}) => {
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context, cookieChoice: 'analytics' });
  const page = await st.ctx.newPage(); await fakeShare(page);
  await page.goto(ORIGIN + path);
  await page.waitForFunction(() => typeof db !== 'undefined' && !!db && requestsReadyV138, null, { timeout: 30000 });
  return { st, page };
};

(async () => {
  const server = await S.serve(PORT), browser = await chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('iva' + n), seller = S.addUser('ivb' + n), other = S.addUser('ivc' + n);

    console.log('=== Приглашение ===');
    const wish = seedWish(buyer, 'Проектор для дачи ' + n);
    const b = await open(browser, buyer), p = b.page;
    const show = async (page, id) => { await page.evaluate(async id => { await refreshAll(); showRequest(id); }, id); await page.waitForSelector(M, { timeout: 15000 }); };
    await show(p, wish);
    const LINE = M + ' [data-invites-v164]';
    await p.waitForSelector(LINE, { timeout: 15000 });
    check('у своего открытого желания — «Отправить ему ссылку», числа без приглашений не показаны', /Знаешь, кто может это продать\? Отправить ему ссылку$/.test(await text(p, LINE)), await text(p, LINE));
    await p.evaluate(() => { window.testShare = 'cancel'; });
    await p.locator(LINE + ' [data-action="invite-seller-v158"]').click();
    await p.waitForFunction(() => performance.now() > 0 && window.testShare === 'cancel');
    for (let i = 0; i < 40 && !b.st.log.filter(x => x === 'RPC gimmi_invite').length; i++) await new Promise(r => setTimeout(r, 100));
    for (let i = 0; i < 40 && b.st.log.filter(x => x === 'RPC gimmi_invite').length < 2; i++) await new Promise(r => setTimeout(r, 100));
    check('окно «Поделиться» закрыто — приглашение не записано', admin(`select count(*) from gimmi_invites.links where request_id = ${q(wish)}`).trim() === '0');
    await p.evaluate(() => { window.testShare = ''; });
    await p.locator(LINE + ' [data-action="invite-seller-v158"]').click();
    await p.waitForFunction(s => /отправлено: 1 · открыто: 0 · с ответом: 0/.test(document.querySelector(s)?.innerText || ''), LINE, { timeout: 10000 }).catch(() => {});
    check('после отправки: «отправлено: 1 · открыто: 0 · с ответом: 0»', /отправлено: 1 · открыто: 0 · с ответом: 0/.test(await text(p, LINE)), await text(p, LINE));
    const sent = (await p.evaluate(() => window.shared))[0] || {}, url = new URL(sent.url || ORIGIN);
    check('в сообщении — название желания, в адресе — только желание и код', /Проектор для дачи/.test(sent.text) && [...url.searchParams.keys()].join() === 'wish,invite' && /^[a-z0-9]{12}$/.test(url.searchParams.get('invite')), sent);

    const g = await open(browser, null, url.pathname.slice(1) + url.search), gp = g.page;
    const HINT = M + ' [data-invited-v164]';
    await gp.waitForSelector(HINT, { timeout: 20000 }).catch(() => {});
    check('гость по ссылке видит желание и «Предложить цену»', /Тебя позвали ответить/.test(await text(gp, HINT)) && /Проектор для дачи/.test(await text(gp, M)), await text(gp, M));
    check('код приглашения убран из адреса', !/invite=/.test(gp.url()), gp.url());
    for (let i = 0; i < 50 && admin(`select count(opened_at) from gimmi_invites.links where request_id = ${q(wish)}`).trim() !== '1'; i++) await new Promise(r => setTimeout(r, 100));
    check('открытие отмечено, ответа ещё нет', admin(`select count(opened_at) || '/' || count(answered_at) from gimmi_invites.links where request_id = ${q(wish)}`).trim() === '1/0');
    check('источник посещения — «invite»', await gp.evaluate(() => JSON.parse(localStorage.getItem('gimmi_first_visit_v156')).s) === 'invite');
    await gp.locator(HINT + ' [data-action="invited-offer-v164"]').click();
    await gp.waitForSelector('#modal form [name=price]', { timeout: 10000 }); // гость сначала заполняет предложение, вход — при отправке
    await gp.fill('#modal form [name=price]', '2500'); await gp.fill('#modal form textarea[name=description]', 'Сделаю аккуратно и в срок'); await gp.click('#modal form button[type=submit]');
    await gp.waitForSelector('#modal [name=password], #modal input[type=email]', { timeout: 10000 }).catch(() => {});
    check('гостю предложено войти, чтобы ответить', /Вход|Регистрация/.test(await text(gp, M)), await text(gp, M));
    await g.st.ctx.close();

    const s = await open(browser, seller, url.search), sp = s.page;
    await sp.waitForSelector(HINT, { timeout: 20000 });
    seedOffer(seller, wish);
    await sp.evaluate(async id => { gimmiCore.hooks.run('offer:sent', { requestId: id }); }, wish);
    for (let i = 0; i < 50 && admin(`select count(answered_at) from gimmi_invites.links where request_id = ${q(wish)}`).trim() !== '1'; i++) await new Promise(r => setTimeout(r, 100));
    check('после предложения приглашённого продавца — «с ответом», отметка на устройстве убрана', admin(`select count(answered_at) from gimmi_invites.links where request_id = ${q(wish)}`).trim() === '1' && await sp.waitForFunction(() => localStorage.getItem('gimmi_invited_v164') === null, null, { timeout: 5000 }).then(() => true, () => false));
    await p.evaluate(() => { closeModal(); gData.invalidate('views'); window.dispatchEvent(new CustomEvent('gimmi:invited')); });
    await show(p, wish);
    await p.waitForFunction(x => /с ответом: 1/.test(document.querySelector(x)?.innerText || ''), LINE, { timeout: 20000 }).catch(() => {});
    check('автор видит «открыто: 1 · с ответом: 1»', /открыто: 1 · с ответом: 1/.test(await text(p, LINE)), await text(p, LINE));
    check('предложения есть — строка о приглашениях под ними, первый экран не сдвинут', await p.evaluate(() => { const list = document.querySelector('#modal .g-room-list'), line = document.querySelector('#modal [data-invites-v164]'); return !!list && !!(list.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING); }));

    console.log('=== Отзыв о несостоявшейся сделке ===');
    const wish2 = seedWish(buyer, 'Колонка для кухни ' + n), offer2 = seedOffer(seller, wish2);
    const terms = S.rpc(buyer, 'gimi_selection_v122', { p_action: 'terms', p_data: { offer_id: offer2 } });
    const deal = S.rpc(buyer, 'gimi_selection_v122', { p_action: 'select', p_data: { offer_id: offer2, expected: terms.version } }).deal_id;
    const rev = S.rpc(seller, 'hochu_workspace_v25', { p_action: 'deal_get', p_data: { deal_id: deal } }).revision;
    S.rpc(seller, 'hochu_workspace_v25', { p_action: 'deal_step', p_data: { deal_id: deal, step: 'cancel', revision: rev, reason: 'Товар продан другому' } });
    await p.evaluate(async id => { closeModal(); await refreshAll(); openDealFlow(id); }, deal);
    const ASK = M + ' [data-action="review-failed"]';
    await p.waitForSelector(ASK, { timeout: 15000 }).catch(() => {});
    check('продавец отменил — покупателю предложено рассказать об этом', await p.locator(ASK).count() === 1, await text(p, M));
    await p.locator(ASK).click();
    await p.waitForSelector(M + ' [data-review-v158] textarea[required]', { timeout: 10000 });
    check('форма объясняет пометку и просит пояснение', /Сделка не состоялась/.test(await text(p, M)) && /Среднюю оценку он не меняет/.test(await text(p, M)), await text(p, M));
    await p.locator(M + ' .stars-v158 label:has(input[value="1"])').click();
    await p.locator(M + ' [data-review-v158] textarea').fill('Продавец отказался, когда я уже выехал');
    await p.waitForFunction(() => Date.now() - Number(document.querySelector('[data-review-v158]').dataset.opened) > 650);
    await p.locator(M + ' [data-review-v158] [type=submit]').click();
    for (let i = 0; i < 80 && admin(`select count(*) from public.seller_reviews where deal_id = ${q(deal)}`).trim() !== '1'; i++) await new Promise(r => setTimeout(r, 100));
    await p.waitForSelector('#dealFlowPanel .deal-next-v36', { timeout: 15000 }); // новый аудит, п. 460: карточка «сейчас»
    await p.waitForFunction(() => !document.querySelector('[data-action="review-failed"]'), null, { timeout: 15000 }).catch(() => {});
    check('отзыв сохранён, второй раз не предлагается', admin(`select count(*) from public.seller_reviews where deal_id = ${q(deal)}`).trim() === '1' && await p.locator(ASK).count() === 0);

    const o = await open(browser, other), op = o.page;
    await op.evaluate(id => showSeller(id), seller.id);
    await op.waitForSelector(M + ' .trust-review', { timeout: 15000 });
    await op.waitForSelector(M + ' [data-review-extras-v164]', { timeout: 15000 }).catch(() => {});
    const card = await text(op, M + ' .trust-review'), all = await text(op, M);
    check('в профиле отзыв с пометкой, оценки нет', /Сделка не состоялась в среднюю оценку не входит/.test(card) && /Нет оценок/.test(all), card);
    check('рядом — счёт сделок и срывов по вине продавца', /не состоялось: 1 \(по вине продавца: 1\)/.test(all), all.slice(0, 500));
    check('страница не шире экрана телефона', await op.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    for (const [who, st] of [['автор', b.st], ['продавец', s.st], ['посторонний', o.st]]) check('ошибок страницы нет: ' + who, st.pageErrors.length === 0, st.pageErrors);
  } catch (e) { failed++; console.log('FAIL  тест прерван — ' + String(e.message || e).slice(0, 500)); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
