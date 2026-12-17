// Покрытие JS/CSS на странице (как вкладка Coverage в DevTools): какая доля загруженного кода реально выполнилась / применилась.
// node coverage.cjs <url> <tag> <mobile|desktop> [waitSelector] [action]
const { chromium } = require('playwright');
const fs = require('fs');
const L = require('./lib.cjs');
const [url, tag, prof, sel, action] = process.argv.slice(2);
const OUT = process.env.AUDIT_OUT || require('path').join(process.cwd(), 'audit-out');
function usedBytes(len, fns) {
  const ranges = [];
  for (const f of fns) for (const r of f.ranges) ranges.push(r);
  ranges.sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  const mark = new Uint8Array(len);
  for (const r of ranges) mark.fill(r.count > 0 ? 1 : 0, r.startOffset, Math.min(r.endOffset, len));
  return mark;
}
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'], proxy: L.PROXY });
  const ctx = await browser.newContext({ ...(prof === 'mobile' ? L.MOBILE : L.DESKTOP), serviceWorkers: 'block', locale: 'ru-RU' });
  await L.blockVisit(ctx);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const sheets = {};
  cdp.on('CSS.styleSheetAdded', e => { sheets[e.header.styleSheetId] = e.header; });
  const scripts = {};
  cdp.on('Debugger.scriptParsed', e => { scripts[e.scriptId] = e; });
  await cdp.send('Debugger.enable'); await cdp.send('Profiler.enable');
  await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable'); await cdp.send('CSS.startRuleUsageTracking');
  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  if (sel) await page.waitForSelector(sel, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(6000);
  if (action) { await page.evaluate(action).catch(e => console.log('action err', e.message)); await page.waitForTimeout(4000); }
  const { result } = await cdp.send('Profiler.takePreciseCoverage');
  const { ruleUsage } = await cdp.send('CSS.stopRuleUsageTracking');
  const js = [];
  let totJ = 0, usedJ = 0;
  for (const s of result) {
    const meta = scripts[s.scriptId];
    if (!meta || !/^https?:/.test(s.url)) continue;
    let src = '';
    try { src = (await cdp.send('Debugger.getScriptSource', { scriptId: s.scriptId })).scriptSource; } catch { continue; }
    const mark = usedBytes(src.length, s.functions);
    let used = 0; for (let i = 0; i < mark.length; i++) used += mark[i];
    totJ += src.length; usedJ += used;
    const mods = [];
    const re = /\/\* ([\w.-]+\.js) \*\/\n/g; let m; const marks = [];
    while ((m = re.exec(src))) marks.push([m.index, m[1]]);
    for (let k = 0; k < marks.length; k++) {
      const a = marks[k][0], b = k + 1 < marks.length ? marks[k + 1][0] : src.length;
      let u = 0; for (let i = a; i < b; i++) u += mark[i];
      mods.push({ mod: marks[k][1], size: b - a, used: u, pct: +(100 * u / (b - a)).toFixed(1) });
    }
    js.push({ url: s.url.replace(/^https?:\/\/[^/]+/, '') + (meta.startLine ? ' @line' + meta.startLine : ''), size: src.length, used, unusedPct: +(100 - 100 * used / src.length).toFixed(1), mods });
  }
  const css = {};
  for (const r of ruleUsage) {
    const h = sheets[r.styleSheetId]; if (!h) continue;
    const k = r.styleSheetId;
    css[k] = css[k] || { url: (h.sourceURL || '').replace(/^https?:\/\/[^/]+/, '') || '(inline)', len: h.length, used: 0, rules: 0, usedRules: 0 };
    css[k].rules++; if (r.used) { css[k].usedRules++; css[k].used += r.endOffset - r.startOffset; }
  }
  for (const k of Object.keys(sheets)) if (!css[k]) css[k] = { url: (sheets[k].sourceURL || '').replace(/^https?:\/\/[^/]+/, '') || '(inline)', len: sheets[k].length, used: 0, rules: 0, usedRules: 0 };
  const cssArr = Object.values(css).map(c => ({ ...c, unusedPct: +(100 - 100 * c.used / (c.len || 1)).toFixed(1) }));
  const totC = cssArr.reduce((s, c) => s + c.len, 0), usedC = cssArr.reduce((s, c) => s + c.used, 0);
  const out = { url, prof, action: action || '', js: { total: totJ, used: usedJ, unusedPct: +(100 - 100 * usedJ / totJ).toFixed(1), files: js }, css: { total: totC, used: usedC, unusedPct: +(100 - 100 * usedC / totC).toFixed(1), files: cssArr } };
  fs.writeFileSync(`${OUT}/coverage-${tag}.json`, JSON.stringify(out, null, 1));
  console.log('JS', out.js.total, 'used', out.js.used, 'unused%', out.js.unusedPct);
  for (const f of js) console.log('  ', f.url, f.size, 'unused%', f.unusedPct);
  console.log('CSS', totC, 'used', usedC, 'unused%', out.css.unusedPct);
  for (const c of cssArr) console.log('  ', c.url, c.len, 'rules', c.rules, 'used', c.usedRules, 'unused%', c.unusedPct);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
