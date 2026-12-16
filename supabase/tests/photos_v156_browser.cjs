// ГИММИ 156 (AUD-017, частично): фото желаний и откликов уходят в хранилище с длинной стороной до 1280 px,
// аватар — до 512 px, маленькое фото не увеличивается.
// Запуск: STAND_DB=gimi_ci STAND_PORT=8793 node supabase/tests/photos_v156_browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const S = require('./stand.cjs');

(async () => {
  const port = Number(process.env.STAND_PORT || 9160), origin = 'http://localhost:' + port + '/';
  const server = await S.serve(port);
  const buyer = S.addUser('photo' + Date.now().toString(36));
  const browser = await chromium.launch();
  try {
    const st = await S.openBrowser(browser, { origin, startAs: buyer });
    const sizes = [];
    // Перехватываем загрузку раньше стенда: запоминаем размеры картинки, проверку фото считаем пройденной.
    await st.ctx.route(/\/storage\/v1\/object\/(?!sign|public)/, async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      sizes.push(route.request().postDataBuffer());
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"Key":"stand"}' });
    });
    await st.ctx.route(/\/functions\/v1\/gimi-image-check-v116/, route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' }));
    const page = await st.open();
    const result = await page.evaluate(async uid => {
      const make = async (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#4a7'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(w / 4, h / 4, w / 2, h / 2); return new File([await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9))], 'a.jpg', { type: 'image/jpeg' }); };
      const out = [];
      for (const [bucket, w, h] of [['hochu-request-images', 3000, 2000], ['hochu-offer-images', 1500, 2400], ['hochu-avatars', 2000, 2000], ['hochu-request-images', 800, 600]]) {
        const res = await uploadFileV54(bucket, uid + '/' + crypto.randomUUID() + '/p.jpg', await make(w, h));
        out.push({ bucket, error: res?.error?.message || null });
      }
      return out;
    }, buyer.id);
    assert.deepEqual(result.map(r => r.error), [null, null, null, null], JSON.stringify(result));
    const dims = await page.evaluate(async list => Promise.all(list.map(async b64 => { const bin = atob(b64), bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0)); /* без fetch(data:): его запрещает CSP сайта (AUD-005) */ const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' })); return [bmp.width, bmp.height]; })), sizes.map(b => b.toString('base64')));
    assert.deepEqual(dims, [[1280, 853], [800, 1280], [512, 512], [800, 600]]);
    assert.deepEqual(st.pageErrors, []);
    console.log('ok  фото: 1280 px для желаний и откликов, 512 px для аватара, маленькое не увеличивается');
    await st.ctx.close();
  } finally {
    await browser.close();
    server.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
