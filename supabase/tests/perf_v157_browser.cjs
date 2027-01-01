// ГИММИ 157.5 (CL2-PERF-10): замер скорости главной в CI — Chromium, телефон, Slow 4G (562 мс, 1,47 Мбит/с) и процессор 4×.
// Ответы сервера — локальный стенд (стартовый запрос gimmi_home_bootstrap_v156 отвечает из базы стенда, без интернета).
// Меряется: «лента видна» (первая карточка в #homeRequests, но не раньше первой отрисовки), «main» — когда ленту перерисовал основной код, сумма длинных задач после первой отрисовки,
// отклик на нажатие «Подробнее» (от нажатия до следующего кадра). Цели аудита: лента ≤ 4 с, длинные задачи ≤ 600 мс,
// отклик ≤ 300 мс. Жёсткие пороги ниже — текущий уровень с запасом; их снижают по мере ускорения (CL2-PERF-01…04).
// Запуск: STAND_DB=gimi_ci node supabase/tests/perf_v157_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8743), ORIGIN = `http://localhost:${PORT}/`;
// ГИММИ 158 (AUDIT-065): пороги подтянуты к целям. В CI 19.12.2026 медианы: лента 1824–1888 мс, длинные задачи 403–633 мс,
// отклик 166–219 мс. Лента и отклик — ровно по цели, длинные задачи — цель +50 % (разброс общих раннеров). Повышать — только решением владельца.
const LIMIT = { feedMs: 3000, longTasksMs: 900, clickMs: 300, catalogMs: 400 };
const GOAL = { feedMs: 3000, longTasksMs: 600, clickMs: 300 };
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 300))); };
const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

async function once(browser) {
  const st = await S.openBrowser(browser, { origin: ORIGIN, context: { viewport: { width: 412, height: 823 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } });
  const page = await st.ctx.newPage();
  await page.addInitScript(() => {
    window.__perfV157 = { long: [], fcp: 0, feed: 0 };
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__perfV157.long.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch { /* нет longtask */ }
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') window.__perfV157.fcp = e.startTime; }).observe({ type: 'paint', buffered: true }); } catch { /* нет paint */ }
    const watch = () => {
      const host = document.getElementById('homeRequests');
      if (host && host.querySelector('.wish-card')) { if (!window.__perfV157.feed) window.__perfV157.feed = performance.now(); }
      if (host && host.querySelector('.wish-card[data-wish-id]')) { window.__perfV157.main = performance.now(); return true; }
      return false;
    };
    const mo = new MutationObserver(() => { if (watch()) mo.disconnect(); });
    mo.observe(document, { childList: true, subtree: true });
  });
  const cdp = await st.ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 562, downloadThroughput: 1.47 * 1024 * 1024 / 8, uploadThroughput: 0.675 * 1024 * 1024 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto(ORIGIN, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__perfV157.feed > 0 && document.querySelector('#homeRequests .wish-card[data-wish-id]'), null, { timeout: 60000 });
  /* Окно сбора длинных задач: 3 с после перерисовки ленты основным кодом. */
  await page.waitForFunction(() => window.__perfV157.main > 0 && performance.now() > window.__perfV157.main + 3000, null, { timeout: 60000, polling: 250 });
  const m = await page.evaluate(() => { const p = window.__perfV157; return { feed: Math.round(Math.max(p.feed, p.fcp)), main: Math.round(p.main || 0), fcp: Math.round(p.fcp), long: Math.round(p.long.filter(([t]) => t >= p.fcp).reduce((s, [, d]) => s + d, 0)) }; });
  m.click = await page.evaluate(() => new Promise(res => {
    const b = document.querySelector('#homeRequests .wish-card[data-wish-id] .wish-footer button.btn.block');
    const t0 = performance.now(); b.click();
    requestAnimationFrame(() => setTimeout(() => res(Math.round(performance.now() - t0)), 0));
  }));
  // DEV-005: код окон приходит сразу после ленты. Нажатие до него ждёт файл — карточка обязана открыться сама, без второго нажатия.
  m.open = await page.evaluate(() => new Promise(res => {
    const t0 = performance.now(), look = () => { const on = document.getElementById('overlay').classList.contains('show'); on || performance.now() - t0 > 5000 ? res(on ? Math.round(performance.now() - t0) : null) : requestAnimationFrame(look); };
    look();
  }));
  m.modal = m.open !== null;
  /* ГИММИ 158 (AUDIT-064): отклик на «Каталог» в нижнем меню — от нажатия до следующего кадра. */
  await page.evaluate(() => { try { closeModal(); } catch { /* окна нет */ } });
  await page.waitForFunction(() => !document.getElementById('overlay').classList.contains('show'), null, { timeout: 10000 });
  m.catalog = await page.evaluate(() => new Promise(res => {
    const b = document.querySelector('nav.bottom button[data-page="catalog"]');
    const t0 = performance.now(); b.click();
    requestAnimationFrame(() => setTimeout(() => res(Math.round(performance.now() - t0)), 0));
  }));
  await st.ctx.close();
  return m;
}

(async () => {
  const server = await S.serve(PORT, '/', { gzip: true });
  let browser;
  try {
    for (let i = 0; i < 6; i++) S.runAs(S.addUser('perf157u' + i), `insert into public.requests (buyer_id, title, description, category, city, budget) values ((select auth.uid()), 'Замер скорости ${i}', 'Описание', 'Электроника', 'Екатеринбург', ${10000 + i}) returning id`);
    browser = await pw.chromium.launch();
    const runs = [];
    for (let i = 0; i < 3; i++) runs.push(await once(browser));
    const feed = median(runs.map(r => r.feed)), long = median(runs.map(r => r.long)), click = median(runs.map(r => r.click)), catalog = median(runs.map(r => r.catalog));
    console.log('  замеры', JSON.stringify(runs));
    console.log(`  медианы: лента ${feed} мс (цель ${GOAL.feedMs}), длинные задачи ${long} мс (цель ${GOAL.longTasksMs}), отклик ${click} мс (цель ${GOAL.clickMs})`);
    check(`лента видна не позже ${LIMIT.feedMs} мс`, feed <= LIMIT.feedMs, feed);
    check(`длинные задачи после первой отрисовки не больше ${LIMIT.longTasksMs} мс`, long <= LIMIT.longTasksMs, long);
    check(`отклик на «Подробнее» не больше ${LIMIT.clickMs} мс`, click <= LIMIT.clickMs, click);
    check('карточка открылась', runs.every(r => r.modal), runs);
    console.log(`  переход в «Каталог»: ${catalog} мс (цель ${GOAL.clickMs})`);
    check(`отклик на «Каталог» не больше ${LIMIT.catalogMs} мс`, catalog <= LIMIT.catalogMs, catalog);
  } finally { await browser?.close(); server.close(); }
  console.log(`perf_v157: пройдено ${passed}, не пройдено ${failed}`);
  if (failed) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
