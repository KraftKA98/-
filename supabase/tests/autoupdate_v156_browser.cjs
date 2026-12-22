// ГИММИ 156.2: новая сборка сразу после открытия. Если человек ещё ничего не трогал — страница один раз тихо
// перезагружается (без повторов по кругу); если уже начал пользоваться — показывается прежняя плашка «Вышло обновление».
// Запуск: STAND_DB=gimi_ci STAND_PORT=8792 node supabase/tests/autoupdate_v156_browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const S = require('./stand.cjs');

/* 164.3.51 (аудит, п. 102): ждём условие, а не фиксированное время; предел — прежняя пауза. */
async function until(page, ok, ms) { const end = Date.now() + ms; while (Date.now() < end && !(await ok())) await page.waitForTimeout(100); }
/* Проверка версии отработала (и ушла при перезагрузке): дальше даём запас на её решение. */
const checked = (o, n = 1) => () => o.checks() >= n;

async function open(browser, origin, desktop, version) {
  const st = await S.openBrowser(browser, { origin, desktop });
  const page = await st.ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
  let loads = 0, checks = 0; page.on('load', () => { loads += 1; });
  /* Сервер «выпустил» новую сборку: в манифесте другой файл. */
  await page.route(/version\.json\?update-v152=/, async route => {
    const res = await route.fetch(); let body = (await res.text()).replace(/bundle-3-[0-9a-f]{10}\.js/g, 'bundle-3-0123456789.js');
    if (version) body = body.replace(/"version":"[^"]*"/, '"version":"' + version + '"');
    await route.fulfill({ response: res, body }); checks += 1;
  });
  return { st, page, errors, loads: () => loads, checks: () => checks };
}

(async () => {
  const port = Number(process.env.STAND_PORT || 9162), origin = 'http://localhost:' + port + '/';
  const server = await S.serve(port);
  const browser = await chromium.launch();
  try {
    for (const desktop of [false, true]) {
      const T = desktop ? 'компьютер' : 'телефон';
      /* 1. Открыл и ничего не трогает — одна тихая перезагрузка, затем плашка (по кругу не перезагружается). */
      {
        const o = await open(browser, origin, desktop);
        await o.page.goto(origin, { waitUntil: 'load' });
        await until(o.page, async () => o.loads() === 2 && await o.page.locator('#updateV152').count() === 1, 9000);
        assert.equal(o.loads(), 2, T + ': ожидалась ровно одна тихая перезагрузка, загрузок ' + o.loads());
        assert.equal(await o.page.locator('#updateV152').count(), 1, T + ': после перезагрузки нет плашки');
        await o.page.waitForTimeout(3000);
        assert.equal(o.loads(), 2, T + ': перезагрузки пошли по кругу');
        assert.deepEqual(o.errors, []);
        await o.st.ctx.close();
        console.log('ok  ' + T + ': не трогал — одна тихая перезагрузка, без повторов');
      }
      /* 2. Уже начал пользоваться — страница не перезагружается, видна плашка «Вышло обновление». */
      {
        const o = await open(browser, origin, desktop);
        await o.page.goto(origin, { waitUntil: 'load' });
        await o.page.locator('#wishInputV64').click();
        await until(o.page, checked(o), 6000); await o.page.waitForTimeout(1500);
        assert.equal(o.loads(), 1, T + ': страница перезагрузилась, хотя человек уже начал пользоваться');
        assert.equal(await o.page.locator('#updateV152').count(), 1, T + ': нет плашки «Вышло обновление»');
        assert.deepEqual(o.errors, []);
        await o.st.ctx.close();
        console.log('ok  ' + T + ': начал пользоваться — без перезагрузки, плашка');
      }
      /* 3. ГИММИ 157 (CL2-FIX-01): на сервере сборка с меньшим номером (откат публикации) — ни перезагрузки, ни плашки. */
      {
        const o = await open(browser, origin, desktop, '1.0.0');
        await o.page.goto(origin, { waitUntil: 'load' });
        await until(o.page, checked(o), 7000); await o.page.waitForTimeout(1500);
        assert.equal(o.loads(), 1, T + ': откат публикации вызвал перезагрузку');
        assert.equal(await o.page.locator('#updateV152').count(), 0, T + ': откат публикации показан как обновление');
        assert.deepEqual(o.errors, []);
        await o.st.ctx.close();
        console.log('ok  ' + T + ': меньшая версия на сервере — без перезагрузки и плашки');
      }
    }
  } finally { await browser.close(); server.close(); }
  console.log('autoupdate_v156: все проверки пройдены');
})().catch(e => { console.error(e); process.exit(1); });
