// ГИММИ 164 (новый аудит, п. 520) · «Беру постоянно»: после выбора продавца такое же желание появляется снова (Chromium).
//  · переключатель выключен: кнопок и меток нет, файл функции не скачивается;
//  · автор включает «Беру постоянно» на странице своего желания; в каталоге и у гостя — метка «Берёт постоянно»;
//  · после выбора продавца сайт сам публикует такое же желание; на метке — число покупок;
//  · в форме нового желания — галочка «Беру постоянно»;
//  · человек без подтверждённого телефона получает отказ словами.
// Запуск: STAND_DB=<база> PORT=<порт> node supabase/tests/standing_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8773), ORIGIN = `http://localhost:${PORT}/`, { q } = S;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 900))); };
const M = '#overlay.show #modal', B = M + ' [data-standing-box]';
const calm = () => S.admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/standing-${name}.png` }); };
const flag = on => S.admin(`update gimmi_v156_private.flags set enabled = ${on} where key = 'standing_wishes'`);
const rows = () => S.admin(`select coalesce(string_agg(r.title || ':' || r.status, ' ; ' order by r.created_at), '') from gimmi_standing.wishes w join public.requests r on r.id = w.request_id`);
const box = page => page.evaluate(sel => { const s = document.querySelector(sel); return s && { text: s.innerText.replace(/\s+/g, ' '), buttons: [...s.querySelectorAll('button')].map(b => b.innerText.trim()), fit: s.getBoundingClientRect().right <= innerWidth + 1 }; }, B);
const openWish = async (page, id) => { await page.waitForFunction(x => typeof requests !== 'undefined' && requests.some(r => r.id === x), id); await page.evaluate(x => showRequest(x), id); await page.waitForSelector(M + ' .request-price-v49'); };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('stbuyer' + n), seller = S.addUser('stseller' + n), plain = S.addUser('stplain' + n);
    S.admin(`set session_replication_role = replica; update auth.users set phone = '79120${n}', phone_confirmed_at = now() where id = ${q(buyer.id)}`);
    const TITLE = 'Куплю старые фотоаппараты ' + n;
    const add = (who, title) => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, 'Плёночные, можно нерабочие', 'Фотоаппараты и объективы', 'Екатеринбург', 3000) returning id`).trim(); };
    const W = add(buyer, TITLE), WP = add(plain, 'Куплю старые радиоприёмники ' + n);

    console.log('1. Переключатель выключен');
    const A = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }), a = await A.open('');
    a.setDefaultTimeout(20000);
    await a.waitForFunction(() => !!user);
    await openWish(a, W);
    await S.settle(a, 1500);
    check('на своём желании блока «Беру постоянно» нет, файл функции не скачан', !(await a.$(B)) && !(await a.evaluate(() => !!window.gimmiStanding)));
    await A.ctx.close();

    console.log('2. Автор включает на странице желания');
    flag(true);
    const A2 = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }), b = await A2.open('');
    b.setDefaultTimeout(20000);
    await b.waitForFunction(() => !!user);
    await openWish(b, W);
    await b.waitForSelector(B + ' [data-action="standing-set"]');
    let x = await box(b);
    check('на своём открытом желании — «Покупаешь такое всегда?» и кнопка «Беру постоянно»', /Покупаешь такое всегда\?/.test(x.text) && x.buttons.join('|') === 'Беру постоянно' && x.fit, x);
    await shot(b, 'offer-390');
    await b.click(B + ' [data-action="standing-set"]');
    check('включено: метка, пояснение и «Выключить»', await until(b, sel => /Беру постоянно После выбора продавца такое же желание появится в каталоге снова/.test(document.querySelector(sel)?.innerText.replace(/\s+/g, ' ') || ''), B) && rows() === TITLE + ':open', [await box(b), rows()]);
    check('кнопка — «Выключить «Беру постоянно»»', (await box(b)).buttons.join('|') === 'Выключить «Беру постоянно»', await box(b));
    await shot(b, 'on-390');

    console.log('3. Гость и каталог');
    const G = await S.openBrowser(browser, { origin: ORIGIN, desktop: true }), g = await G.open('');
    g.setDefaultTimeout(20000);
    await g.waitForFunction(id => typeof requests !== 'undefined' && requests.some(r => r.id === id), W);
    await g.evaluate(() => navigate('catalog'));
    check('в каталоге на карточке — метка «Берёт постоянно», на обычном желании её нет', await until(g, ([id, other]) => document.querySelector(`.page.active [data-wish-id="${id}"] [data-standing]`)?.innerText.trim() === 'Берёт постоянно' && !!document.querySelector(`.page.active [data-wish-id="${other}"]`) && !document.querySelector(`.page.active [data-wish-id="${other}"] [data-standing]`), [W, WP]),
      await g.evaluate(id => document.querySelector(`.page.active [data-wish-id="${id}"]`)?.innerText, W));
    await shot(g, 'catalog-1280');
    await openWish(g, W);
    check('на странице желания гостю — «Берёт постоянно» с пояснением', await until(g, sel => /Берёт постоянно Покупатель берёт такое не один раз/.test(document.querySelector(sel)?.innerText.replace(/\s+/g, ' ') || ''), B), await box(g));
    await shot(g, 'guest-1280');
    await G.ctx.close();

    console.log('4. После выбора продавца — такое же желание снова');
    calm();
    const O = S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(W)}, ${q(seller.id)}, 2800, 'Есть «Зенит», привезу') returning id`).trim();
    calm();
    S.runAs(buyer, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(O)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(O)}))->'version'))`);
    calm();
    await b.evaluate(() => gimmiCore.hooks.run('seller:chosen', { offerId: null }));
    check('сайт сам опубликовал такое же желание и сказал об этом', await until(b, () => /такое же желание снова в каталоге/.test(document.getElementById('toast')?.innerText || '')) && rows() === `${TITLE}:closed ; ${TITLE}:open`, rows());
    const N = S.admin(`select r.id from public.requests r where r.title = ${q(TITLE)} and r.status = 'open'`);
    check('новое желание пришло на страницу без перезагрузки', await until(b, id => requests.some(r => r.id === id), N));
    await openWish(b, W);
    check('на прежнем желании — ссылка на новое', await until(b, sel => /такое же желание уже снова в каталоге/.test(document.querySelector(sel)?.innerText || '') && !!document.querySelector(sel + ' [data-action="standing-open"]'), B), await box(b));
    await b.click(B + ' [data-action="standing-open"]');
    check('«Открыть новое желание» ведёт на него: «Беру постоянно» включено', await until(b, ([sel, id]) => document.querySelector(sel)?.dataset.standingBox === id && /Беру постоянно/.test(document.querySelector(sel).innerText), [B, N]), await box(b));
    S.admin(`set session_replication_role = replica; update public.deals set status = 'completed' where request_id = ${q(W)}`);
    await b.evaluate(id => showRequest(id), N);
    check('после завершённой сделки — «Уже 1 покупка»', await until(b, sel => /Уже 1 покупка\./.test(document.querySelector(sel)?.innerText || ''), B), await box(b));
    await shot(b, 'bought-390');

    console.log('5. Раз в 30 дней — «Ещё беру»');
    S.admin(`set session_replication_role = replica; update gimmi_standing.wishes set confirmed_at = now() - interval '31 days'`);
    await b.evaluate(id => showRequest(id), N);
    await b.waitForSelector(B + ' [data-action="standing-confirm"]');
    await shot(b, 'stale-390');
    await b.click(B + ' [data-action="standing-confirm"]');
    check('«Ещё беру» подтверждает на 30 дней', await until(b, sel => !document.querySelector(sel + ' [data-action="standing-confirm"]') && !!document.querySelector(sel), B) && S.admin(`select count(*) from gimmi_standing.wishes where confirmed_at > now() - interval '1 minute'`) === '2');

    console.log('6. Галочка в форме нового желания и отказ без телефона');
    await b.evaluate(() => { closeModal(); openRequestEditor(); });
    await b.waitForSelector(M + ' [data-wizard-step-v59="2"] [data-standing-check]', { state: 'attached' });
    await b.evaluate(() => showWizardStepV59(document.querySelector('#modal form'), 2, true));
    check('в форме нового желания, на шаге «Условия» — галочка «Беру постоянно» перед кнопкой публикации', await until(b, sel => { const c = document.querySelector(sel + ' [data-standing-check]'), s = document.querySelector(sel + ' form button[type=submit]'); return !!c && !!s && !!(c.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING) && c.getBoundingClientRect().height >= 44; }, M));
    await b.locator(M + ' [data-standing-check]').scrollIntoViewIfNeeded();
    await shot(b, 'form-390');
    const N2 = add(buyer, 'Куплю значки ' + n);
    await b.locator(M + ' [data-standing-check] input').check();
    calm();
    await b.evaluate(id => gimmiCore.hooks.run('request:published', { id, request: null }), N2);
    check('желание с галочкой после публикации получает «Беру постоянно»', await until(b, () => /«Беру постоянно» включено/.test(document.getElementById('toast')?.innerText || '')) && rows().includes(`Куплю значки ${n}:open`), rows());
    const P = await S.openBrowser(browser, { origin: ORIGIN, startAs: plain }), p = await P.open('');
    p.setDefaultTimeout(20000);
    await p.waitForFunction(() => !!user);
    await openWish(p, WP);
    await p.waitForSelector(B + ' [data-action="standing-set"]');
    calm();
    await p.click(B + ' [data-action="standing-set"]');
    check('без подтверждённого телефона — отказ словами, отметки нет', await until(p, () => /для проверенных магазинов и людей с подтверждённым телефоном/.test(document.getElementById('toast')?.innerText || '')) && !rows().includes('радиоприёмники'), rows());
    check('ошибок страницы нет', !A2.pageErrors.length && !P.pageErrors.length, [A2.pageErrors, P.pageErrors]);
    await A2.ctx.close(); await P.ctx.close();
  } catch (e) { check('сценарий без исключений', false, e.stack || e.message); }
  try { flag(false); } catch (e) { console.log('переключатель не возвращён: ' + e.message); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
