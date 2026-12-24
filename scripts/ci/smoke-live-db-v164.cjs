// ГИММИ 164.3.49 (аудит, п. 097): дымовой тест собранного сайта против настоящей базы Supabase — до публикации.
// Только чтение от имени гостя: главная, каталог, карточка желания. Ничего не создаёт, не входит в аккаунт,
// не трогает личные данные; запросов — столько же, сколько у одного посетителя (≈20 на экран).
// Проверяет то, чего не видят тесты на закрытом стенде: новый код страницы работает с действующей схемой базы,
// правами гостя и настройками проекта. Запуск: node scripts/ci/smoke-live-db-v164.cjs
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
// Как на GitHub Pages: файлы из списка исключений не отдаются. Иначе тест не видит страницу, забытую при публикации (164.3.89, open/).
const hidden = [...fs.readFileSync(path.join(root, '_config.yml'), 'utf8').matchAll(/^ {2}- "(.+)"$/gm)].map(m => m[1]);
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const file = path.resolve(root, '.' + (url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname));
  const type = types[path.extname(file)];
  if (!type || !file.startsWith(root + path.sep) || hidden.some(h => path.relative(root, file).startsWith(h)) || !fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': type }).end(fs.readFileSync(file));
});

async function screen(browser, base, viewport) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' });
  const page = await ctx.newPage(), problems = [];
  page.on('pageerror', e => problems.push('ошибка страницы: ' + e.message));
  page.on('response', r => { const u = r.url(); if (u.includes('.supabase.co/') && r.status() >= 500) problems.push(`сервер ${r.status()}: ${new URL(u).pathname}`); });
  page.on('requestfailed', r => { const u = r.url(); if (u.startsWith(base) && r.failure()?.errorText !== 'net::ERR_ABORTED') problems.push('файл сайта не загрузился: ' + new URL(u).pathname); });
  const result = { width: viewport.width };
  await page.goto(base, { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForFunction(() => window.gimmiCore && typeof navigate === 'function', null, { timeout: 20000 });
  result.home = await page.locator('#home').isVisible();
  await page.evaluate(() => navigate('catalog'));
  await page.waitForFunction(() => document.querySelector('[data-wish-id]') || document.querySelector('#catalog .empty,#catalog [data-empty]'), null, { timeout: 20000 }).catch(() => problems.push('каталог не показал ни карточек, ни пустого состояния за 20 с'));
  result.cards = await page.locator('[data-wish-id]').count();
  if (result.cards) {
    const id = await page.locator('[data-wish-id]').first().getAttribute('data-wish-id');
    await page.evaluate(wish => showRequest(wish), id);
    await page.waitForFunction(() => document.querySelector('.overlay.show #modal') || document.querySelector('.overlay.show .modal'), null, { timeout: 20000 }).catch(() => problems.push('карточка желания не открылась за 20 с'));
    result.card = await page.locator('.overlay.show').count() > 0;
    // «Поделиться»: адрес из кнопки должен открыться у другого гостя и показать то же желание.
    const link = new URL(await page.evaluate(wish => publicWishLink(wish), id)), address = link.pathname.slice(link.origin === new URL(base).origin ? 1 : '/-/'.length);
    const guest = await ctx.newPage(), answer = await guest.goto(base + address + link.search, { timeout: 45000 });
    if (answer.status() !== 200) problems.push(`ссылка «Поделиться» отвечает ${answer.status()}: ${link.pathname}`);
    else if (link.pathname.endsWith('/open/')) await guest.waitForFunction(() => document.querySelector('.overlay.show'), null, { timeout: 30000 }).catch(() => problems.push('ссылка «Поделиться» не открыла желание за 30 с'));
    result.share = address.replace(id, '…');
  }
  await page.waitForTimeout(1500);   // поздние запросы карточки (предложения, отзывы) успевают вернуться
  await ctx.close();
  return { ...result, problems };
}

(async () => {
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  let failed = false;
  try {
    for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
      let r = await screen(browser, base, viewport);
      if (r.problems.length) { console.log(`повтор после сбоя (${viewport.width} px): ${r.problems.join('; ')}`); r = await screen(browser, base, viewport); }
      console.log(JSON.stringify(r));
      if (!r.home || r.problems.length || (r.cards && !r.card)) failed = true;
    }
  } finally { await browser.close(); server.close(); }
  if (failed) { console.error('Дымовой тест с рабочей базой не пройден — публиковать нельзя.'); process.exit(1); }
  console.log('Дымовой тест с рабочей базой пройден: главная, каталог и карточка работают у гостя.');
})().catch(e => { console.error(e); process.exit(1); });
