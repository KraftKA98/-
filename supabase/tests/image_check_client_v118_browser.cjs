// Гимми 118: поведение сайта при серверной проверке фото (функция gimi-image-check-v116).
// Отказ сервера по содержимому отменяет загрузку; недоступность проверки загрузку не блокирует.
// Запуск: STAND_DB=gimi_v117 node supabase/tests/image_check_client_v118_browser.cjs
const { chromium } = require('playwright');
const S = require('./stand.cjs');
const PORT = 8186, BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`;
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
      const upload = (kind = 'png') => page.evaluate(async kind => {
        const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 8; canvas.getContext('2d').fillRect(0, 0, 8, 8);
        const blob = kind === 'text' ? new Blob(['это не картинка'], { type: 'image/png' }) : await new Promise(r => canvas.toBlob(r, 'image/png'));
        const file = new File([blob], 'фото.png', { type: 'image/png' }), form = document.createElement('form');
        const path = user.id + '/' + crypto.randomUUID() + '.png';
        const result = await uploadFileV54('hochu-request-images', path, file, form);
        return { path, error: result?.error ? String(result.error.message || result.error) : null };
      }, kind);
      const storagePosts = () => B.log.filter(x => x === 'STORAGE POST').length;

      check(`${tag}: проверка включена в настройках сайта`, await page.evaluate(() => window.HOCHU_CONFIG.imageCheck === true));
      let before = storagePosts(), r = await upload();
      check(`${tag}: фото прошло проверку — загрузка успешна`, r.error === null && storagePosts() === before + 1, r);
      check(`${tag}: сервер получил корзину и путь файла, один запрос на загрузку`, calls.length === 1 && calls[0].bucket === 'hochu-request-images' && calls[0].path === r.path, calls);

      mode = { status: 422, body: { ok: false, code: 'not_image', message: 'Файл не является изображением' } }; r = await upload();
      check(`${tag}: сервер отклонил содержимое — загрузка отменена с его объяснением`, r.error === 'Файл не является изображением', r);
      mode = { status: 422, body: {} }; r = await upload();
      check(`${tag}: отказ без текста — понятное сообщение по умолчанию`, /Фото не прошло проверку/.test(r.error || ''), r);
      mode = { status: 403, body: { ok: false, code: 'forbidden', message: 'Это не ваш файл' } }; r = await upload();
      check(`${tag}: чужой файл — отказ`, r.error === 'Это не ваш файл', r);
      mode = { status: 404, body: { ok: false, code: 'not_found', message: 'Файл не найден' } }; r = await upload();
      check(`${tag}: файл пропал — отказ`, r.error === 'Файл не найден', r);

      for (const [label, m] of [['сбой функции (500)', { status: 500, body: { ok: false, code: 'store', message: 'Не удалось сохранить фото' } }], ['функция не настроена (503)', { status: 503, body: { ok: false, code: 'not_configured' } }],
        ['функция не выложена, шлюз отвечает 404', { status: 404, body: { code: 'NOT_FOUND', message: 'Requested function was not found' } }], ['шлюз отвечает 403 без ответа функции', { status: 403, body: { message: 'Forbidden' } }], ['некорректный запрос (400)', { status: 400, body: { ok: false, code: 'bad_request' } }], ['сессия не принята функцией (401)', { status: 401, body: { ok: false, code: 'auth' } }], ['пустой ответ', { status: 200, body: {} }], ['нет связи с функцией', 'abort']]) {
        mode = m; r = await upload();
        check(`${tag}: ${label} — фото остаётся загруженным, как до появления проверки`, r.error === null, r);
      }

      mode = { status: 200, body: { ok: true } }; const count = calls.length; before = storagePosts(); r = await upload('text');
      check(`${tag}: текст под видом картинки не уходит ни в хранилище, ни на проверку`, /не открывается как фото/.test(r.error || '') && storagePosts() === before && calls.length === count, r);

      await page.evaluate(() => { window.HOCHU_CONFIG.imageCheck = false; }); r = await upload();
      check(`${tag}: при выключенной настройке функция не вызывается`, r.error === null && calls.length === count, { r, calls: calls.length, count });
      check(`${tag}: ошибок страницы нет`, B.pageErrors.length === 0, B.pageErrors);
      await B.ctx.close();
    }
  } catch (error) { failed++; console.log('СБОЙ ПРОВЕРКИ', String(error.stack || error).slice(0, 800)); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
