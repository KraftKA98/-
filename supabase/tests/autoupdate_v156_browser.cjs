// ГИММИ: автоматическое обнаружение обновлений, но никакой перезагрузки до явного выбора пользователя.
// Запуск: STAND_DB=gimi_ci STAND_PORT=8792 node supabase/tests/autoupdate_v156_browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const S = require('./stand.cjs');

/* 164.3.51 (аудит, п. 102): ждём условие, а не фиксированное время; предел — прежняя пауза. */
async function until(page, ok, ms) { const end = Date.now() + ms; while (Date.now() < end && !(await ok())) await page.waitForTimeout(100); }
/* Проверка версии отработала (и ушла при перезагрузке): дальше даём запас на её решение. */
const checked = (o, n = 1) => () => o.checks() >= n;

async function open(browser, origin, desktop, version, rollback) {
  const st = await S.openBrowser(browser, { origin, desktop });
  const page = await st.ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
  let loads = 0, checks = 0; page.on('domcontentloaded', () => { loads += 1; });
  /* Сервер «выпустил» новую сборку: в манифесте другой файл. */
  await page.route(/version\.json\?update-v152=/, async route => {
    const res = await route.fetch(); let body = (await res.text()).replace(/bundle-3-[0-9a-f]{10}\.js/g, 'bundle-3-0123456789.js');
    if (version) body = body.replace(/"version":"[^"]*"/, '"version":"' + version + '"');
    if (rollback) body = JSON.stringify({ ...JSON.parse(body), rollback: true });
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
      /* 1. Даже если манифест успел раньше первого нажатия, не перезагружаем видимую страницу. */
      {
        const o = await open(browser, origin, desktop);
        await o.page.goto(origin, { waitUntil: 'domcontentloaded' });
        await until(o.page, async () => await o.page.locator('#updateV152').count() === 1, 9000);
        const input = o.page.locator('#wishInputV64');
        await input.click();
        await input.fill('Не потеряй мой текст');
        await S.settle(o.page, 1500);
        assert.equal(o.loads(), 1, T + ': ответ манифеста опередил первое нажатие');
        assert.equal(await input.inputValue(), 'Не потеряй мой текст');
        await o.page.locator('#updateV152 .update-go-v152').click();
        assert.equal(o.loads(), 1, T + ': обновление при незавершённом вводе');
        assert.equal(await input.inputValue(), 'Не потеряй мой текст');
        await input.fill('');
        await Promise.all([o.page.waitForNavigation({ waitUntil:'domcontentloaded' }),o.page.locator('#updateV152 .update-go-v152').click()]);
        await until(o.page, async () => await o.page.locator('#updateV152').count() === 1, 9000);
        await S.settle(o.page, 3000);
        assert.equal(o.loads(), 2, T + ': повторная перезагрузка без нажатия');
        assert.deepEqual(o.errors, []);
        await o.st.ctx.close();
        console.log('ok  ' + T + ': новая версия раньше первого нажатия, текст сохранён, обновление только после явного выбора');
      }
      /* 2. Сайт начал обновление по кнопке; пока сохранение не завершилось, пользователь вводит текст. */
      {
        const o = await open(browser, origin, desktop);
        await o.page.goto(origin, { waitUntil: 'domcontentloaded' });
        const input = o.page.locator('#wishInputV64');
        await input.click();
        await until(o.page, checked(o), 6000);
        await o.page.locator('#updateV152 .update-go-v152').waitFor();
        await o.page.evaluate(() => {
          const drafts = window.gimmiDrafts;
          window.gimmiDrafts = Object.freeze({ ...drafts, flush: async () => {
            await new Promise(resolve => { window.__finishUpdateSave = resolve; });
            return drafts.flush();
          } });
        });
        await o.page.locator('#updateV152 .update-go-v152').click();
        await o.page.waitForFunction(() => typeof window.__finishUpdateSave === 'function');
        await input.fill('Текст введён при сохранении');
        await o.page.evaluate(() => window.__finishUpdateSave());
        await o.page.locator('#updateV152 .update-go-v152:enabled').waitFor();
        assert.equal(o.loads(), 1, T + ': произошла перезагрузка после нового ввода');
        assert.equal(await input.inputValue(), 'Текст введён при сохранении');
        assert.equal(await o.page.locator('#updateV152').count(), 1);
        assert.deepEqual(o.errors, []);
        await o.st.ctx.close();
        console.log('ok  ' + T + ': новый ввод во время ожидания сохранения отменяет перезагрузку');
      }
      /* 3. ГИММИ 157 (CL2-FIX-01): на сервере сборка с меньшим номером без отметки «это откат» — ни перезагрузки, ни плашки. */
      {
        const o = await open(browser, origin, desktop, '1.0.0');
        await o.page.goto(origin, { waitUntil: 'domcontentloaded' });
        await until(o.page, checked(o), 7000); await S.settle(o.page, 1500);
        assert.equal(o.loads(), 1, T + ': откат публикации вызвал перезагрузку');
        assert.equal(await o.page.locator('#updateV152').count(), 0, T + ': откат публикации показан как обновление');
        assert.deepEqual(o.errors, []);
        await o.st.ctx.close();
        console.log('ok  ' + T + ': меньшая версия на сервере — без перезагрузки и плашки');
      }
      /* 4. Аудит 119, п. 861: меньший номер с отметкой «это откат» — как обычное обновление. */
      {
        const o = await open(browser, origin, desktop, '1.0.0', true);
        await o.page.goto(origin, { waitUntil: 'domcontentloaded' });
        await o.page.locator('#wishInputV64').click();
        await until(o.page, async () => await o.page.locator('#updateV152').count() === 1, 9000);
        assert.equal(o.loads(), 1, T + ': откат перезагрузил страницу, хотя человек уже начал пользоваться');
        assert.equal(await o.page.locator('#updateV152').count(), 1, T + ': откат с отметкой — нет плашки «Вышло обновление»');
        if (process.env.SHOTS) await o.page.screenshot({ path: process.env.SHOTS + '/861-' + (desktop ? 1366 : 390) + '.png' });
        assert.deepEqual(o.errors, []);
        await o.st.ctx.close();
        const c = await open(browser, origin, desktop, '1.0.0', true);
        await c.page.goto(origin, { waitUntil: 'domcontentloaded' });
        await until(c.page, async () => await c.page.locator('#updateV152').count() === 1, 9000);
        assert.equal(c.loads(), 1, T + ': откат с отметкой вызвал незапрошенную перезагрузку');
        await Promise.all([c.page.waitForNavigation({waitUntil:'domcontentloaded'}),c.page.locator('#updateV152 .update-go-v152').click()]);
        await S.settle(c.page, 3000);
        assert.equal(c.loads(), 2, T + ': ожидалась одна перезагрузка по кнопке, загрузок ' + c.loads());
        await c.st.ctx.close();
        console.log('ok  ' + T + ': откат с отметкой — плашка и только явная перезагрузка');
      }
    }
  } finally { await browser.close(); server.close(); }
  console.log('autoupdate_v156: все проверки пройдены');
})().catch(e => { console.error(e); process.exit(1); });
