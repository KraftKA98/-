// 164.3.60 (аудит, п. 013): профиль на широком экране — боковое меню, как в «Моих делах»; на телефоне — прежняя колонка.
const { chromium } = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8717), ORIGIN = `http://localhost:${PORT}/`;
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('FAIL  ' + name + ' — ' + extra); } };
(async () => {
  const server = await S.serve(PORT); const browser = await chromium.launch(); const u = S.addUser('layout13');
  try {
    for (const [w, h, wide] of [[1440, 900, true], [390, 844, false]]) {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: u, context: { viewport: { width: w, height: h } } });
      const page = await st.ctx.newPage(); await page.goto(ORIGIN, { waitUntil: 'load' });
      await page.waitForFunction(() => typeof navigate === 'function' && typeof user !== 'undefined' && user, null, { timeout: 30000 });
      await page.evaluate(() => navigate('profile'));
      await page.waitForFunction(() => document.querySelector('#profile .account-nav164'), null, { timeout: 15000 });
      const r = await page.evaluate(() => {
        const nav = document.getElementById('workNav'), inner = document.querySelector('#profile .account-nav164');
        const vis = e => !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
        const prof = document.getElementById('profile').getBoundingClientRect();
        return { nav: vis(nav), inner: vis(inner), current: nav.querySelector('[aria-current=page]')?.dataset.work, overlap: vis(nav) && nav.getBoundingClientRect().right > prof.left, scroll: document.documentElement.scrollWidth > innerWidth };
      });
      if (wide) {
        check('1440: боковое меню видно в профиле', r.nav);
        check('1440: дубль разделов в колонке скрыт', !r.inner);
        check('1440: «Профиль» отмечен в меню', r.current === 'profile', r.current);
        check('1440: меню не наезжает на колонку', !r.overlap);
        await page.evaluate(() => navigate('activity')); await page.waitForFunction(() => mode === 'activity');
        check('1440: в «Моих делах» отметка «Профиль» снята', !(await page.evaluate(() => document.querySelector('#workNav [aria-current=page]'))));
      } else {
        check('390: бокового меню нет', !r.nav);
        check('390: разделы видны в колонке профиля', r.inner);
      }
      check(`${w}: нет прокрутки вбок`, !r.scroll);
      check(`${w}: нет ошибок страницы`, !st.pageErrors.length, st.pageErrors.join('; '));
      await st.ctx.close();
    }
  } finally { await browser.close(); server.close?.(); }
  console.log(`profile_layout_v164: пройдено ${pass}, не пройдено ${fail}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
