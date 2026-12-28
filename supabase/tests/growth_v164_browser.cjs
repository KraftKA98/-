// ГИММИ 164.3.76 (аудит, п. 272, вариант Б) на закрытом стенде, Chromium: шаги на сайте уходят суммами без пользователя,
// соседние шаги — одним запросом, владелец не считается; вкладка «Рост» в CONTROL: шаги, воронка продавца, стоимость привлечения.
// Запуск: STAND_DB=gimi_ci node supabase/tests/growth_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8735), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const q = t => "'" + String(t).replace(/'/g, "''") + "'";
const wait = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v || Date.now() > end) return v; await new Promise(r => setTimeout(r, 200)); } };
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const sums = source => S.admin(`select coalesce(string_agg(step || ':' || device || ':' || n, ' ' order by step), '') from gimmi_growth.steps where source = ${q(source)}`);
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }); };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    S.admin('delete from gimmi_growth.steps; delete from gimmi_growth.ad_costs');
    const n = Date.now() % 1e6, buyer = S.addUser('gb' + n), seller = S.addUser('gs' + n), boss = S.addUser('go' + n);
    S.admin(`insert into public.hochu_owners (user_id) values (${q(boss.id)}) on conflict do nothing; delete from gimi_launch_private.rate_windows`);
    const w = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q('Лампа ' + n)}, '', 'Мебель', 'Пермь', 3000) returning id`).trim();
    const o = S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(w)}, ${q(seller.id)}, 2500, 'Новая') returning id`).trim();

    console.log('1. Гость');
    const G = await S.openBrowser(browser, { origin: ORIGIN, cookieChoice: null }), g = await G.open('?utm_source=vk&utm_campaign=zima');
    const calls = [];
    g.on('request', r => { if (/rpc\/gimmi_step/.test(r.url())) calls.push(r.postDataJSON()); });
    check('до разрешения нет метки источника', await g.evaluate(() => localStorage.getItem('gimmi_first_visit_v156') === null), sums('vk'));
    await g.locator('[data-cookie-necessary]').click();
    check('отказ: источник не записан и воронка не отправлена', await g.evaluate(() => localStorage.getItem('gimmi_first_visit_v156') === null && !window.gimmiCookies.analytics()) && sums('vk') === '');
    await g.evaluate(() => window.gimmiCookies.open());
    await g.locator('dialog[open] [data-cookie-accept]').click();
    check('открытие сайта посчитано: шаг, устройство, источник', await wait(() => sums('vk') === 'open:phone:1'), sums('vk'));
    await g.evaluate(id => showRequest(id), w);
    await until(g, () => viewCurrentV50?.key?.startsWith('request:'));
    await g.evaluate(() => openRequest());
    check('просмотр и форма ушли одним запросом', await wait(() => sums('vk') === 'form:phone:1 look:phone:1 open:phone:1') && calls.filter(c => c.p_steps.includes('form')).length === 1 && calls.filter(c => c.p_steps.includes('look')).length === 1 && calls.some(c => c.p_steps.includes('form') && c.p_steps.includes('look')), { sums: sums('vk'), calls });
    check('в запросе только шаги, устройство и источник', calls.length > 0 && calls.every(c => Object.keys(c).sort().join() === 'p_campaign,p_device,p_medium,p_ref,p_source,p_steps'), calls);
    await g.evaluate(id => { closeModal(); showRequest(id); }, w);
    const before = calls.length;
    await g.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    check('повтор того же шага не считается', calls.length === before && sums('vk') === 'form:phone:1 look:phone:1 open:phone:1', sums('vk'));

    console.log('2. Покупатель');
    const B = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer, cookieChoice: null }), b = await B.open('');
    await until(b, () => !!user && !!profile);
    await b.locator('[data-cookie-accept]').click();
    await b.evaluate(id => openChat(id), o);
    check('открытая переписка — шаг «чат»', await wait(() => /chat:phone:1/.test(sums('direct'))), sums('direct'));
    await b.evaluate(id => { closeModal(); selectOffer(id); }, o);
    await until(b, () => { const x = document.querySelector('.overlay.show [data-select-confirm-v122]'); return !!x && !x.disabled && /Продавец: /.test(document.querySelector('[data-summary-seller-v122]')?.textContent || ''); });
    await b.click('.overlay.show [data-select-confirm-v122]');
    check('выбор продавца — шаг «выбрали»', await wait(() => /choose:phone:1/.test(sums('direct'))), { s: sums('direct'), t: await b.evaluate(() => document.querySelector('.overlay.show')?.innerText.slice(0, 400)) });
    check('в суммах нет пользователя: одинаковые шаги разных людей складываются в одну строку', S.admin("select count(*) from information_schema.columns where table_schema = 'gimmi_growth' and column_name ~ 'user|ip|mail|phone'") === '0');

    console.log('3. CONTROL → «Рост»');
    const C = await S.openBrowser(browser, { origin: ORIGIN, startAs: boss, cookieChoice: null }), c = await C.open('');
    await until(c, () => !!user && !!profile && isOwner);
    await c.locator('[data-cookie-accept]').click();
    const all = S.admin('select coalesce(sum(n), 0) from gimmi_growth.steps');
    await c.evaluate(async () => { await lazyScriptV138('control-v156.js'); document.getElementById('content')?.remove?.(); const host = document.createElement('main'); host.id = 'growth164'; document.body.prepend(host); gimmiControlV156.open(host, 'growth'); });
    const T = () => c.evaluate(() => document.getElementById('growth164')?.innerText.replace(/\s+/g, ' ') || '');
    check('шаги, недели, источники и воронка продавца на месте', await until(c, () => /Шаги на сайте/.test(document.getElementById('growth164')?.innerText || '')) && /Открыли сайт/.test(await T()) && /По источникам/.test(await T()) && /vk/.test(await T()) && /Воронка продавца/.test(await T()), await T());
    await c.fill('#growth164 [name=source]', 'VK');
    await c.fill('#growth164 [name=campaign]', 'zima');
    await c.fill('#growth164 [name=rub]', '1200');
    await c.click('#growth164 [data-c156-form=growth] button');
    check('расход сохранён и виден в таблице; без регистраций стоимость не выдумана', await until(c, () => /vk · zima/.test(document.getElementById('growth164')?.innerText || '')) && /vk · zima 1\s?200/.test(await T()) && S.admin('select source || campaign || rub from gimmi_growth.ad_costs') === 'vkzima1200.00', await T());
    check('страница не шире экрана', await c.evaluate(() => document.getElementById('growth164').scrollWidth <= innerWidth + 1));
    await shot(c, 'growth');
    await c.evaluate(() => { openRequest(); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    check('владелец не считается', await until(c, () => true) && S.admin('select coalesce(sum(n), 0) from gimmi_growth.steps') === all, S.admin('select * from gimmi_growth.steps'));
    await c.evaluate(() => gimmiControlV156.open(document.getElementById('growth164'), 'retention'));
    check('удержание: недозревшие недели — «рано», а не 0 %', await until(c, () => /Удержание по неделе регистрации/.test(document.getElementById('growth164')?.innerText || '')) && /рано/.test(await T()) && !/\b0%/.test(await T()), await T());
    /* Аудит 116, п. 729: новичок с разрешением — источник и запись в журнале; сам нажал «Только необходимые» — источника нет, стоит дата отзыва. */
    console.log('4. Разрешение на аналитику у вошедшего');
    const fresh = Object.assign(S.addUser('gn' + n), { created_at: new Date().toISOString() }), own = () => S.admin(`select coalesce((select source || '/' || campaign from gimmi_v156_private.user_sources where user_id = ${q(fresh.id)}), '-') || ' ' || coalesce((select string_agg(revision || case when revoked_at is null then ' да' else ' отозвано' end, ',' order by id) from gimmi_v157_private.consents where user_id = ${q(fresh.id)} and doc = 'analytics'), '-')`);
    const N = await S.openBrowser(browser, { origin: ORIGIN, startAs: fresh, cookieChoice: null });
    const p = await N.open('?utm_source=vk&utm_campaign=novyj');
    await until(p, () => !!user && !!profile);
    // Первый визит был до регистрации: метка с разрешением уже лежит в браузере, дата регистрации — позже.
    S.admin(`update auth.users set created_at = now() where id = ${q(fresh.id)}`);
    await p.evaluate(() => {
      const at = Date.now() - 6e5;
      localStorage.setItem('gimmi_cookie_choice', JSON.stringify({ revision: '2026-12-27', analytics: true, at }));
      localStorage.setItem('gimmi_first_visit_v156', JSON.stringify({ s: 'vk', m: null, c: 'novyj', r: null, at: new Date(at).toISOString(), sent: true }));
    });
    await p.reload();
    await until(p, () => !!user && !!profile);
    check('источник сохранён вместе с записью о разрешении', await wait(() => own() === 'vk/novyj 2026-12-27 да'), own());
    await p.evaluate(() => window.gimmiCookies.open());
    await p.locator('dialog[open] [data-cookie-necessary]').click();
    check('«Только необходимые»: источник удалён на сервере, стоит дата отзыва', await wait(() => own() === '- 2026-12-27 отозвано'), own());
    check('отметка «удалить» снята после ответа сервера', await until(p, () => localStorage.getItem('gimmi_analytics_off') === 'null'));
    const errors = [G, B, C, N].flatMap(x => x.pageErrors);
    check('ошибок страницы нет', errors.length === 0, errors);
  } catch (e) { check('сценарий без исключений', false, String(e.stack || e)); }
  finally { await browser.close(); server.close(); console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`); process.exit(failed ? 1 : 0); }
})();
