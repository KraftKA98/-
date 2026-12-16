// ГИММИ 156 (AUD-011/013): замер главной на изолированном стенде (supabase/tests/stand.cjs, локальная база).
// Для гостя и вошедшего покупателя: FCP, LCP, время до ленты (первая карточка в #homeRequests), число обращений к API
// и их имена, объём JS/CSS (gzip), загруженных до первой отрисовки и всего. Ответы API задерживаются на API_DELAY мс (по умолчанию 350):
// так видно, сколько последовательных обращений стоит между первой отрисовкой и лентой.
// Запуск: STAND_DB=gimi_ci STAND_PORT=8899 node scripts/ci/home-requests-v156.cjs [runs=3]
// Только чтение стенда и запись тестовых желаний в локальную базу; рабочий проект не участвует.
const pw = require('playwright');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const S = require(path.resolve(__dirname, '../../supabase/tests/stand.cjs'));
const PORT = +(process.env.STAND_PORT || 8899), ORIGIN = `http://localhost:${PORT}/`;
const RUNS = +(process.argv[2] || 3), DELAY = +(process.env.API_DELAY || 350);
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

async function probe(browser, who) {
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who });
  const api = [];
  // Задержка ответа API поверх обработчика стенда (маршрут, добавленный позже, срабатывает первым).
  await st.ctx.route(/supabase\.co\//, async route => {
    const u = new URL(route.request().url());
    if (route.request().method() !== 'OPTIONS') api.push({ t: Date.now(), name: u.pathname.replace('/rest/v1/rpc/', 'rpc ').replace('/rest/v1/', 'rest ').replace(/^\/auth\/v1\//, 'auth ') });
    await new Promise(r => setTimeout(r, DELAY));
    return route.fallback();
  });
  const page = await st.ctx.newPage();
  const cdp = await st.ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 90000 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const bytes = { js: 0, css: 0 }, early = { js: 0, css: 0 };
  let fcpAt = null;
  page.on('response', async r => {
    const u = new URL(r.url()); if (u.origin !== new URL(ORIGIN).origin) return;
    const kind = /\.js$/.test(u.pathname) ? 'js' : /\.css$/.test(u.pathname) ? 'css' : null; if (!kind) return;
    const len = gzipSync(await r.body().catch(() => Buffer.alloc(0))).length; // как при раздаче со сжатием
    bytes[kind] += len; if (fcpAt === null) early[kind] += len;
  });
  await page.addInitScript(() => {
    window.__v = { lcp: 0 };
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__v.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') window.__v.fcp = e.startTime; }).observe({ type: 'paint', buffered: true });
    new MutationObserver(() => { if (!window.__v.feed && document.querySelector('#homeRequests .wish-card')) window.__v.feed = performance.now(); }).observe(document, { childList: true, subtree: true });
  });
  const t0 = Date.now();
  await page.goto(ORIGIN, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__v && window.__v.fcp, null, { timeout: 60000 }); fcpAt = Date.now(); if (process.env.DEBUG) console.log('fcp', fcpAt - t0);
  await page.waitForFunction(() => window.__v && window.__v.feed, null, { timeout: 60000 });
  await page.waitForLoadState('load');
  await page.waitForTimeout(4000);
  const v = await page.evaluate(() => ({ ...window.__v, h1: document.querySelectorAll('h1').length }));
  const names = api.map(a => a.name);
  if (process.env.DEBUG) console.log(api.map(a => (a.t - t0) + ' ' + a.name).join('\n'), '\nfeed', v.feed);
  await st.ctx.close();
  return { fcp: Math.round(v.fcp), lcp: Math.round(v.lcp), feed: Math.round(v.feed), h1: v.h1, api: names.length, rpc: names.filter(n => n.startsWith('rpc ')).length, names, firstApi: api.length ? api[0].t - t0 : null, jsKb: Math.round(bytes.js / 1024), cssKb: Math.round(bytes.css / 1024), earlyJsKb: Math.round(early.js / 1024), earlyCssKb: Math.round(early.css / 1024), errors: st.pageErrors };
}

(async () => {
  const server = await S.serve(PORT);
  try {
  const buyer = S.addUser('perf' + Date.now().toString(36));
  S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) select ${S.q(buyer.id)}, 'Замер ленты ' || i, 'Состояние: Новое', 'Телефоны и аксессуары', 'Екатеринбург', 10000 + i from generate_series(1, 3) i`);
  const browser = await pw.chromium.launch();
  const out = {};
  try {
    for (const [label, who] of [['guest', null], ['buyer', buyer]]) {
      const runs = [];
      for (let i = 0; i < RUNS; i++) runs.push(await probe(browser, who));
      const pick = k => median(runs.map(r => r[k]));
      out[label] = { fcp: pick('fcp'), lcp: pick('lcp'), feed: pick('feed'), api: pick('api'), rpc: pick('rpc'), jsKb: pick('jsKb'), cssKb: pick('cssKb'), earlyJsKb: pick('earlyJsKb'), earlyCssKb: pick('earlyCssKb'), h1: pick('h1'), names: runs[0].names, errors: runs.flatMap(r => r.errors) };
      console.log(label, JSON.stringify(out[label], null, 1));
    }
  } finally { await browser.close(); }
  if (out.guest.errors.length || out.buyer.errors.length) process.exitCode = 1;
  } finally { server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
