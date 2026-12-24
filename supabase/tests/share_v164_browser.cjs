// ГИММИ 164.3.77 (аудит, п. 063): «Поделиться → ГИММИ» и снимки для окна установки.
// Меню «Поделиться» телефона здесь не открыть: тест отправляет такую же форму (POST ./?share=1), какую отправит установленное приложение.
// Нужна собранная страница (node build.mjs). Запуск: STAND_DB=<база> STAND_PORT=8792 node supabase/tests/share_v164_browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const S = require('./stand.cjs');
(async () => {
  const port = Number(process.env.STAND_PORT || 9163), origin = 'http://localhost:' + port + '/';
  const server = await S.serve(port), browser = await chromium.launch();
  let failed = 0, passed = 0;
  const check = async (name, fn) => { try { await fn(); passed++; console.log('ok  ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + String(e.message || e).split('\n')[0].slice(0, 300)); } };
  const manifest = JSON.parse(fs.readFileSync(path.join(S.ROOT, 'manifest.webmanifest'), 'utf8'));
  await check('манифест: снимки на месте, размеры и вес как заявлено', async () => {
    assert.equal(manifest.screenshots.length, 3);
    const page = await browser.newPage();
    for (const shot of manifest.screenshots) {
      const data = fs.readFileSync(path.join(S.ROOT, shot.src));
      assert(data.length < 150 * 1024, shot.src + ' тяжелее 150 КБ');
      const size = await page.evaluate(async b64 => { const b = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/webp' })); return b.width + 'x' + b.height; }, data.toString('base64'));
      assert.equal(size, shot.sizes, shot.src);
      assert(['narrow', 'wide'].includes(shot.form_factor) && shot.label);
    }
    await page.close();
  });
  await check('манифест: «Поделиться» принимает фото и подпись', () => {
    const t = manifest.share_target;
    assert.equal(t.method, 'POST'); assert.equal(t.enctype, 'multipart/form-data'); assert.equal(t.params.files[0].name, 'photo');
  });
  const open = async who => {
    const st = await S.openBrowser(browser, { origin, startAs: who, context: { serviceWorkers: 'allow' } });
    const page = await st.ctx.newPage();
    page.on('pageerror', e => st.pageErrors.push(e.message));
    await page.goto(origin);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
    return { st, page };
  };
  // Та же форма, что собирает система: поля title, text и файлы photo.
  const share = async (page, { title = '', text = '', photos = 0, type = 'image/png' }) => {
    await Promise.all([page.waitForURL(u => !u.search.includes('share'), { timeout: 30000 }), page.evaluate(async ({ title, text, photos, type }) => {
      const form = document.createElement('form');
      form.method = 'POST'; form.enctype = 'multipart/form-data'; form.action = './?share=1';
      for (const [k, v] of Object.entries({ title, text })) { const i = document.createElement('input'); i.name = k; i.value = v; if (k === 'text') { const a = document.createElement('textarea'); a.name = k; a.value = v; form.append(a); } else form.append(i); }
      const c = document.createElement('canvas'); c.width = 60; c.height = 40; c.getContext('2d').fillRect(0, 0, 60, 40);
      const blob = await new Promise(r => c.toBlob(r, 'image/png')), dt = new DataTransfer();
      for (let i = 0; i < photos; i++) dt.items.add(new File([blob], 'IMG_' + i + '.png', { type }));
      const f = document.createElement('input'); f.type = 'file'; f.name = 'photo'; f.multiple = true; f.files = dt.files; form.append(f);
      document.body.append(form); HTMLFormElement.prototype.submit.call(form);
    }, { title, text, photos, type })]);
    await page.waitForSelector('#modal form [name=title]', { timeout: 30000 });
  };
  const left = page => page.evaluate(() => caches.has('gimmi-share'));
  try {
    const { st, page } = await open(null);
    const writes = () => st.writes.length;
    await share(page, { title: 'Кофемашина с капучинатором', text: 'Нужна такая же https://example.com/x?id=1\nЦвет чёрный', photos: 2 });
    await check('гость: открылась форма желания с названием и двумя фото', async () => {
      await page.waitForFunction(() => document.querySelectorAll('#requestPhotoDraft img').length === 2, null, { timeout: 15000 });
      assert.equal(await page.inputValue('#modal [name=title]'), 'Кофемашина с капучинатором');
    });
    await check('подпись попала в пожелания, ссылка из неё убрана', async () => {
      const d = await page.inputValue('#modal [name=description]');
      assert.match(d, /Нужна такая же/); assert.match(d, /Цвет чёрный/); assert.doesNotMatch(d, /https?:/);
    });
    await check('временная копия стёрта, адрес чистый, на сервер ничего не отправлено', async () => {
      assert.equal(await left(page), false); assert.equal(new URL(page.url()).search, ''); assert.equal(writes(), 0);
    });
    await check('ошибок на странице нет', () => assert.deepEqual(st.pageErrors, []));
    await st.ctx.close();

    const buyer = await open(S.addUser('share' + Date.now().toString(36)));
    await share(buyer.page, { photos: 7 });
    await check('с аккаунтом: из семи фото взяты первые пять, название пустое', async () => {
      await buyer.page.waitForFunction(() => document.querySelectorAll('#requestPhotoDraft img').length === 5, null, { timeout: 15000 });
      assert.equal(await buyer.page.inputValue('#modal [name=title]'), '');
    });
    await share(buyer.page, { title: 'Велосипед', photos: 1, type: 'image/gif' });
    await check('неподходящий файл не принят, форма открылась с подписью', async () => {
      assert.equal(await buyer.page.inputValue('#modal [name=title]'), 'Велосипед');
      assert.equal(await buyer.page.locator('#requestPhotoDraft img').count(), 0); assert.equal(await left(buyer.page), false);
    });
    await buyer.st.ctx.close();
  } finally { await browser.close(); server.close(); }
  console.log(`Итого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
