// ГИММИ 148: сквозной путь «Похожее в магазинах» в браузере на настоящем проекте.
// Нужны: включённый блок, фид с рекламодателем и erid, загруженные товары и желание автора старше суток без откликов
// с выполненным подбором (gimi_v148_private.match). Проверяется: автор видит блок (телефон, светлая и тёмная тема,
// горизонтальная прокрутка, пометка «Реклама», «i» с рекламодателем и erid), другой пользователь — нет; переход по карточке
// идёт через gimi-go-v148 на адрес из фида с номером желания в subid; статистика в админке; отклик продавца сворачивает
// блок под отклики; «Не показывать» запоминается.
//   GIMI_BASE=https://kraftka98.github.io/-/ GIMI_SHOPS_WISH=<uuid> GIMI_SHOPS_USERS='автор:пароль,другой:пароль,продавец:пароль,админ:пароль' node supabase/tests/shops_v148_browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.GIMI_BASE, wish = process.env.GIMI_SHOPS_WISH;
const users = (process.env.GIMI_SHOPS_USERS || '').split(',').map(x => { const i = x.indexOf(':'); return { email: x.slice(0, i), password: x.slice(i + 1) }; });
if (!base || !wish || users.length !== 4 || !users[3].password) { console.log('skip: задайте GIMI_BASE, GIMI_SHOPS_WISH и GIMI_SHOPS_USERS (четыре аккаунта)'); process.exit(0); }
let passed = 0; const ok = (name, cond, extra) => { assert(cond, name + (extra ? ' — ' + extra : '')); passed++; console.log('ok ' + name); };
const BOX = '#modal [data-shops-v148]';

(async () => {
  const browser = await chromium.launch(), errors = [];
  const shot = (page, name) => process.env.GIMI_SHOTS ? page.screenshot({ path: process.env.GIMI_SHOTS + '/' + name + '.png' }) : null;
  async function session(who, viewport = { width: 390, height: 844 }, scheme = 'light') {
    const context = await browser.newContext({ viewport, colorScheme: scheme }), page = await context.newPage();
    if (/^http:\/\/(127\.0\.0\.1|localhost)/.test(base)) {
      const local = new URL(base).origin, cors = { 'access-control-allow-origin': local, 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
      await context.route(u => /\/functions\/v1\//.test(String(u)) && !/gimi-go-v148/.test(String(u)), async route => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const r = await route.fetch({ headers: { ...route.request().headers(), origin: 'https://kraftka98.github.io' } });
        return route.fulfill({ response: r, headers: { ...r.headers(), ...cors } });
      });
    }
    // Адреса тестового магазина не существуют: вместо них — пустая страница, чтобы увидеть, куда привёл переход.
    await context.route('https://shop.example.com/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>магазин</p>' }));
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof db !== 'undefined' && !!db && !!window.gimiShopsV148, null, { timeout: 30000 });
    await page.evaluate(() => openAuth());
    await page.locator('#modal [data-auth-tab-v77="login"]').click({ timeout: 2000 }).catch(() => {});
    await page.locator('#modal input[type=email]:visible').first().fill(who.email);
    await page.locator('#modal input[type=password]:visible').first().fill(who.password);
    await page.locator('#modal input[type=password]:visible').first().press('Enter');
    await page.waitForFunction(() => typeof user !== 'undefined' && !!user && typeof profile !== 'undefined' && !!profile, null, { timeout: 20000 });
    await page.waitForTimeout(1200);
    return page;
  }
  const open = async page => { await page.evaluate(() => typeof refreshAll === 'function' && refreshAll()).catch(() => {}); await page.waitForTimeout(800); await page.evaluate(id => showRequest(id), wish); };

  /* Автор на телефоне */
  const buyer = await session(users[0]);
  await open(buyer);
  await buyer.waitForSelector(BOX, { timeout: 20000 });
  const info = await buyer.evaluate(sel => {
    const box = document.querySelector(sel), row = box.querySelector('.shops-row-v148'), offers = document.querySelector('#modal .wish-offers-v132');
    return { cards: box.querySelectorAll('.shops-card-v148').length, ad: box.querySelector('.shops-ad-v148')?.textContent.trim(), before: box.nextElementSibling === offers,
      scroll: row.scrollWidth > row.clientWidth, overflow: getComputedStyle(row).overflowX, lazy: [...box.querySelectorAll('img')].every(i => i.loading === 'lazy'),
      hrefs: [...box.querySelectorAll('a.shops-card-v148')].map(a => a.href), rel: box.querySelector('a.shops-card-v148').rel, page: document.documentElement.scrollWidth <= innerWidth + 1 };
  }, BOX);
  ok('автор видит блок с 3–6 карточками', info.cards >= 3 && info.cards <= 6, String(info.cards));
  ok('пометка «Реклама»', info.ad === 'Реклама');
  ok('блок стоит над откликами (откликов нет)', info.before);
  ok('на телефоне карточки прокручиваются вбок, страница не шире экрана', info.scroll && /auto|scroll/.test(info.overflow) && info.page);
  ok('картинки грузятся лениво', info.lazy);
  ok('ссылки ведут через gimi-go-v148 и содержат только номер товара и желания', info.hrefs.every(h => /\/functions\/v1\/gimi-go-v148\?i=\d+&w=[0-9a-f-]{36}$/.test(h)), info.hrefs[0]);
  ok('ссылка помечена как реклама и не передаёт адрес страницы', /sponsored/.test(info.rel) && /noreferrer/.test(info.rel));
  await buyer.locator(BOX + ' [data-shops-act=info]').click();
  const about = await buyer.locator(BOX + ' .shops-about-v148').innerText();
  ok('«i» показывает рекламодателя и erid', /ООО/.test(about) && /erid: \S+/.test(about), about);
  await shot(buyer, 'shops-phone-light');

  /* Переход по карточке */
  // Ответ функции перехода — 302 с адресом из фида (дальше браузер уходит на сайт магазина).
  const go = buyer.context().waitForEvent('response', { predicate: r => /gimi-go-v148/.test(r.url()), timeout: 20000 });
  await buyer.locator(BOX + ' a.shops-card-v148').first().click();
  const res = await go, landed = res.headers().location || '';
  ok('функция перехода отвечает переадресацией 302', res.status() === 302, String(res.status()));
  ok('переход ведёт на адрес товара из фида с номером желания в subid', new URL(landed).searchParams.get('subid') === wish && !/gimi-go/.test(landed), landed);

  /* Тёмная тема */
  const dark = await session(users[0], { width: 390, height: 844 }, 'dark');
  await dark.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /Тёмный экран/.test(x.getAttribute('aria-label') || '')); b?.click(); });
  await open(dark); await dark.waitForSelector(BOX, { timeout: 20000 });
  ok('в тёмной теме блок тоже виден', await dark.locator(BOX).isVisible());
  await shot(dark, 'shops-phone-dark'); await dark.context().close();

  /* Другой пользователь */
  const other = await session(users[1]);
  await open(other); await other.waitForTimeout(3000);
  ok('другой пользователь блок не видит', await other.locator(BOX).count() === 0);
  await other.context().close();

  /* Статистика в админке */
  const admin = await session(users[3], { width: 1280, height: 900 });
  await admin.waitForFunction(() => typeof isAdmin !== 'undefined' && isAdmin, null, { timeout: 20000 });
  await admin.evaluate(() => navigate('admin'));
  await admin.locator('[data-shops-admin-tab-v148]').click({ timeout: 20000 });
  await admin.waitForSelector('#adminShopsV148 .shops-stats-v148', { timeout: 20000 });
  const stats = await admin.locator('#adminShopsV148').innerText();
  ok('в админке видны показы и переходы по магазину и категории', /Тестовый магазин v148\s+\d+\s+[1-9]/.test(stats), stats.slice(0, 600));
  ok('фид отмечен «Маркировка заполнена»', /Маркировка заполнена/.test(stats));
  await shot(admin, 'shops-admin'); await admin.context().close();

  /* Отклик продавца — блок уходит под отклики и сворачивается */
  const seller = await session(users[2], { width: 1280, height: 900 });
  const offer = await seller.evaluate(async id => { const o = await db.from('offers').insert({ request_id: id, seller_id: user.id, price: 26000, description: 'Состояние: Новое. Тест v148.' }).select('id').single(); if (o.error) throw Error(o.error.message); return o.data.id; }, wish);
  ok('продавец откликнулся', !!offer); await seller.context().close();
  const later = await session(users[0]);
  await open(later); await later.waitForSelector(BOX, { timeout: 20000 });
  const folded = await later.evaluate(sel => { const box = document.querySelector(sel), offers = document.querySelector('#modal .wish-offers-v132'); const d = box.querySelector('details'); return { after: offers.nextElementSibling === box, closed: !!d && !d.open }; }, BOX);
  ok('после отклика блок под откликами и свёрнут', folded.after && folded.closed, JSON.stringify(folded));
  await later.locator(BOX + ' summary').click();
  await shot(later, 'shops-folded');
  await later.locator(BOX + ' [data-shops-act=hide]').click();
  await later.waitForSelector(BOX, { state: 'detached', timeout: 10000 });
  ok('«Не показывать» убирает блок', true);
  await later.reload(); await later.waitForFunction(() => typeof user !== 'undefined' && !!user, null, { timeout: 20000 });
  await open(later); await later.waitForTimeout(3000);
  ok('после перезагрузки блок не возвращается', await later.locator(BOX).count() === 0);

  ok('нет ошибок JavaScript', !errors.length, errors.join(' | '));
  console.log(`\nИтого: ${passed} пройдено`);
  await browser.close();
})().catch(e => { console.error('НЕ ПРОЙДЕНО:', e.message); process.exit(1); });
