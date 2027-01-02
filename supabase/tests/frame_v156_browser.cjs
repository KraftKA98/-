// ГИММИ 156 (AUD-048): главная видна без JavaScript, у видимого экрана ровно один H1; во встроенной рамке страница скрыта.
// Запуск: STAND_DB=gimi_ci STAND_PORT=8790 node supabase/tests/frame_v156_browser.cjs [папка для скриншотов]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const stand = require('./stand.cjs');
const SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

(async () => {
  const port = Number(process.env.STAND_PORT || 9156), origin = 'http://localhost:' + port + '/';
  const server = await stand.serve(port);
  const browser = await chromium.launch();
  try {
    // 1. Без JavaScript: страница видна, заголовок и форма желания на экране.
    for (const [w, h] of [[360, 760], [390, 844], [1280, 860]]) {
      const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      await page.goto(origin);
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).visibility), 'visible', 'страница скрыта без JS');
      assert(await page.locator('#home h1').isVisible(), 'H1 главной не виден без JS');
      assert(await page.locator('#wishInputV64').isVisible(), 'поле желания не видно без JS');
      assert.equal(await page.locator('h1:visible').count(), 1, 'без JS виден лишний H1');
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/nojs-${w}.png` });
      await ctx.close();
      console.log('ok  без JS видно,', w);
    }
    // 2. С JavaScript: H1 главного экрана виден, H1 скрытых экранов не участвуют.
    {
      const st = await stand.openBrowser(browser, { origin });
      const page = await st.open();
      assert(await page.locator('#home.active h1').isVisible(), 'H1 активной главной не виден');
      assert.equal(await page.locator('h1:visible').count(), 1, 'на главной больше одного видимого H1');
      assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-gimi-framed-v156')), false);
      for (const id of ['sellersTitleV100', 'demandTitleV151']) {
        const role = await page.evaluate(i => { const n = document.getElementById(i); /* A11Y-007: у каждого раздела свой главный заголовок; у скрытого раздела он не читается */ return n && n.checkVisibility() && n.getAttribute('role') + ':' + n.getAttribute('aria-level'); }, id);
        assert(role === null || role === false || role === 'heading:2' || role === 'null:null', id + ' ' + role);
      }
      assert.deepEqual(st.pageErrors, []);
      await st.ctx.close();
      console.log('ok  один H1');
    }
    // 3. Встраивание в рамку со скриптами: содержимое не показывается, запросов к API нет.
    for (const sandbox of [null, 'allow-scripts', 'allow-scripts allow-same-origin']) {
      const ctx = await browser.newContext({ viewport: { width: 500, height: 900 } });
      const api = [];
      ctx.on('request', r => { if (/supabase\.co\/(rest|auth)/.test(r.url())) api.push(r.url()); });
      const page = await ctx.newPage();
      await page.goto(origin + 'favicon.ico').catch(() => {});
      await page.setContent(`<iframe ${sandbox === null ? '' : `sandbox="${sandbox}"`} src="${origin}" width="390" height="800"></iframe>`);
      await stand.settle(page, 1500, 500);
      const frame = page.frames()[1];
      const url = frame.url();
      const hidden = url === 'about:blank' || await frame.evaluate(() => getComputedStyle(document.documentElement).visibility === 'hidden' || !document.querySelector('#home'));
      assert(hidden, 'страница видна в рамке: ' + sandbox + ' ' + url);
      assert.deepEqual(api, []);
      await ctx.close();
      console.log('ok  рамка скрыта, sandbox=' + sandbox);
    }
  } finally { await browser.close(); server.close(); }
  console.log('frame_v156: все проверки пройдены');
})().catch(error => { console.error(error); process.exitCode = 1; });
