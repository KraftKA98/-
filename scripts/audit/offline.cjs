// Офлайн-повтор: (a) полностью без сети (navigator.onLine=false), (b) «сеть есть, но API не отвечает» (Supabase недоступен).
const { chromium } = require('playwright');
const L = require('./lib.cjs');
const U = process.env.SITE_URL || require('../../site.config.json').site;
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'], proxy: L.PROXY });
  const ctx = await browser.newContext({ ...L.MOBILE, deviceScaleFactor: 1, serviceWorkers: 'allow', locale: 'ru-RU' });
  let page = await ctx.newPage(); let cdp = await ctx.newCDPSession(page); await L.blockVisitCdp(cdp);
  await page.goto(U, { waitUntil: 'load' });
  await page.waitForSelector('#homeRequests article.card', { timeout: 60000 });
  await page.waitForFunction(async () => { if (!navigator.serviceWorker.controller) return false; const k = await caches.keys(); const c = await caches.open(k[0]); return !!(await c.match(new URL('./', location.href).href)); }, null, { polling: 500, timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2000); await page.close();
  for (const mode of ['offline', 'api-down']) {
    page = await ctx.newPage(); cdp = await ctx.newCDPSession(page);
    const reqs = []; page.on('request', r => reqs.push([Date.now(), r.method(), r.url().replace(/^https:\/\/[^/]+/, '').replace(/\?.*/, '')]));
    if (mode === 'offline') { await ctx.setOffline(true); }
    else { await cdp.send('Network.enable'); await cdp.send('Network.setBlockedURLs', { urls: ['*supabase.co*'] }); }
    const t = Date.now();
    await page.goto(U, { waitUntil: 'load' }).catch(e => console.log('goto', e.message.slice(0, 80)));
    const feedAt = await page.waitForFunction(() => document.querySelector('#homeRequests article.card') ? Math.round(performance.now()) : false, null, { polling: 100, timeout: 20000 }).then(h => h.jsonValue()).catch(() => null);
    await page.waitForTimeout(20000 - (Date.now() - t) > 0 ? 20000 - (Date.now() - t) : 0);
    const st = await page.evaluate(() => ({ onLine: navigator.onLine, cards: document.querySelectorAll('#homeRequests article.card').length, note: (document.getElementById('offlineFeedV156') || {}).textContent || '', feed: (document.getElementById('homeRequests') || {}).innerText.slice(0, 120), fcp: Math.round((performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime || 0) }));
    const api = reqs.filter(r => /supabase|rest\/v1|rpc/.test(r[2]));
    const byName = {}; for (const r of api) byName[r[2]] = (byName[r[2]] || 0) + 1;
    console.log(mode, JSON.stringify({ feedAt, ...st, apiAttempts20s: api.length, byName }));
    await page.screenshot({ path: `${process.env.AUDIT_OUT || 'audit-out'}/offline2-${mode}.png` });
    if (mode === 'offline') await ctx.setOffline(false);
    await page.close();
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
