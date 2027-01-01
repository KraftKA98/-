// Аудит 164.3.136: выпуск обновления и открытая вкладка.
// FIX-008: на сервере нет одного файла новой версии — у того, кто уже бывал на сайте, три перезагрузки подряд открывают прежнюю,
//   сохранённую целиком; файл появился — открывается новая.
// FIX-012: вкладка прежней версии открывает раздел, которого на сайте уже нет, — «Вышло обновление…» с кнопкой, а не «Проверь
//   интернет»; версия та же или сети нет — по-прежнему про интернет.
// Нужна собранная страница (node build.mjs). Запуск: STAND_DB=gimi_ci STAND_PORT=8791 node supabase/tests/update_whole_v164_browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const S = require('./stand.cjs');

/* Папка сайта из ссылок на собранные файлы: «выкладка» новой версии — замена четырёх файлов, остальное общее. */
const site = fs.mkdtempSync(path.join(os.tmpdir(), 'gimmi-update-'));
const built = name => fs.readFileSync(path.join(S.ROOT, name), 'utf8');
const put = (name, text) => { fs.rmSync(path.join(site, name), { force: true }); fs.writeFileSync(path.join(site, name), text); };
for (const entry of fs.readdirSync(S.ROOT, { withFileTypes: true })) {
  if (['node_modules', '.git', 'lazy', 'supabase'].includes(entry.name)) continue;
  fs.symlinkSync(path.join(S.ROOT, entry.name), path.join(site, entry.name));
}
fs.mkdirSync(path.join(site, 'lazy'));
for (const name of fs.readdirSync(path.join(S.ROOT, 'lazy'))) fs.symlinkSync(path.join(S.ROOT, 'lazy', name), path.join(site, 'lazy', name));
const version = JSON.parse(built('version.json')), NEXT = 'b'.repeat(16);
const first = version.assets.find(a => /^bundle-1-.*\.js$/.test(a)), fresh = 'bundle-1-bbbbbbbbbb.js';
const next = text => text.replaceAll(version.build, NEXT).replaceAll(first, fresh);
const release = () => { for (const name of ['index.html', 'sw.js', 'version.json']) put(name, next(built(name))); };
const restore = () => { for (const name of ['index.html', 'sw.js', 'version.json']) put(name, built(name)); };

(async () => {
  const port = Number(process.env.STAND_PORT || 9158), origin = 'http://localhost:' + port + '/';
  const server = await S.serve(port, '/', { root: site });
  const stamp = Date.now().toString(36), buyer = S.addUser('upd' + stamp);
  S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${S.q(buyer.id)}, 'Обновление ${stamp}', 'Состояние: Новое', 'Телефоны и аксессуары', 'Екатеринбург', 1000)`);
  const browser = await chromium.launch();
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log('ok  ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + String(e.message || e).split('\n').slice(0, 3).join(' ').slice(0, 400)); } };
  const build = page => page.evaluate(() => document.querySelector('meta[name=gimmi-build]')?.content);
  const until = async (page, fn, arg) => { // ответ асинхронный: waitForFunction принял бы само обещание за «готово»
    for (let i = 0; i < 80; i++) { if (await page.evaluate(fn, arg).catch(() => false)) return; await new Promise(done => setTimeout(done, 500)); }
    throw Error('не дождались: ' + fn);
  };
  const feed = page => page.waitForSelector('#homeRequests .wish-card[data-wish-id]', { timeout: 30000 });
  try {
    const st = await S.openBrowser(browser, { origin, context: { serviceWorkers: 'allow' } }), page = await st.ctx.newPage();
    page.on('pageerror', e => st.pageErrors.push(e.message));
    await page.goto(origin); await feed(page);
    // прежняя версия сохранена целиком: оболочка лежит в кэше только вместе со всеми своими файлами
    await until(page, async () => { for (const k of await caches.keys()) if (await (await caches.open(k)).match(new URL('./', location.href).href)) return !!navigator.serviceWorker.controller; return false; });
    await check('FIX-008: новая версия без одного файла — три перезагрузки открывают рабочую прежнюю', async () => {
      release();
      for (let i = 1; i <= 3; i++) {
        await page.reload(); await feed(page);
        assert.equal(await build(page), version.build, 'перезагрузка № ' + i);
        assert.equal(await page.evaluate(() => typeof gimmiCore + typeof showRequest), 'objectfunction');
        // служебный скрипт новой версии уже установлен и управляет страницей — именно так ломалось раньше
        await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update().catch(() => {}); });
        await until(page, async next => { const r = await navigator.serviceWorker.getRegistration(); return (await caches.keys()).includes('gimi-pwa-' + next) && r.active?.state === 'activated' && !r.installing && !r.waiting; }, NEXT);
      }
      assert.deepEqual(st.pageErrors, []);
    });
    await check('FIX-008: недостающий файл появился — открывается новая версия', async () => {
      put(fresh, built(first));
      await page.reload(); await feed(page);
      assert.equal(await build(page), NEXT);
      assert.deepEqual(st.pageErrors, []);
    });
    await st.ctx.close();

    restore();
    const tab = await S.openBrowser(browser, { origin }), old = await tab.ctx.newPage();
    await old.goto(origin); await feed(old);
    const id = await old.locator('#homeRequests .wish-card[data-wish-id]').first().getAttribute('data-wish-id');
    const gone = fs.readdirSync(path.join(site, 'lazy')).find(f => /^wish-share-v164-/.test(f));
    const press = async () => { await old.evaluate(() => { document.getElementById('toast').textContent = ''; }); await old.evaluate(x => shareWish(x), id); return old.locator('#toast').textContent(); };
    fs.rmSync(path.join(site, 'lazy', gone));
    await check('FIX-012: версия на сайте та же — раздел не загрузился, текст про интернет', async () => {
      assert.equal(await press(), 'Проверь интернет и повтори загрузку.');
      assert.equal(await old.locator('#updateV152').count(), 0);
    });
    await check('FIX-012: вышла другая версия, раздела прежней нет — текст про обновление и кнопка', async () => {
      release();
      assert.equal(await press(), 'Вышло обновление. Обнови страницу, чтобы открыть раздел.');
      const bar = old.locator('#updateV152');
      assert.match(await bar.innerText(), /Вышло обновление ГИММИ\.\s+Обнови страницу, чтобы открыть раздел\./);
      assert(await bar.getByRole('button', { name: 'Обновить' }).isVisible());
    });
    await check('FIX-012: плашку закрыли — при следующей попытке она снова на месте; «Обновить» открывает новую версию', async () => {
      await old.getByRole('button', { name: 'Позже' }).click();
      assert.equal(await press(), 'Вышло обновление. Обнови страницу, чтобы открыть раздел.');
      await Promise.all([old.waitForNavigation({ waitUntil: 'domcontentloaded' }), old.locator('#updateV152').getByRole('button', { name: 'Обновить' }).click()]);
      await feed(old);
      assert.equal(await build(old), NEXT);
    });
    await check('FIX-012: сети нет — текст про интернет, обновление ни при чём', async () => {
      restore();
      await old.evaluate(() => { document.getElementById('updateV152')?.remove(); });
      await tab.ctx.setOffline(true);
      assert.equal(await press(), 'Проверь интернет и повтори загрузку.');
      assert.equal(await old.locator('#updateV152').count(), 0);
      await tab.ctx.setOffline(false);
    });
  } finally { await browser.close(); server.close(); fs.rmSync(site, { recursive: true, force: true }); }
  if (failed) { console.log('Не пройдено: ' + failed); process.exit(1); }
  console.log('update_whole_v164: все проверки пройдены');
})().catch(e => { console.error(e); process.exit(1); });
