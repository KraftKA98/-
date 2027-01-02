// 164.3.141. Изолированный гостевой интерфейс без сетевых сервисов.
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { resolve, sep } = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const root = resolve(__dirname, '../..');
  const origin = 'http://127.0.0.1:' + (process.env.STAND_PORT || '8790');
  const browser = await chromium.launch();
  const errors = [];
  let count = 0;
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', hasTouch: true, locale: 'ru-RU', reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      const file = resolve(root, url.pathname.slice(1) || 'index.html');
      if (url.origin !== origin || !file.startsWith(root + sep) || !/\.(html|js|css|svg|png|woff2|ico|webp)$/.test(file) || !existsSync(file)) return route.abort();
      return route.fulfill({ path: file });
    });
    const tap = selector => page.locator(selector + ':visible').first().click();
    const fit = async label => {
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert(overflow <= 1, label + ' выходит за границу на ' + overflow);
    };
    await page.goto(origin);
    const cookie = page.getByText('Только необходимые', { exact: true });
    if (await cookie.isVisible()) await cookie.click();
    for (const width of [320, 390, 430, 1363]) {
      await page.setViewportSize({ width, height: 844 });
      for (const theme of ['light', 'dark']) for (const mode of ['000', '100', '110', '121']) {
        const key = [width, theme, mode].join('/');
        await page.evaluate(([t, m]) => {
          localStorage.setItem('gimi-theme-v78', t);
          localStorage.setItem('gimmi.vision.v1', m);
        }, [theme, mode]);
        await page.goto(origin);
        await page.waitForSelector('#visionToggle');
        if (mode !== '000') await page.waitForSelector('html[data-vision]');
        if (await cookie.isVisible()) await cookie.click();
        await fit(key + '/home');
        count++;
        if (mode === '121') {
          await page.waitForSelector('html[data-contrast]');
          const sizes = await page.evaluate(() => ['#home h1 span', '.bottom button', '#wishInputV64'].map(s => parseFloat(getComputedStyle(document.querySelector(s)).fontSize)));
          assert(sizes[0] >= (width > 1000 ? 56 : 28) && sizes[1] >= 26 && sizes[2] >= 32, key + ' размеры ' + sizes);
          if (width < 1000) await tap('#wishFrameBtnV157');
          for (let step = 1; step <= 3; step++) {
            await page.waitForSelector('.wf-reading:visible');
            await page.waitForFunction(n => document.querySelector('#wishFrameV157').dataset.stepV157 === String(n), step);
            const fits = await page.locator('.wf-reading:visible').first().evaluate(e => e.clientWidth > 0 && e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1);
            assert(fits, key + ' шаг ' + step);
            if (step !== 3) await tap('.wf-next-v157');
          }
          if (width < 1000) {
            await page.keyboard.press('Escape');
            await page.waitForSelector('#wishFramePanelV157', { state: 'hidden' });
          }
        }
        for (const section of ['catalog', 'joint', 'meet', 'inbox', 'activity', 'profile', 'form']) {
          if (section === 'joint' || section === 'meet') await tap('[data-section="' + section + '"]');
          else if (section === 'profile') await tap('#headerProfileV43');
          else if (section === 'form') await tap('.bottom .want-dock-v66');
          else await tap('.bottom [data-page="' + section + '"]');
          const active = section === 'joint' ? 'catalog' : section;
          await page.waitForSelector(section === 'form' ? '#overlay.show' : '#' + active + '.active');
          await fit(key + '/' + section);
          count++;
        }
      }
    }
    assert.equal(count, 256);
    for (const file of ['privacy.html', 'terms.html', 'consent.html', 'docs.html', 'recommendations.html', 'guide/index.html']) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(origin + '/' + file);
      await page.waitForSelector('html[data-vision][data-contrast] #visionToggle');
      await fit(file);
    }
    assert.deepEqual(errors, []);
    console.log('OK: guest reflow 256/256, 24 scenes, 6 reading pages');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
