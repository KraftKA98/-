// ГИММИ 164.3.80 (аудит, п. 264) на закрытом стенде, Chromium: недельная сводка продавцу — уведомление с двумя кнопками,
// переход в подборку, отказ одной кнопкой, настройка внизу окна «Уведомления», карточка в CONTROL → «Рост».
// Запуск: STAND_DB=gimi_ci node supabase/tests/digest_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8736), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const q = t => "'" + String(t).replace(/'/g, "''") + "'";
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('db' + n), seller = S.addUser('ds' + n), boss = S.addUser('do' + n);
    S.admin(`insert into public.hochu_owners (user_id) values (${q(boss.id)}) on conflict do nothing; delete from gimi_launch_private.rate_windows;
      delete from public.seller_subscriptions; insert into public.seller_subscriptions (seller_id, category, city) values (${q(seller.id)}, 'Мебель', '')`);
    const wish = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q('Кресло ' + n)}, '', 'Мебель', 'Пермь', 3000) returning id`).trim();
    S.admin(`update auth.users set created_at = now() - interval '40 days', last_sign_in_at = now() - interval '9 days' where id = ${q(seller.id)}; delete from auth.sessions where user_id = ${q(seller.id)};
      update public.notifications set read_at = now() where recipient_id = ${q(seller.id)}`);
    S.admin('select gimmi_digest.run()');
    check('сводка создана', S.admin(`select wishes || ':' || unanswered from gimmi_digest.sent where user_id = ${q(seller.id)}`).trim() === '1:1');

    const A = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller }), a = await A.open('');
    await until(a, () => !!user && !!profile);
    const open = () => a.evaluate(() => openNotifications());
    await open();
    check('в уведомлении — число желаний и две кнопки', await until(a, () => /1 новое желание за неделю, без предложений — 1/.test(document.querySelector('#noticePanelV36')?.innerText || '') && document.querySelector('[data-action="weekly-open"]') && document.querySelector('[data-action="weekly-off"]')), await a.evaluate(() => document.querySelector('#modal')?.innerText));
    await shot(a, 'digest-notice');
    const size = await a.evaluate(() => ['weekly-open', 'weekly-off'].map(x => Math.round(document.querySelector(`[data-action="${x}"]`).getBoundingClientRect().height)));
    check('кнопки не ниже 44 px', size.every(h => h >= 44), size);

    // настройка появляется, когда блок открыли
    check('настройки не спрашиваются, пока блок закрыт', await a.evaluate(() => !document.querySelector('[data-push-weekly-v164]')));
    await a.click('.notice-settings-v158 > summary');
    check('в настройках — «Сводка раз в неделю», включена', await until(a, () => document.querySelector('[data-push-weekly-v164]')?.checked === true));
    await a.click('[data-action="weekly-off"]');
    check('«Не присылать сводку» отключает сводку и отмечает это в настройках', await until(a, () => /Сводка отключена/.test(document.querySelector('#noticePanelV36')?.innerText || '') && document.querySelector('[data-push-weekly-v164]')?.checked === false));
    check('в базе сводка отключена', S.admin(`select weekly from gimmi_push.prefs where user_id = ${q(seller.id)}`).trim() === 'f');
    await a.click('[data-push-weekly-v164]');
    check('галочка включает сводку снова', await until(a, () => /Сводка раз в неделю включена/.test(document.body.innerText)) && S.admin(`select weekly from gimmi_push.prefs where user_id = ${q(seller.id)}`).trim() === 't');
    await shot(a, 'digest-settings');

    await a.locator('#notificationsList .notif', { has: a.locator('[data-action="weekly-open"]') }).first().locator('.notice-row-v164').click(); // п. 494: открывает вся строка
    check('«Открыть подборку» ведёт в кабинет продавца к этому желанию', await until(a, t => document.querySelector('#matches.active') && document.querySelector('#matches').innerText.includes(t), 'Кресло ' + n), await a.evaluate(() => document.querySelector('.page.active')?.id));
    check('уведомление прочитано', await until(a, () => true) && await (async () => { for (let i = 0; i < 50; i++) { if (S.admin(`select read_at is not null from public.notifications where recipient_id = ${q(seller.id)} and title = 'Неделя в твоих разделах'`).trim() === 't') return true; await new Promise(r => setTimeout(r, 200)); } return false; })());

    // покупателю без разделов настройка сводки не нужна
    const B = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }), b = await B.open('');
    await until(b, () => !!user && !!profile);
    const asked = b.waitForResponse(r => /rpc\/gimmi_push_prefs/.test(r.url()));
    await b.evaluate(() => openNotifications());
    await b.click('.notice-settings-v158 > summary');
    await asked;
    await b.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    check('покупателю без разделов настройку сводки не показываем', await b.evaluate(() => !document.querySelector('[data-push-weekly-v164]')));

    // CONTROL
    const C = await S.openBrowser(browser, { origin: ORIGIN, startAs: boss }), c = await C.open('');
    await until(c, () => !!user && !!profile && isOwner);
    await c.evaluate(async () => { await lazyScriptV138('control-v156.js'); const host = document.createElement('main'); host.id = 'digest164'; document.body.prepend(host); gimmiControlV156.open(host, 'growth'); });
    check('CONTROL → «Рост»: сколько сводок ушло и сколько продавцов вернулось', await until(c, () => /Недельная сводка продавцам Отправлено: 1 · продавцов: 1 · вернулись за 48 часов: 0/.test((document.getElementById('digest164')?.innerText || '').replace(/\s+/g, ' '))), await c.evaluate(() => document.getElementById('digest164')?.innerText.slice(0, 1500)));
    const errors = [A, B, C].flatMap(x => x.pageErrors);
    check('ошибок страницы нет', errors.length === 0, errors);
    S.admin(`delete from public.requests where id = ${q(wish)}`);
  } catch (e) { check('сценарий без исключений', false, String(e.stack || e)); }
  await browser.close(); server.close();
  console.log(`digest_v164_browser: ${passed} ok, ${failed} FAIL`);
  process.exit(failed ? 1 : 0);
})();
