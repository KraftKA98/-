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
    // PERF-009: включён photo_small — рядом с фото желания уходит копия до 320 px; в узкой рамке берётся она, в широкой — само фото.
    sizes.length = 0;
    const small = await page.evaluate(async uid => {
      const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; c.getContext('2d').fillRect(0, 0, 900, 900);
      const file = new File([await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9))], 'p.jpg', { type: 'image/jpeg' });
      const was = gimmiV156.flags, off = gimmiSmall.id(); gimmiV156.flags = new Set(['photo_small']);
      const id = gimmiSmall.id(), path = uid + '/' + crypto.randomUUID() + '/' + id + '.jpg'; gimmiV156.flags = was;
      await uploadFileV54('hochu-request-images', path, file);
      await new Promise(r => setTimeout(r, 1500));
      const show = (width, p) => { const box = document.createElement('span'); box.style.cssText = 'display:block;width:' + width + 'px'; const img = document.createElement('img'); img.dataset.requestPhoto = p; box.append(img); document.body.append(box); setRequestPhotoSourceV58(img, requestPhotoCache.get(p)); const url = img.src; return { url, img }; };
      const narrow = show(48, path), wide = show(700, path), old = show(48, path.replace(id, crypto.randomUUID()));
      narrow.img.dispatchEvent(new Event('error')); const back = narrow.img.src;
      return { off, id, path, narrow: narrow.url, wide: wide.url, old: old.url, back };
    }, buyer.id);
    const list = await page.evaluate(async l => Promise.all(l.map(async b64 => { const b = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), ch => ch.charCodeAt(0))])); return [b.width, b.height]; })), sizes.map(b => b.subarray(b.indexOf(Buffer.from([0xff, 0xd8]))).toString('base64'))); // supabase-js шлёт файл формой
    assert.deepEqual(list, [[1280, 960], [320, 240]], 'фото и копия: ' + JSON.stringify(list));
    assert.equal(small.off, '', 'выключено — номер обычный, копии нет');
    assert.match(small.id, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    assert.ok(small.narrow.endsWith('/' + small.id + '-s.jpg') && small.wide.endsWith('/' + small.id + '.jpg') && !small.old.includes('-s.'), JSON.stringify(small));
    assert.ok(small.back.endsWith('/' + small.id + '.jpg'), 'копии нет — показано само фото: ' + small.back);
    console.log('ok  PERF-009: копия 320 px уходит вместе с фото, в узкой рамке — она, без неё — само фото; выключено — ничего не меняется');
    assert.deepEqual(st.pageErrors, []);
    console.log('ok  фото: 1280 px для желаний и откликов, 512 px для аватара, маленькое не увеличивается');
    await st.ctx.close();
  } finally {
    await browser.close();
    server.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
