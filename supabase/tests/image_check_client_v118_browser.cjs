// ГИММИ 118: поведение сайта при серверной проверке фото (функция gimi-image-check-v116).
// С v133 проверка обязательна: без её успешного ответа фото не прикрепляется, но уже переданный файл повторно не отправляется.
// Запуск: STAND_DB=gimi_v117 node supabase/tests/image_check_client_v118_browser.cjs
const { chromium } = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8186), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 500))); };
(async () => {
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    for (const desktop of [false, true]) {
      const tag = desktop ? 'компьютер' : 'телефон';
      const n = Date.now() % 100000, buyer = S.addUser('img' + (desktop ? 'd' : 'm') + n);
      const B = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: buyer }), page = await B.open();
      const calls = []; let mode = { status: 200, body: { ok: true, width: 8, height: 8, type: 'image/png' } };
      await B.ctx.route('**/functions/v1/gimi-image-check-v116', async route => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' } });
        calls.push(route.request().postDataJSON());
        if (mode === 'abort') return route.abort('failed');
        return route.fulfill({ status: mode.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(mode.body) });
      });
      const upload = (kind = 'png', keep = false) => page.evaluate(async ([kind, keep]) => {
        const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 8; canvas.getContext('2d').fillRect(0, 0, 8, 8);
        const blob = kind === 'text' ? new Blob(['это не картинка'], { type: 'image/png' }) : await new Promise(r => canvas.toBlob(r, 'image/png'));
        const file = new File([blob], 'фото.png', { type: 'image/png' }), form = document.createElement('form');
        const path = user.id + '/' + crypto.randomUUID() + '.png';
        const send = () => uploadFileV54('hochu-request-images', path, file, form), result = await send();
        if (keep) window.__again = async () => { const x = await send(); return x?.error ? String(x.error.message || x.error) : null; };
        return { path, error: result?.error ? String(result.error.message || result.error) : null };
      }, [kind, keep]);
      const storagePosts = () => B.log.filter(x => x === 'STORAGE POST').length;

      let before = storagePosts(), r = await upload();
      check(`${tag}: фото прошло проверку — загрузка успешна`, r.error === null && storagePosts() === before + 1, r);
      check(`${tag}: сервер получил корзину и путь файла, один запрос на загрузку`, calls.length === 1 && calls[0].bucket === 'hochu-request-images' && calls[0].path === r.path, calls);

      mode = { status: 422, body: { ok: false, code: 'not_image', message: 'Файл не является изображением' } }; r = await upload();
      check(`${tag}: сервер отклонил содержимое — загрузка отменена с его объяснением`, r.error === 'Файл не является изображением', r);
      mode = { status: 422, body: {} }; r = await upload();
      check(`${tag}: отказ без текста — понятное сообщение по умолчанию`, /^Не удалось проверить фотографию/.test(r.error || ''), r);
      mode = { status: 403, body: { ok: false, code: 'forbidden', message: 'Это не твой файл' } }; r = await upload();
      check(`${tag}: чужой файл — отказ`, r.error === 'Это не твой файл', r);
      mode = { status: 404, body: { ok: false, code: 'not_found', message: 'Файл не найден' } }; r = await upload();
      check(`${tag}: файл пропал — отказ`, r.error === 'Файл не найден', r);

      for (const [label, m] of [['сбой функции (500)', { status: 500, body: { ok: false, code: 'store', message: 'Не удалось сохранить фото' } }], ['функция не настроена (503)', { status: 503, body: { ok: false, code: 'not_configured' } }],
        ['функция не выложена, шлюз отвечает 404', { status: 404, body: { code: 'NOT_FOUND', message: 'Requested function was not found' } }], ['шлюз отвечает 403 без ответа функции', { status: 403, body: { message: 'Forbidden' } }], ['некорректный запрос (400)', { status: 400, body: { ok: false, code: 'bad_request' } }], ['сессия не принята функцией (401)', { status: 401, body: { ok: false, code: 'auth' } }], ['пустой ответ', { status: 200, body: {} }], ['нет связи с функцией', 'abort']]) {
        mode = m; before = storagePosts(); r = await upload('png', true);
        check(`${tag}: ${label} — фото не прикреплено, объяснение по-русски`, !!r.error && !/[A-Za-z]{3,}/.test(r.error), r);
        mode = { status: 200, body: { ok: true } }; const again = await page.evaluate(() => window.__again());
        check(`${tag}: ${label} — повтор проходит, файл заново не передаётся`, again === null && storagePosts() === before + 1, { again, posts: storagePosts() - before });
      }

      mode = { status: 200, body: { ok: true } }; const count = calls.length; before = storagePosts(); r = await upload('text');
      check(`${tag}: текст под видом картинки не уходит ни в хранилище, ни на проверку`, /не открывается как фото/.test(r.error || '') && storagePosts() === before && calls.length === count, r);

      check(`${tag}: ошибок страницы нет`, B.pageErrors.length === 0, B.pageErrors);
      await B.ctx.close();
    }
  } catch (error) { failed++; console.log('СБОЙ ПРОВЕРКИ', String(error.stack || error).slice(0, 800)); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
