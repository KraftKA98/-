// ГИММИ 164.3.78 (аудит, п. 088): код кабинета (account-v164.js) — только у вошедшего.
// 1) Гость открывает главную, желание и каталог — файл не запрашивается, ошибок нет; окно входа начинает загрузку.
// 2) Вошедший: файл скачивается заранее и выполнен до первой отрисовки данных аккаунта; каждый модуль — ровно один раз.
// 3) Файл не загрузился — сайт открывается, следующее обновление данных загружает его.
// Запуск: STAND_DB=gimmi_ci node supabase/tests/account_code_v164_browser.cjs
const { chromium } = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8895), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 400))); };
const parts = () => ({
  summary: !!window.gimiSummaryV122, team: !!window.gimiTeamV120, live: !!window.gimmiLiveV151, close: !!window.gimiCloseV117,
  voice: !!window.gimiVoiceV124, badge: !!window.gimmiBadgeV157
});
const all = o => Object.values(o).every(Boolean), none = o => !Object.values(o).some(Boolean);

(async () => {
  const server = await S.serve(PORT), browser = await chromium.launch();
  const buyer = S.addUser('acc_buyer'), seller = S.addUser('acc_seller');
  const wish = S.runAs(buyer, `insert into public.requests (buyer_id,title,description,category,city,budget) values ('${buyer.id}','Рюкзак для поездок','Нужен новый, с гарантией','Другое','Екатеринбург',7000) returning id`);
  const id = String(wish).match(/[0-9a-f-]{36}/)[0];
  const view = { viewport: { width: 390, height: 844 } };
  const open = async (startAs, setup) => {
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs, context: view });
    const files = [];
    st.ctx.on('request', r => { if (/\/lazy\/account-v164-/.test(r.url())) files.push(r.resourceType()); });
    if (setup) await setup(st);
    return { st, files, page: await st.open() };
  };

  const g = await open(null);
  await g.page.evaluate(x => showRequest(x), id);
  await g.page.waitForSelector('#overlay.show');
  await g.page.evaluate(() => { closeModal(); navigate('catalog'); });
  await S.settle(g.page, 2000);
  check('гость: код кабинета не скачивается', g.files.length === 0, g.files);
  check('гость: модулей кабинета нет', none(await g.page.evaluate(parts)), await g.page.evaluate(parts));
  await g.page.evaluate(() => openAuth());
  await g.page.waitForFunction(() => !!window.gimmiBadgeV157, null, { timeout: 10000 }).catch(() => { /* ignore: проверит следующая строка */ });
  check('гость открыл окно входа — код кабинета загружен', all(await g.page.evaluate(parts)), g.files);
  check('гость: ошибок на странице нет', g.st.pageErrors.length === 0, g.st.pageErrors);
  await g.st.ctx.close();

  const a = await open(buyer, async st => st.ctx.addInitScript(() => {
    // Момент первой отрисовки данных аккаунта: к нему код кабинета уже выполнен.
    document.addEventListener('gimmi:refreshed', () => { window.__first ??= !!window.gimmiBadgeV157; });
  }));
  check('вошедший: модули на месте', all(await a.page.evaluate(parts)), await a.page.evaluate(parts));
  check('вошедший: код выполнен до первой отрисовки данных', await a.page.evaluate(() => window.__first) === true, await a.page.evaluate(() => window.__first));
  await a.page.evaluate(() => refreshAll());
  check('вошедший: файл подключён один раз', await a.page.evaluate(() => document.querySelectorAll('script[src*="/account-v164-"]').length) === 1);
  check('вошедший: файл скачивается заранее', await a.page.evaluate(() => !!document.querySelector('link[rel=preload][href*="/account-v164-"]')));
  check('вошедший: ошибок на странице нет', a.st.pageErrors.length === 0, a.st.pageErrors);
  await a.st.ctx.close();

  let broken = true;
  const f = await open(seller, async st => st.ctx.route(/\/lazy\/account-v164-/, r => (broken ? r.abort() : r.continue())));
  const before = await f.page.evaluate(() => ({ user: !!user, cards: document.querySelectorAll('#homeRequests .wish-card').length, failure: !!document.querySelector('[data-load-failure-v601]') }));
  check('файл не загрузился: сайт открыт, желания видны', before.user && before.cards > 0 && !before.failure, before);
  await f.page.evaluate(x => showRequest(x), id);
  check('файл не загрузился: желание открывается', await f.page.locator('#overlay.show #modal').innerText().then(t => /Рюкзак для поездок/.test(t)));
  broken = false;
  await f.page.evaluate(() => { closeModal(); return refreshAll(); });
  check('связь вернулась: обновление данных загрузило код', all(await f.page.evaluate(parts)), await f.page.evaluate(parts));
  check('ошибок на странице нет', f.st.pageErrors.length === 0, f.st.pageErrors);
  await f.st.ctx.close();

  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log('FAIL  сценарий прерван — ' + e.message.split('\n')[0]); process.exit(1); });
