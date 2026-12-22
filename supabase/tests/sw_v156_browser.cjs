// ГИММИ 156 (AUD-015): служебный скрипт.
// Установка кладёт в кэш оболочку и все собранные файлы из version.json; повторное открытие берёт их из кэша;
// раздел по требованию (file.js?v=<сборка>) кэшируется; без сети открывается главная с сохранённой лентой и пометкой.
// Нужна собранная страница (node build.mjs). Запуск: STAND_DB=gimi_ci STAND_PORT=8791 node supabase/tests/sw_v156_browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./stand.cjs');

(async () => {
  const port = Number(process.env.STAND_PORT || 9158), origin = 'http://localhost:' + port + '/';
  const manifest = JSON.parse(fs.readFileSync(path.join(S.ROOT, 'version.json'), 'utf8'));
  const server = await S.serve(port);
  const stamp = Date.now().toString(36);
  const buyer = S.addUser('sw' + stamp);
  S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${S.q(buyer.id)}, 'Лента без сети ${stamp}', 'Состояние: Новое', 'Телефоны и аксессуары', 'Екатеринбург', 9000) returning id`);
  const browser = await chromium.launch();
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log('ok  ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + String(e.message || e).split('\n')[0].slice(0, 300)); } };
  try {
    const st = await S.openBrowser(browser, { origin, context: { serviceWorkers: 'allow' } });
    // Без сети: запросы к API стенда (они перехватываются в браузере) тоже обрываются.
    let off = false;
    await st.ctx.route(/supabase\.co/, route => (off ? route.abort('internetdisconnected') : route.fallback()));
    const offline = async value => { off = value; await st.ctx.setOffline(value); };
    const page = await st.ctx.newPage();
    page.on('pageerror', e => st.pageErrors.push(e.message));
    await page.goto(origin);
    await page.waitForSelector('#homeRequests .wish-card', { timeout: 30000 });
    const cachedNames = () => page.evaluate(async () => { const out = []; for (const key of await caches.keys()) { const c = await caches.open(key); for (const r of await c.keys()) out.push(new URL(r.url).pathname.split('/').pop() + new URL(r.url).search); } return out; });
    let names = [];
    for (let i = 0; i < 60; i++) { names = await cachedNames().catch(() => []); if (names.includes('') && manifest.assets.every(a => names.includes(a))) break; await page.waitForTimeout(500); }

    await check('установка: в кэше оболочка и все собранные файлы из version.json', async () => {
      assert(names.includes(''), 'нет оболочки: ' + names.join(', '));
      for (const a of manifest.assets) assert(names.includes(a), 'нет ' + a);
      assert(names.includes('offline.html'));
      assert(names.some(n => /^supabase-js-\d+\.\d+\.\d+\.js$/.test(n)), 'нет клиента Supabase');
    });

    const fromWorker = [], fromNet = [];
    page.on('response', r => { const u = new URL(r.url()); if (u.origin + '/' === origin && /bundle-\d+-[0-9a-f]{10}\.(js|css)$/.test(u.pathname)) (r.fromServiceWorker() ? fromWorker : fromNet).push(u.pathname); });
    await page.reload();
    await page.waitForSelector('#homeRequests .wish-card', { timeout: 30000 });
    await check('повторное открытие: страница под управлением служебного скрипта, собранные файлы из кэша', async () => {
      assert(await page.evaluate(() => !!navigator.serviceWorker.controller));
      assert(fromWorker.length >= manifest.assets.length - 1, 'из кэша: ' + fromWorker.length + ', из сети: ' + fromNet.join(', '));
      assert.deepEqual(fromNet, []);
    });

    await check('раздел по требованию кэшируется по имени с отпечатком', async () => {
      await page.evaluate(() => gimmiCore.lazy('alice-v146.js', () => window.openAliceV146));
      // 164.3.35 (п. 104): раздел грузится по имени с отпечатком из <meta name="gimmi-lazy">.
      const name = await page.evaluate(() => (document.querySelector('meta[name=gimmi-lazy]').content.match(/alice-v146\.js=([0-9a-f]{10})/) || [])[1]).then(h => h && 'alice-v146-' + h + '.js');
      assert.match(name || '', /^alice-v146-[0-9a-f]{10}\.js$/);
      for (let i = 0; i < 20 && !(await cachedNames()).includes(name); i++) await page.waitForTimeout(250);
      assert((await cachedNames()).includes(name));
    });

    await check('без сети: главная открывается, лента из сохранённой копии с пометкой «нет сети»', async () => {
      await page.evaluate(() => sessionStorage.removeItem('gimmi_boot_v156'));   // стартовая копия живёт 2 минуты
      await offline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#offlineFeedV156', { timeout: 30000 });
      assert.match(await page.locator('#offlineFeedV156').textContent(), /Нет сети/);
      await page.locator('#homeRequests .wish-card', { hasText: 'Лента без сети ' + stamp }).waitFor({ timeout: 15000 });
      assert.equal(await page.locator('h1').count(), 1, 'заголовков h1: ' + await page.locator('h1').count());
    });

    await check('сеть вернулась: пометка убирается, лента обновляется', async () => {
      await offline(false);
      await page.evaluate(() => dispatchEvent(new Event('online')));
      await page.waitForSelector('#offlineFeedV156', { state: 'detached', timeout: 30000 });
      assert.equal(await page.locator('#homeRequests .wish-card', { hasText: 'Лента без сети ' + stamp }).count(), 1);
    });

    await check('другие страницы без сети — offline.html', async () => {
      await offline(true);
      const other = await st.ctx.newPage();
      await other.goto(origin + 'privacy.html').catch(() => {});
      assert.match(await other.content(), /offline|сети|интернет/i);
      await other.close();
      await offline(false);
    });

    await check('копия ленты другого аккаунта без сети не показывается', async () => {
      await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('gimmi_feed_v156')); s.uid = '00000000-0000-4000-8000-000000000001'; localStorage.setItem('gimmi_feed_v156', JSON.stringify(s)); sessionStorage.clear(); });
      await offline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(6000);
      assert.equal(await page.locator('#offlineFeedV156').count(), 0);
      assert.equal(await page.locator('#homeRequests .wish-card', { hasText: 'Лента без сети ' + stamp }).count(), 0);
      await offline(false);
    });
    await st.ctx.close();
  } finally {
    await browser.close();
    server.close();
  }
  console.log(failed ? `\nИтого: ${failed} не пройдено` : '\nИтого: всё пройдено');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
