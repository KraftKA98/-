// ГИММИ 156 (AUD-011): раздел «Алиса» загружается по требованию.
// На старте alice-v146.js не загружается; кнопка «🎙 Алиса» в профиле на месте; нажатие загружает раздел и открывает его;
// ссылка ?alice=1 загружает раздел сразу (он сам дождётся входа); гость после нажатия видит вход.
// Запуск: STAND_DB=gimi_ci STAND_PORT=8792 node supabase/tests/alice_entry_v156_browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const S = require('./stand.cjs');

(async () => {
  const port = Number(process.env.STAND_PORT || 9159), origin = 'http://localhost:' + port + '/';
  const server = await S.serve(port);
  const buyer = S.addUser('alice' + Date.now().toString(36));
  const browser = await chromium.launch();
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log('ok  ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + String(e.message || e).split('\n')[0].slice(0, 300)); } };
  const loaded = [];
  const open = async (who, suffix = '') => {
    const st = await S.openBrowser(browser, { origin, startAs: who });
    st.ctx.on('request', r => { if (/alice-v146[.-]/.test(r.url())) loaded.push(r.url()); });
    loaded.length = 0;
    return { st, page: await st.open(suffix) };
  };
  try {
    await check('вошедший: на старте раздел не загружается, кнопка в профиле есть, нажатие открывает раздел', async () => {
      const { st, page } = await open(buyer);
      assert.deepEqual(loaded, [], 'загружен на старте');
      await page.evaluate(() => navigate('profile'));
      const button = page.locator('#profile .profile-shortcuts [data-alice-open-v146]');
      await button.waitFor({ timeout: 10000 });
      assert.equal(await button.count(), 1);
      await button.click();
      await page.locator('#modal .alice-v146').waitFor({ timeout: 10000 });
      assert.equal(loaded.length, 1);
      assert.match(loaded[0], /lazy\/alice-v146-[0-9a-f]{10}\.js$/); // 164.3.35 (п. 104): имя с отпечатком
      // Второе нажатие обрабатывает уже сам раздел; кнопка не дублируется.
      await page.evaluate(() => closeModal());
      await page.evaluate(() => navigate('profile'));
      await S.settle(page, 1500, 100);
      assert.equal(await page.locator('#profile .profile-shortcuts [data-alice-open-v146]').count(), 1);
      await page.locator('#profile .profile-shortcuts [data-alice-open-v146]').click();
      await page.locator('#modal .alice-v146').waitFor({ timeout: 10000 });
      assert.equal(loaded.length, 1);
      assert.deepEqual(st.pageErrors, []);
      await st.ctx.close();
    });
    await check('ссылка ?alice=1: раздел загружается сразу и открывается после входа', async () => {
      const { st, page } = await open(buyer, '?alice=1');
      await page.locator('#modal .alice-v146').waitFor({ timeout: 15000 });
      assert.equal(loaded.length, 1);
      assert.deepEqual(st.pageErrors, []);
      await st.ctx.close();
    });
    await check('гость: нажатие загружает раздел и просит войти', async () => {
      const { st, page } = await open(null);
      assert.deepEqual(loaded, []);
      await page.evaluate(() => openAliceV146());
      await page.waitForFunction(() => /Войти/.test(document.querySelector('#modal')?.textContent || ''), null, { timeout: 10000 });
      assert.equal(loaded.length, 1);
      assert.deepEqual(st.pageErrors, []);
      await st.ctx.close();
    });
    await check('нет сети при нажатии: сообщение, повторное нажатие загружает раздел', async () => {
      const { st, page } = await open(buyer);
      await st.ctx.route(/alice-v146[.-][^/]*js/, route => route.abort('internetdisconnected'));
      await page.evaluate(() => openAliceV146());
      await page.waitForFunction(() => /Не удалось загрузить раздел/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 10000 });
      await st.ctx.unroute(/alice-v146[.-][^/]*js/);
      await page.evaluate(() => openAliceV146());
      await page.locator('#modal .alice-v146').waitFor({ timeout: 10000 });
      await st.ctx.close();
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(failed ? `\nИтого: ${failed} не пройдено` : '\nИтого: всё пройдено');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
