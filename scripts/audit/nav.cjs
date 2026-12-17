// Переходы после загрузки главной: каталог и карточка желания (время до показа, запросы, длинные задачи, задержка отклика на нажатие).
// node nav.cjs <url> <tag> <mobile|desktop> <net> <cpu> <runs>
const { chromium } = require('playwright');
const fs = require('fs');
const L = require('./lib.cjs');
const [url, tag, prof, net, cpu, runs] = process.argv.slice(2);
const OUT = process.env.AUDIT_OUT || require('path').join(process.cwd(), 'audit-out');
const EVT = () => { window.__ev = []; try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__ev.push({ name: e.name, dur: Math.round(e.duration), proc: Math.round(e.processingEnd - e.processingStart), delay: Math.round(e.processingStart - e.startTime), id: e.interactionId }); }).observe({ type: 'event', durationThreshold: 16, buffered: true }); } catch {} };
async function step(page, reqs, label, act, doneFn) {
  const before = reqs.length;
  await page.evaluate(() => { window.__ev = []; window.__perf.lt = []; });
  const t = Date.now();
  await act();
  const done = await page.waitForFunction(doneFn, null, { polling: 50, timeout: 30000 }).then(() => Date.now() - t).catch(() => null);
  await page.waitForTimeout(4000);
  const ev = await page.evaluate(() => ({ ev: window.__ev, lt: window.__perf.lt }));
  const list = reqs.slice(before);
  const s = L.summarize(list);
  const inter = ev.ev.filter(e => e.id).sort((a, b) => b.dur - a.dur)[0] || null;
  return { label, doneMs: done, interaction: inter, longTasks: ev.lt.length, ltSum: ev.lt.reduce((a, x) => a + x[1], 0), longest: ev.lt.length ? Math.max(...ev.lt.map(x => x[1])) : 0, req: s.n, encKB: Math.round(s.enc / 1024), by: s.by, supa: s.supa, js: list.filter(r => r.cls === 'js').map(r => r.url.replace(/^https?:\/\/[^/]+\/(-\/)?/, '').replace(/\?.*$/, '')) };
}
(async () => {
  const all = [];
  for (let i = 1; i <= +runs; i++) {
    const browser = await chromium.launch({ args: ['--no-sandbox'], proxy: url.startsWith('https') ? L.PROXY : undefined });
    const ctx = await browser.newContext({ ...(prof === 'mobile' ? L.MOBILE : L.DESKTOP), serviceWorkers: 'block', locale: 'ru-RU' });
    if (url.startsWith('https')) await L.blockVisit(ctx);
    await ctx.addInitScript(L.INIT); await ctx.addInitScript(EVT);
    const t0 = { t: Date.now() };
    const reqs = L.trackRequests(ctx, t0);
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    if (L.NET[net]) await cdp.send('Network.emulateNetworkConditions', L.NET[net]);
    if (+cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +cpu });
    await page.goto(url, { waitUntil: 'load', timeout: 120000 });
    await page.waitForSelector('#homeRequests article.card', { timeout: 60000 });
    await page.waitForTimeout(8000);
    const res = { run: i, load: L.hostLoad() };
    res.catalog = await step(page, reqs, 'catalog', () => page.evaluate(() => { const b = [...document.querySelectorAll('nav button, nav a')].find(x => /Каталог/.test(x.textContent)); b ? b.click() : navigate('catalog'); }),
      () => { const c = document.getElementById('catalog'); const r = document.getElementById('catalogRequests'); return c && c.offsetParent !== null && r && r.querySelector('article, .card'); });
    await page.evaluate(() => navigate('home')); await page.waitForTimeout(3000);
    res.card = await step(page, reqs, 'card', () => page.click('#homeRequests article.wish-card'),
      () => { const o = document.getElementById('overlay'); const m = document.getElementById('modal'); return (o && o.classList.contains('show') && m && m.innerText.length > 200) || /request|wish/.test(location.hash) && document.querySelector('.request-page, #requestPage, [data-request-view]'); });
    res.cardState = await page.evaluate(() => ({ hash: location.hash, overlay: document.getElementById('overlay')?.className, modalLen: document.getElementById('modal')?.innerText.length, dom: document.getElementsByTagName('*').length }));
    await page.screenshot({ path: `${process.env.AUDIT_OUT || 'audit-out'}/nav-card-${tag}-${i}.png` }).catch(() => {});
    all.push(res);
    console.log(JSON.stringify(res));
    await browser.close();
  }
  const med = k => L.med(all.map(r => k(r)));
  const summary = { catalogMs: med(r => r.catalog.doneMs), catalogInteraction: med(r => r.catalog.interaction && r.catalog.interaction.dur), catalogReq: med(r => r.catalog.req), catalogKB: med(r => r.catalog.encKB), catalogLt: med(r => r.catalog.ltSum),
    cardMs: med(r => r.card.doneMs), cardInteraction: med(r => r.card.interaction && r.card.interaction.dur), cardReq: med(r => r.card.req), cardKB: med(r => r.card.encKB), cardLt: med(r => r.card.ltSum) };
  console.log('MEDIAN ' + JSON.stringify(summary));
  fs.writeFileSync(`${OUT}/nav-${tag}.json`, JSON.stringify({ args: process.argv.slice(2), all, median: summary }, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
