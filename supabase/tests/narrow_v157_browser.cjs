// CL2-FIX-14: на 320×568 у вошедшего пользователя с непрочитанными уведомлениями (99+) страница не шире экрана.
// Запуск: STAND_DB=gimi_ci STAND_PORT=8157 node supabase/tests/narrow_v157_browser.cjs
require('./prod-guard.cjs');
const { chromium } = require('playwright');
const S = require('./stand.cjs');
const PORT = +process.env.STAND_PORT || 8157;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 600))); };
(async () => {
  S.serve(PORT, '/gimi/');
  const browser = await chromium.launch();
  try {
    const u = S.addUser('narrow' + Date.now());
    for (let i = 0; i < 120; i++) S.admin(`insert into public.notifications (recipient_id, title, body) values (${S.q(u.id)}, 'Тест', 'Тест')`);
    const st = await S.openBrowser(browser, { origin: `http://localhost:${PORT}/gimi/`, startAs: u, context: { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } });
    /* CL2-FIX-09: желание другого покупателя без профиля продавца. */
    const buyer = S.addUser('nbuyer' + Date.now());
    const rid = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${S.q(buyer.id)}, 'Робот-пылесос', 'Новый', 'Бытовая техника', 'Екатеринбург', 20000) returning id`);
    const page = await st.open();
    await page.waitForFunction(() => document.getElementById('unreadBadge')?.style.display !== 'none', null, { timeout: 10000 }).catch(() => {});
    check('счётчик уведомлений показан', await page.evaluate(() => getComputedStyle(document.getElementById('unreadBadge')).display !== 'none'));
    for (const pg of ['home', 'catalog', 'activity', 'chats', 'profile']) {
      if (pg !== 'home') { await page.evaluate(p => navigate(p), pg); await page.waitForFunction(() => !document.querySelector('.page.active [aria-busy="true"]'), null, { timeout: 4000 }).catch(() => {}); }
      const r = await page.evaluate(() => ({ W: innerWidth, sw: document.documentElement.scrollWidth, header: Math.round(document.querySelector('.app > header').scrollWidth) }));
      check(`320 px, ${pg}: нет горизонтальной прокрутки`, r.sw <= r.W && r.header <= r.W, r);
    }
    const bell = await page.evaluate(() => { const b = document.querySelector('header button[aria-label="Уведомления"]').getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; });
    check('колокольчик не меньше 40 px (зона нажатия)', bell.w >= 40 && bell.h >= 40, bell);
    await page.evaluate(() => navigate('home'));
    const before = st.errors.length;
    await page.evaluate(id => showRequest(id), rid);
    await page.waitForFunction(() => { const s = document.querySelector('.overlay.show .buyer-identity-v50 small'); return s && !/Загружаем/.test(s.textContent); }, null, { timeout: 8000 }).catch(() => {});
    check('карточка чужого желания открылась', await page.evaluate(() => document.querySelector('.overlay.show') !== null));
    check('FIX-09: открытие карточки без ошибок 4xx у стенда', st.errors.length === before, st.errors.slice(before));
    /* Аудит 116, п. 644: у покупателя без продаж тоже есть имя — раньше стояло «Покупатель». */
    check('FIX-09: блок покупателя показан — с именем', await page.evaluate(() => /Тест nbuyer\d+.*Пока нет отзывов о покупателе/.test(document.querySelector('.overlay.show .buyer-identity-v50')?.textContent || '')), await page.evaluate(() => document.querySelector('.overlay.show .buyer-identity-v50')?.textContent));
    check('стенд: нет ошибок страницы', !st.pageErrors.length, st.pageErrors);
  } finally { await browser.close(); }
  console.log(`\nnarrow_v157_browser.cjs: пройдено ${passed}, ошибок ${failed}`);
  process.exit(failed ? 1 : 0);
})();
