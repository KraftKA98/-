// Главная и лента желаний: обычное и медленное соединение, сбой загрузки фото. Боевая база — только чтение как гость.
require('./prod-guard.cjs'); // CL2-FIX-04: без GIMMI_ALLOW_PROD=1 рабочий проект недоступен
const { chromium, devices } = require('playwright');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const ROOT = process.argv[2], PORT = 8797;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
let ok = 0, bad = 0; const check = (n, c, d = '') => { c ? ok++ : bad++; console.log((c ? '  ok  ' : 'FAIL  ') + n + (c ? '' : ' — ' + JSON.stringify(d).slice(0, 500))); };
async function visit(browser, { desktop, slow, photos }) {
  const ctx = await browser.newContext({ ...(desktop ? { viewport: { width: 1440, height: 900 } } : devices['iPhone 13']), serviceWorkers: 'block', locale: 'ru-RU' });
  await ctx.addInitScript(() => { window.__seen = new Set(); const grab = () => { const c = document.getElementById('homeFeedCountV231'); if (c && c.textContent) window.__seen.add(c.textContent); }; new MutationObserver(grab).observe(document, { subtree: true, childList: true, characterData: true }); });
  await ctx.route('https://vpgzqrwjttyasympoxjm.supabase.co/**', async route => {
    const u = route.request().url();
    if (route.request().method() !== 'GET' && !/\/rpc\/|object\/sign/.test(u)) return route.abort();
    if (slow && /\/rest\/v1\/requests/.test(u)) await new Promise(r => setTimeout(r, 2500));
    if (photos === 'hang' && /storage\/v1\//.test(u)) return; // фото «висит»: сервер не отвечает
    if (photos === 'broken' && /storage\/v1\//.test(u)) return route.abort();
    return route.continue();
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 120)));
  await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof db !== 'undefined' && !!db, null, { timeout: 20000 });
  return { ctx, page, errs };
}
(async () => {
  await new Promise(r => server.listen(PORT, r));
  const browser = await chromium.launch();
  for (const desktop of [false, true]) {
    const tag = desktop ? 'десктоп' : 'телефон';
    for (const slow of [false, true]) {
      const { ctx, page, errs } = await visit(browser, { desktop, slow });
      await page.waitForFunction(() => /Найдено желаний/.test(document.getElementById('homeFeedCountV231')?.textContent || ''), null, { timeout: 40000 }).catch(() => {});
      const seen = await page.evaluate(() => [...window.__seen]);
      check(`${tag}, ${slow ? 'медленное' : 'обычное'} соединение: служебного текста про «следующую страницу» нет`, seen.length > 0 && !seen.some(t => /проверяем|Загружено желаний|страниц/.test(t)) && seen.some(t => /Найдено желаний/.test(t)), seen);
      if (!slow) {
        const tiles = await page.evaluate(() => [...document.querySelectorAll('.home-paths-v32 .home-path-v32')].map(b => ({ name: b.querySelector('strong')?.innerText, note: b.querySelector('small')?.innerText, icon: !!b.querySelector('svg,.line-icon-v56'), w: b.getBoundingClientRect().width, fits: b.scrollWidth <= b.clientWidth + 1 })));
        const names = tiles.map(t => t.name);
        check(`${tag}: на главной «Совместные покупки» и «Идём вместе», плитки «Вместе» нет`, names.includes('Совместные покупки') && names.includes('Идём вместе') && !names.includes('Вместе') && tiles.every(t => t.icon && t.fits), tiles);
        check(`${tag}: у «Идём вместе» пояснение про футбол, книжный клуб, кино`, /футбол, книжный клуб, кино/i.test(tiles.find(t => t.name === 'Идём вместе')?.note || ''), tiles);
        const want = await page.evaluate(() => { const w = document.querySelector('.bottom .want-dock-v66'); return w ? w.innerText.trim() : (document.querySelector('.want-dock-v66')?.innerText || '').trim(); });
        check(`${tag}: основная кнопка «Хочу» не изменилась`, /Хочу/.test(want) || desktop, want);
        await page.evaluate(() => document.querySelector('.home-paths-v32').scrollIntoView({ block: 'center' })); await page.waitForTimeout(400);
        await page.screenshot({ path: `home105-${desktop ? 'd' : 'm'}.png` });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        check(`${tag}: главная без горизонтальной прокрутки`, !overflow);
      }
      check(`${tag}, ${slow ? 'медленное' : 'обычное'}: ошибок JavaScript нет`, errs.length === 0, errs);
      await ctx.close();
    }
    // Фото: подпись ссылок зависла, затем сами картинки не грузятся
    for (const photos of ['hang', 'broken']) {
      const { ctx, page } = await visit(browser, { desktop, photos });
      await page.waitForFunction(() => typeof requests !== 'undefined' && requests.some(r => (r.image_paths || []).length), null, { timeout: 30000 }).catch(() => {});
      const id = await page.evaluate(() => requests.find(r => (r.image_paths || []).length)?.id);
      if (!id) { check(`${tag}: есть желание с фото для проверки`, false); await ctx.close(); continue; }
      await page.evaluate(wish => showRequest(wish), id).catch(() => {});
      await page.waitForTimeout(800);
      let gallery = await page.locator('.overlay.show .request-photo-gallery').count();
      if (!gallery) { await page.evaluate(wish => { const c = document.querySelector(`[data-request-id="${wish}"], [data-on-click*="${wish}"]`); c?.click(); }, id); await page.waitForTimeout(1200); gallery = await page.locator('.overlay.show .request-photo-gallery').count(); }
      if (!gallery) { check(`${tag}: карточка желания с фото открылась`, false, id); await ctx.close(); continue; }
      const text = () => page.evaluate(() => { const g = document.querySelector('.overlay.show .request-photo-gallery'); return { before: getComputedStyle(g, '::before').content, retry: !!g.querySelector('.photo-retry-gallery-v51'), shown: [...g.querySelectorAll('a')].filter(a => !a.hidden).length }; });
      const first = await text();
      await page.waitForFunction(() => !!document.querySelector('.overlay.show .request-photo-gallery .photo-retry-gallery-v51'), null, { timeout: 30000 }).catch(() => {});
      const last = await text();
      check(`${tag}: фото ${photos === 'hang' ? 'зависло (сервер не отвечает)' : 'не загрузилось (ошибка сети)'} — вместо бесконечного «Загружаем фото…» заглушка и «Повторить»`, /Фото не загрузились/.test(last.before) && last.retry && last.shown === 0, { first, last });
      await page.locator('.overlay.show .request-photo-gallery').scrollIntoViewIfNeeded(); await page.screenshot({ path: `photo105-${photos}-${desktop ? 'd' : 'm'}.png` });
      await ctx.close();
    }
  }
  await browser.close(); server.close();
  console.log(`\nИтого: пройдено ${ok}, не пройдено ${bad}`);
})();
