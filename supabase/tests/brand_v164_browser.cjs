// ГИММИ 164.3.58 (аудит, п. 005): одно оформление для страниц вне приложения — поисковых и документов.
// Проверяет на 320 и 390 px, в светлой и тёмной теме: общий слой brand-v164.css подключён, шапка в одну строку
// (знак, «Открыть ГИММИ →», кнопка тёмного экрана), у каждой кнопки текст читается (контраст ≥ 4,5),
// кнопка тёмного экрана переключает и запоминает выбор, нет горизонтальной прокрутки и ошибок страницы.
// Запуск: node supabase/tests/brand_v164_browser.cjs (база не нужна — страницы статические).
const { chromium } = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8766), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 600))); };
const PAGES = ['prodavcam/', 'biznesu/', 'category/avto/', 'category/', 'guide/', 'docs.html', 'privacy.html', 'terms.html'];

(async () => {
  const server = await S.serve(PORT);
  const browser = await chromium.launch();
  try {
    for (const width of [320, 390]) for (const scheme of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: scheme });
      for (const path of PAGES) {
        const page = await ctx.newPage(), errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', m => m.type() === 'error' && errors.push(m.text()));
        await page.goto(ORIGIN + path, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        const r = await page.evaluate(() => {
          const rgb = s => (s.match(/[\d.]+/g) || []).map(Number);
          const lum = ([r, g, b]) => [r, g, b].map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
          const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
          const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] > 0.5) return c.slice(0, 3); } return rgb(getComputedStyle(document.body).backgroundColor); };
          const top = document.querySelector('.top,.doc-top'), items = top ? [...top.children].filter(e => !e.hidden) : [];
          const rows = new Set(items.map(e => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2) >> 3));
          const weak = [...document.querySelectorAll('.btn,.pdf,.open,.theme-btn')].filter(e => e.offsetParent).map(e => ({ t: (e.textContent || e.getAttribute('aria-label')).trim().slice(0, 30), k: +ratio(rgb(getComputedStyle(e).color), bgOf(e)).toFixed(2) })).filter(x => x.k < 4.5);
          return {
            brand: [...document.styleSheets].some(s => /brand-v164\.css/.test(s.href || '')),
            oneRow: rows.size === 1, toggle: !!top?.querySelector('.theme-btn:not([hidden])'), open: /Открыть ГИММИ/.test(top?.textContent || ''),
            weak, overflow: document.documentElement.scrollWidth > innerWidth + 1,
            dark: rgb(getComputedStyle(document.body).backgroundColor).slice(0, 3).reduce((a, b) => a + b) < 150
          };
        });
        const tag = `${width} ${scheme} ${path}`;
        check(`${tag}: общий слой оформления подключён`, r.brand);
        check(`${tag}: шапка в одну строку — знак, «Открыть ГИММИ →», тёмный экран`, r.oneRow && r.toggle && r.open, r);
        check(`${tag}: текст всех кнопок читается (контраст ≥ 4,5)`, !r.weak.length, r.weak);
        check(`${tag}: тема как у системы, без горизонтальной прокрутки`, r.dark === (scheme === 'dark') && !r.overflow, r);
        check(`${tag}: нет ошибок страницы`, !errors.length, errors);
        await page.close();
      }
      await ctx.close();
    }
    // Кнопка тёмного экрана на поисковой странице запоминает выбор — и он действует в документах и приложении.
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, colorScheme: 'light' });
    const page = await ctx.newPage();
    await page.goto(ORIGIN + 'prodavcam/', { waitUntil: 'load' });
    await page.click('.top .theme-btn');
    const after = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme, stored: localStorage.getItem('gimi-theme-v78'), pressed: document.querySelector('.top .theme-btn').getAttribute('aria-pressed') }));
    check('«Продавцам»: кнопка включает тёмный экран и запоминает выбор', after.theme === 'dark' && after.stored === 'dark' && after.pressed === 'true', after);
    await page.goto(ORIGIN + 'privacy.html', { waitUntil: 'load' });
    check('документы открываются в выбранном тёмном экране', await page.evaluate(() => document.documentElement.dataset.theme === 'dark'));
    await ctx.close();
    // Система тёмная, а человек выбрал светлый экран: все страницы светлые (документы раньше оставались тёмными).
    const lightCtx = await browser.newContext({ viewport: { width: 390, height: 800 }, colorScheme: 'dark' });
    await lightCtx.addInitScript(() => localStorage.setItem('gimi-theme-v78', 'light'));
    for (const path of ['privacy.html', 'docs.html', 'prodavcam/', 'category/avto/']) {
      const p = await lightCtx.newPage();
      await p.goto(ORIGIN + path, { waitUntil: 'load' });
      const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
      check(`система тёмная, выбран светлый экран: ${path} светлая`, bg === 'rgb(244, 241, 232)', bg);
      await p.close();
    }
    await lightCtx.close();
  } finally {
    await browser.close();
    server.close?.();
  }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
