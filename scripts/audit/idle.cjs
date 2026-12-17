// Фоновая работа главной «в простое»: таймеры, rAF, MutationObserver, CSS-анимации, CPU процесса страницы за окно 10 с.
// node idle.cjs <url> <tag> <mobile|desktop> [open-wishframe|reduce|scroll-feed|none] [baseUrlForLocal]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const L = require('./lib.cjs');
const [url, tag, prof, mode = 'none', localRoot = require('path').resolve(__dirname, '../..')] = process.argv.slice(2);
const OUT = process.env.AUDIT_OUT || require('path').join(process.cwd(), 'audit-out');
const WINDOW = 10000;
const INSTR = () => {
  const S = window.__idle = { on: false, raf: {}, int: {}, tmo: {}, mo: {}, moCreated: 0, ioCreated: 0, roCreated: 0, intActive: 0, intCreated: 0 };
  const where = () => { const st = (new Error().stack || '').split('\n').slice(3, 5).map(s => s.trim().replace(/^at /, '')).join(' < '); return st.slice(0, 220); };
  const bump = (o, k, n = 1) => { if (S.on) o[k] = (o[k] || 0) + n; };
  const rAF = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = function (cb) { const w = where(); return rAF(t => { bump(S.raf, w); return cb(t); }); };
  const sI = window.setInterval.bind(window), cI = window.clearInterval.bind(window);
  const live = new Map();
  window.setInterval = function (cb, ms, ...a) { const w = where() + ' [' + ms + 'ms]'; S.intCreated++; const id = sI(function () { bump(S.int, w); return typeof cb === 'function' ? cb.apply(this, a) : eval(cb); }, ms); live.set(id, w); return id; };
  window.clearInterval = function (id) { live.delete(id); return cI(id); };
  S.liveIntervals = () => [...live.values()];
  const sT = window.setTimeout.bind(window);
  window.setTimeout = function (cb, ms, ...a) { const w = where() + ' [' + (ms | 0) + 'ms]'; return sT(function () { bump(S.tmo, w); return typeof cb === 'function' ? cb.apply(this, a) : undefined; }, ms); };
  const MO = window.MutationObserver;
  window.MutationObserver = class extends MO { constructor(cb) { const w = where(); S.moCreated++; super((recs, obs) => { bump(S.mo, w); return cb(recs, obs); }); } };
  const IO = window.IntersectionObserver; if (IO) window.IntersectionObserver = class extends IO { constructor(cb, o) { S.ioCreated++; super(cb, o); } };
  const RO = window.ResizeObserver; if (RO) window.ResizeObserver = class extends RO { constructor(cb) { S.roCreated++; super(cb); } };
};
function procCpu(pid) { try { const f = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' '); return (+f[11] + +f[12]) / 100; } catch { return 0; } }
function descendants(root) {
  const all = fs.readdirSync('/proc').filter(x => /^\d+$/.test(x));
  const par = {}, cmd = {};
  for (const p of all) { try { par[p] = fs.readFileSync(`/proc/${p}/stat`, 'utf8').split(') ')[1].split(' ')[1]; cmd[p] = fs.readFileSync(`/proc/${p}/cmdline`, 'utf8').replace(/\0/g, ' '); } catch {} }
  const out = []; const q = [String(root)];
  while (q.length) { const x = q.shift(); for (const p of all) if (par[p] === x) { out.push({ pid: p, type: (cmd[p].match(/--type=([\w-]+)/) || [, 'browser'])[1] }); q.push(p); } }
  return out;
}
// Сопоставить «файл:строка:столбец» с модулем внутри bundle-*.js (по меткам /* file.js */).
const bundleCache = {};
function moduleOf(frame) {
  const m = frame.match(/\/(bundle-\d+-[0-9a-f]{10}\.js):(\d+):(\d+)/);
  if (!m) { const h = frame.match(/\/-\/(\?[^:]*)?:(\d+):(\d+)|\/(index\.html)?:(\d+):(\d+)/); return h ? 'index.html (встроенный скрипт)' : (frame.match(/\/([\w.-]+\.js)/) || [, '?'])[1]; }
  const file = path.join(localRoot, m[1]);
  if (!bundleCache[file]) { try { bundleCache[file] = fs.readFileSync(file, 'utf8'); } catch { return m[1]; } }
  const src = bundleCache[file]; const lines = src.split('\n');
  let off = 0; for (let i = 0; i < +m[2] - 1; i++) off += lines[i].length + 1; off += +m[3] - 1;
  const re = /\/\* ([\w.-]+\.js) \*\/\n/g; let mm, last = m[1];
  while ((mm = re.exec(src)) && mm.index <= off) last = mm[1];
  return last;
}
(async () => {
  const MARK = 'cl2perf' + process.pid + Date.now();
  const browser = await chromium.launch({ args: ['--no-sandbox', '--cl2-marker=' + MARK], proxy: url.startsWith('https') ? L.PROXY : undefined });
  const rootPid = fs.readdirSync('/proc').filter(x => /^\d+$/.test(x)).find(p => { try { const c = fs.readFileSync(`/proc/${p}/cmdline`, 'utf8'); return c.includes(MARK) && !c.includes('--type='); } catch { return false; } });
  const ctx = await browser.newContext({ ...(prof === 'mobile' ? L.MOBILE : L.DESKTOP), serviceWorkers: 'block', locale: 'ru-RU', reducedMotion: mode === 'reduce' ? 'reduce' : 'no-preference' });
  if (url.startsWith('https')) await L.blockVisit(ctx);
  await ctx.addInitScript(INSTR);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(12000); // стартовая работа закончилась
  if (mode === 'open-wishframe') { await page.click('#wishFrameBtnV157').catch(e => console.log('click err', e.message)); await page.waitForTimeout(1500); }
  if (mode === 'scroll-feed') { await page.evaluate(() => document.getElementById('homeRequests')?.scrollIntoView()); await page.waitForTimeout(1500); }
  const procs = rootPid ? [{ pid: rootPid, type: 'browser' }, ...descendants(rootPid)] : [];
  const cpu0 = Object.fromEntries(procs.map(p => [p.pid, procCpu(p.pid)]));
  const pm0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  await page.evaluate(() => { window.__idle.on = true; });
  const t = Date.now();
  await page.waitForTimeout(WINDOW);
  const dt = (Date.now() - t) / 1000;
  const S = await page.evaluate(() => { const s = window.__idle; s.on = false; return { raf: s.raf, int: s.int, tmo: s.tmo, mo: s.mo, moCreated: s.moCreated, ioCreated: s.ioCreated, roCreated: s.roCreated, intCreated: s.intCreated, live: s.liveIntervals() }; });
  const pm1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  const cpuBy = {};
  for (const p of procs) cpuBy[p.type] = +((cpuBy[p.type] || 0) + procCpu(p.pid) - (cpu0[p.pid] || 0)).toFixed(2);
  const anims = await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').map(a => {
    const el = a.effect && a.effect.target; const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    const timing = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : {};
    return { name: a.animationName || a.transitionProperty || a.constructor.name, el: el ? (el.tagName + (el.id ? '#' + el.id : '') + '.' + String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).split(' ').slice(0, 2).join('.')) : '', infinite: timing.iterations === Infinity, inView: r ? (r.bottom > 0 && r.top < innerHeight && r.width > 0 && r.height > 0) : null };
  }));
  const agg = o => Object.entries(o).map(([k, v]) => ({ where: k, mod: moduleOf(k), perSec: +(v / dt).toFixed(1) })).sort((a, b) => b.perSec - a.perSec);
  const tot = o => +(Object.values(o).reduce((s, v) => s + v, 0) / dt).toFixed(1);
  const res = { url, prof, mode, windowS: dt, load: L.hostLoad(),
    cpuSecPer10s: cpuBy, mainThread: { taskS: +(pm1.TaskDuration - pm0.TaskDuration).toFixed(3), scriptS: +(pm1.ScriptDuration - pm0.ScriptDuration).toFixed(3), layoutS: +(pm1.LayoutDuration - pm0.LayoutDuration).toFixed(3), styleS: +(pm1.RecalcStyleDuration - pm0.RecalcStyleDuration).toFixed(3), layouts: pm1.LayoutCount - pm0.LayoutCount, styleRecalcs: pm1.RecalcStyleCount - pm0.RecalcStyleCount },
    heapMB: +(pm1.JSHeapUsedSize / 1048576).toFixed(1), nodes: pm1.Nodes, domEls: await page.evaluate(() => document.getElementsByTagName('*').length),
    perSec: { raf: tot(S.raf), interval: tot(S.int), timeout: tot(S.tmo), mutationCb: tot(S.mo) },
    created: { intervals: S.intCreated, liveIntervals: S.live.length, mutationObservers: S.moCreated, intersectionObservers: S.ioCreated, resizeObservers: S.roCreated },
    animations: { running: anims.length, infinite: anims.filter(a => a.infinite).length, inView: anims.filter(a => a.inView).length, list: anims },
    raf: agg(S.raf), interval: agg(S.int), timeout: agg(S.tmo).slice(0, 15), mo: agg(S.mo).slice(0, 15), liveIntervals: S.live.map(w => ({ where: w, mod: moduleOf(w) })) };
  fs.writeFileSync(`${OUT}/idle-${tag}.json`, JSON.stringify(res, null, 1));
  console.log(JSON.stringify({ tag, cpu: res.cpuSecPer10s, main: res.mainThread, perSec: res.perSec, created: res.created, anim: { running: res.animations.running, infinite: res.animations.infinite, inView: res.animations.inView }, heapMB: res.heapMB, dom: res.domEls }));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
