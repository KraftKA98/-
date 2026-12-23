// Снимки экрана для окна установки приложения (аудит, п. 063): manifest.webmanifest → screenshots → icon/screen-*.webp.
// Снимаются на закрытом стенде с пустой базой: настоящих желаний, имён и переписки на них нет, пример на главной подписан «Демонстрация».
// Запуск вручную после заметной смены главной или формы желания: STAND_DB=<база стенда> node scripts/manifest-shots-v164.cjs
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path');
const S = require('../supabase/tests/stand.cjs');
const SHOTS = [
  { file: 'screen-phone-home.webp', size: [390, 844], scale: 2 },
  { file: 'screen-phone-wish.webp', size: [390, 844], scale: 2, form: { title: 'Кофемашина с капучинатором', category: 'Техника для кухни', budget: 45000, city: 'Екатеринбург' } },
  { file: 'screen-wide-home.webp', size: [1280, 800], scale: 1 }
];
(async () => {
  const port = Number(process.env.PORT || 8870), server = await S.serve(port), browser = await chromium.launch();
  const blank = await browser.newPage();
  for (const { file, size: [width, height], scale, form } of SHOTS) {
    const st = await S.openBrowser(browser, { origin: `http://localhost:${port}/`, desktop: width > 800, context: { viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: 'reduce' } });
    const page = await st.open('');
    await page.waitForFunction(() => document.fonts.status === 'loaded' && requestsReadyV138);
    if (form) await page.evaluate(f => openRequest(f), form);
    await page.addStyleTag({ content: '.pwa-install,[data-docs-notice],.consent-bar-v157,#toast{display:none!important}' });
    await page.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
    await page.waitForTimeout(1500);
    const png = await page.screenshot(); // Playwright не пишет webp: сжимаем на пустой вкладке (политика сайта не даёт читать data:)
    const webp = await blank.evaluate(async src => {
      const img = await createImageBitmap(await (await fetch(src)).blob()), c = new OffscreenCanvas(img.width, img.height);
      c.getContext('2d').drawImage(img, 0, 0);
      const b = await c.convertToBlob({ type: 'image/webp', quality: 0.86 });
      return [...new Uint8Array(await b.arrayBuffer())];
    }, 'data:image/png;base64,' + png.toString('base64'));
    fs.writeFileSync(path.join(__dirname, '../icon', file), Buffer.from(webp));
    console.log(file, width * scale + '×' + height * scale, Math.round(webp.length / 1024) + ' КБ');
    await st.ctx.close();
  }
  await browser.close(); server.close(); process.exit(0);
})();
