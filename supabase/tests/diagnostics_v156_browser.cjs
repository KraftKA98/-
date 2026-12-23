// ГИММИ 156 (AUD-022): reportError(код, модуль, функция) отправляет только категорию, модуль и функцию.
// Запуск: STAND_DB=gimi_ci STAND_PORT=8790 node supabase/tests/diagnostics_v156_browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const S = require('./stand.cjs');

(async () => {
  const port = Number(process.env.STAND_PORT || 9158), origin = 'http://localhost:' + port + '/';
  const server = await S.serve(port);
  const browser = await chromium.launch();
  try {
    const st = await S.openBrowser(browser, { origin });
    const bodies = [];
    const page = await st.ctx.newPage();
    page.on('request', r => { if (/rpc\/gimi_launch_v62/.test(r.url()) && r.method() === 'POST') bodies.push(r.postData() || ''); });
    await page.goto(origin);
    await page.waitForFunction(() => typeof db !== 'undefined' && !!db, null, { timeout: 20000 });
    await S.settle(page, 1500, 500);
    const native = await page.evaluate(() => new Promise(resolve => {
      const seen = e => { window.removeEventListener('error', seen); e.preventDefault(); resolve(e.error?.message || 'event'); };
      window.addEventListener('error', seen);
      reportError(new Error('встроенный отчёт'));
      setTimeout(() => resolve('no-event'), 500);
    }));
    assert.equal(native, 'встроенный отчёт', 'стандартный window.reportError(ошибка) сломан');
    const sent = page.waitForRequest(() => bodies.filter(b => /"record"/.test(b)).length >= 3, { timeout: 10000 }); // отчёты уходят с задержкой
    await page.evaluate(() => {
      reportError('caught_error', 'alt-v117', 'addOfferFields', new Error('Секрет: user 00000000-0000-4000-8000-000000000001 https://x.example/?q=1'));
      reportError('caught_error', 'alt-v117', 'addOfferFields', new Error('повтор'));        // одинаковое — один раз
      reportError('caught_error', 'Bad Module!', 'fn with space', new Error('x'));            // имена не по шаблону — без привязки
      reportError('caught_error', 'stars-v151', 'addBox', new TypeError('Failed to fetch'));   // сеть
      reportError('caught_error', 'summary-v122', 'refresh', Object.assign(new Error('t'), { name: 'AbortError' })); // отмена не пишется
    });
    await sent; await S.settle(page, 3000, 1000);
    const records = bodies.map(b => JSON.parse(b)).filter(b => b.p_action === 'record').map(b => b.p_data);
    const all = JSON.stringify(records);
    assert(!/Секрет|00000000-0000|x\.example|повтор/.test(all), 'в журнал попал текст ошибки: ' + all);
    assert.equal(records.filter(r => r.module === 'alt-v117' && r.fn === 'addOfferFields' && r.code === 'caught_error').length, 1, all);
    assert(records.some(r => r.code === 'caught_error' && !r.module && !r.fn), 'событие без привязки: ' + all);
    assert(records.some(r => r.code === 'network_error' && r.module === 'stars-v151'), 'сеть: ' + all);
    assert(!records.some(r => r.module === 'summary-v122'), 'отмена записана: ' + all);
    for (const r of records) assert.deepEqual(Object.keys(r).filter(k => !['code', 'phase', 'agent', 'version', 'module', 'fn'].includes(k)), [], 'лишние поля');
    assert(records.every(r => /^\d+\.\d+\.\d+$/.test(r.version)), 'версия');
    assert.deepEqual(st.errors.filter(e => /gimi_launch_v62/.test(e)), [], 'сервер отклонил событие: ' + st.errors.join(' | '));
    const stored = S.admin(`select count(*) from gimi_launch_private.diagnostics where module = 'alt-v117' and fn = 'addOfferFields'`);
    assert(Number(stored) >= 1, 'событие не сохранено на сервере');
    assert.deepEqual(st.pageErrors, []);
    await st.ctx.close();
    console.log('diagnostics_v156: все проверки пройдены');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
