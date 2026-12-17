// Холодная загрузка (пустой кэш, новый профиль) с эмуляцией сети и процессора через CDP.
// node cold.cjs <mobile|desktop> <none|slow4g|slow3g> <cpuRate> <runs> <url> <tag> [feedSelector]
const { chromium } = require('playwright');
const fs = require('fs');
const L = require('./lib.cjs');
const [prof, net, cpu, runs, url, tag, feedSel] = process.argv.slice(2);
const OUT = process.env.AUDIT_OUT || require('path').join(process.cwd(), 'audit-out');
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const results = [];
  for (let i = 1; i <= +runs; i++) {
    const browser = await chromium.launch({ args: ['--no-sandbox'], proxy: L.PROXY });
    const bench = await L.benchmark(browser);
    const load0 = L.hostLoad();
    const ctx = await browser.newContext({ ...(prof === 'mobile' ? L.MOBILE : L.DESKTOP), serviceWorkers: 'allow', locale: 'ru-RU' });
    await ctx.addInitScript(L.INIT);
    const t0 = { t: Date.now() };
    const reqs = L.trackRequests(ctx, t0);
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await L.blockVisitCdp(cdp);
    await cdp.send('Performance.enable');
    if (L.NET[net]) await cdp.send('Network.emulateNetworkConditions', L.NET[net]);
    if (+cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +cpu });
    t0.t = Date.now();
    await page.goto(url, { waitUntil: 'load', timeout: 120000 });
    const loadWall = Date.now() - t0.t;
    let feed = null;
    if (feedSel) feed = await page.waitForFunction(s => document.querySelector(s) ? Math.round(performance.now()) : false, feedSel, { polling: 100, timeout: 60000 }).then(h => h.jsonValue()).catch(() => null);
    await page.waitForTimeout(6000);
    const m = await page.evaluate(() => {
      const n = performance.getEntriesByType('navigation')[0] || {};
      const p = window.__perf;
      const tbt = p.lt.filter(x => x[0] >= p.fcp).reduce((s, x) => s + Math.max(0, x[1] - 50), 0);
      const ltAll = p.lt.reduce((s, x) => s + x[1], 0);
      const lastLt = p.lt.length ? Math.max(...p.lt.map(x => x[0] + x[1])) : 0;
      return { ttfb: Math.round(n.responseStart), dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd),
        fcp: Math.round(p.fcp), lcp: Math.round(p.lcp), lcpEl: p.lcpEl, cls: +p.cls.toFixed(3), longTasks: p.lt.length, ltSum: ltAll, tbtLike: tbt, lastLongTaskEnd: lastLt,
        longest: p.lt.length ? Math.max(...p.lt.map(x => x[1])) : 0, dom: document.getElementsByTagName('*').length,
        build: (document.querySelector('meta[name=gimmi-build]') || {}).content, sw: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
        resources: performance.getEntriesByType('resource').length };
    });
    const pm = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
    const sum = L.summarize(reqs);
    const r = { run: i, prof, net, cpu: +cpu, bench, load0, load1: L.hostLoad(), loadWall, feed, ...m,
      heapMB: +(pm.JSHeapUsedSize / 1048576).toFixed(1), nodes: pm.Nodes, scriptS: +pm.ScriptDuration.toFixed(2), taskS: +pm.TaskDuration.toFixed(2), layoutS: +pm.LayoutDuration.toFixed(2), styleS: +pm.RecalcStyleDuration.toFixed(2),
      req: sum.n, encKB: Math.round(sum.enc / 1024), by: sum.by, hosts: sum.hosts, supa: sum.supa };
    results.push(r);
    fs.writeFileSync(`${OUT}/${tag}-${i}-reqs.json`, JSON.stringify(reqs, null, 1));
    console.log(JSON.stringify(r));
    await browser.close();
  }
  const keys = ['bench', 'ttfb', 'fcp', 'lcp', 'cls', 'dcl', 'load', 'feed', 'longTasks', 'ltSum', 'tbtLike', 'lastLongTaskEnd', 'longest', 'dom', 'heapMB', 'scriptS', 'taskS', 'req', 'encKB'];
  const med = Object.fromEntries(keys.map(k => [k, L.med(results.map(r => r[k]))]));
  console.log('MEDIAN ' + JSON.stringify(med));
  fs.writeFileSync(`${OUT}/${tag}.json`, JSON.stringify({ args: process.argv.slice(2), results, median: med }, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
