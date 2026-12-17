// Общие помощники замеров (CL2-PERF). Только чтение живого сайта: GET-страницы; запрос учёта визитов блокируется.
const fs = require('fs');
const os = require('os');
// Прокси для живого сайта (если нужен в вашей среде): AUDIT_PROXY=http://хост:порт. Без переменной — прямое соединение.
const PROXY = process.env.AUDIT_PROXY ? { server: process.env.AUDIT_PROXY } : undefined;
const MOBILE = { viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36' };
const DESKTOP = { viewport: { width: 1350, height: 940 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false };
const NET = {
  none: null,
  slow4g: { offline: false, latency: 562.5, downloadThroughput: 1474.56 * 1024 / 8, uploadThroughput: 675 * 1024 / 8 }, // = DevTools «Slow 4G» (бывш. «Fast 3G»), как в Lighthouse
  slow3g: { offline: false, latency: 2000, downloadThroughput: 400 * 1024 / 8, uploadThroughput: 400 * 1024 / 8 }       // = DevTools «Slow 3G»
};
function hostLoad() { return os.loadavg().map(x => +x.toFixed(2)); }
// Грубый индекс машины: сколько мс занимает фиксированный цикл в чистой странице (без замедления). Меньше — быстрее.
async function benchmark(browser) {
  const p = await browser.newPage();
  const ms = await p.evaluate(() => { const t = performance.now(); let s = 0; for (let i = 0; i < 3e7; i++) s += i % 7; window.__s = s; return performance.now() - t; });
  await p.close();
  return Math.round(ms);
}
const INIT = () => {
  window.__perf = { lcp: 0, fcp: 0, cls: 0, lt: [], lcpEl: '' };
  try {
    new PerformanceObserver(l => { for (const e of l.getEntries()) { window.__perf.lcp = e.startTime; const el = e.element; window.__perf.lcpEl = el ? (el.tagName + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '')) + ' «' + String(el.textContent || '').trim().slice(0, 40) + '»' : ''; } }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') window.__perf.fcp = e.startTime; }).observe({ type: 'paint', buffered: true });
    new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__perf.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__perf.lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true });
  } catch (e) { window.__perf.err = String(e); }
};
async function blockVisit(ctx) {
  // Учёт визитов (AUD-080) не трогаем: наши тестовые заходы не должны попадать в статистику владельца.
  await ctx.route(/gimmi_visit_v156|gimmi_utm_attach_v156|gimi_wish_view_v143/, r => r.fulfill({ status: 204, body: '' }));
}
// Вариант без перехвата (ctx.route отключает HTTP-кэш в Playwright): блокировка через CDP на уровне страницы.
async function blockVisitCdp(cdp) { await cdp.send('Network.enable'); await cdp.send('Network.setBlockedURLs', { urls: ['*gimmi_visit_v156*', '*gimmi_utm_attach_v156*', '*gimi_wish_view_v143*'] }); }
function classify(url, type) {
  if (/supabase\.co/.test(url)) return 'supabase';
  if (/\.woff2?(\?|$)/.test(url)) return 'font';
  if (type === 'script' || /\.js(\?|$)/.test(url)) return 'js';
  if (type === 'stylesheet' || /\.css(\?|$)/.test(url)) return 'css';
  if (type === 'document') return 'html';
  if (type === 'image' || /\.(png|jpe?g|webp|avif|svg|gif)(\?|$)/.test(url)) return 'img';
  return 'other';
}
function trackRequests(ctx, t0ref) {
  const list = [];
  ctx.on('requestfinished', async req => {
    let sizes = null, timing = null;
    try { sizes = await req.sizes(); } catch {}
    try { timing = req.timing(); } catch {}
    const resp = await req.response().catch(() => null);
    list.push({ url: req.url(), method: req.method(), type: req.resourceType(), cls: classify(req.url(), req.resourceType()),
      status: resp ? resp.status() : 0, fromSW: resp ? resp.fromServiceWorker() : false, sw: !!req.serviceWorker(),
      enc: sizes ? sizes.responseBodySize + sizes.responseHeadersSize : 0, body: sizes ? sizes.responseBodySize : 0,
      start: timing ? timing.startTime : 0, end: timing && timing.responseEnd > 0 ? timing.startTime + timing.responseEnd : 0,
      at: Date.now() - t0ref.t });
  });
  ctx.on('requestfailed', req => list.push({ url: req.url(), method: req.method(), type: req.resourceType(), cls: classify(req.url(), req.resourceType()), failed: req.failure() && req.failure().errorText, at: Date.now() - t0ref.t }));
  return list;
}
function summarize(list) {
  const by = {};
  for (const r of list) { const k = r.cls; by[k] = by[k] || { n: 0, enc: 0 }; by[k].n++; by[k].enc += r.enc || 0; }
  const hosts = {}; for (const r of list) { try { const h = new URL(r.url).host; hosts[h] = (hosts[h] || 0) + 1; } catch {} }
  const supa = list.filter(r => r.cls === 'supabase' && r.method !== 'OPTIONS').map(r => r.method + ' ' + r.url.replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, '') + ' @' + r.at + 'ms');
  return { n: list.length, enc: list.reduce((s, r) => s + (r.enc || 0), 0), by, hosts, supa };
}
const med = a => { const s = a.filter(x => typeof x === 'number' && isFinite(x)).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
module.exports = { blockVisitCdp, PROXY, MOBILE, DESKTOP, NET, INIT, hostLoad, benchmark, blockVisit, trackRequests, summarize, med, classify };
