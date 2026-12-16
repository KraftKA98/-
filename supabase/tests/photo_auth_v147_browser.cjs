// ГИММИ 147: сквозной путь проверки фото в браузере на настоящем проекте.
// Продавец A загружает фото → продавец B загружает то же фото, пересжатое и уменьшенное → у B красная пометка и подсказка,
// покупатель видит пометку под фото B (и не видит под фото A), жмёт «Попросить фото» → в чате появляется просьба.
//   GIMI_BASE=https://kraftka98.github.io/-/ GIMI_PHOTO_USERS='почта1:пароль1,почта2:пароль2,почта3:пароль3' node supabase/tests/photo_auth_v147_browser.cjs
// Аккаунты: покупатель, продавец A, продавец B (без двухфакторной защиты). Тест создаёт желание «Тест v147 …»; удаляйте данные вместе с аккаунтами.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const base = process.env.GIMI_BASE, users = (process.env.GIMI_PHOTO_USERS || '').split(',').map(x => { const i = x.indexOf(':'); return { email: x.slice(0, i), password: x.slice(i + 1) }; });
if (!base || users.length !== 3 || !users[2].password) { console.log('skip: задайте GIMI_BASE и GIMI_PHOTO_USERS (три аккаунта)'); process.exit(0); }
let passed = 0; const ok = (name, cond, extra) => { assert(cond, name + (extra ? ' — ' + extra : '')); passed++; console.log('ok ' + name); };
const fx = name => fs.readFileSync(path.join(__dirname, 'fixtures/photo-v147', name)).toString('base64');
const TITLE = 'Тест v147: фотоаппарат для проверки фото ' + Date.now().toString(36);

(async () => {
  const browser = await chromium.launch(), errors = [];
  const shot = (page, name) => process.env.GIMI_SHOTS ? page.screenshot({ path: process.env.GIMI_SHOTS + '/' + name + '.png', fullPage: false }) : null;
  async function session(who, viewport = { width: 420, height: 900 }, scheme = 'light') {
    const context = await browser.newContext({ viewport, colorScheme: scheme }), page = await context.newPage();
    // Локальная сборка: функции принимают запросы только с адреса сайта, поэтому для них тест подставляет адрес сайта.
    if (/^http:\/\/(127\.0\.0\.1|localhost)/.test(base)) {
      const local = new URL(base).origin, cors = { 'access-control-allow-origin': local, 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
      await context.route('**/functions/v1/**', async route => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const r = await route.fetch({ headers: { ...route.request().headers(), origin: 'https://kraftka98.github.io' } });
        return route.fulfill({ response: r, headers: { ...r.headers(), ...cors } });
      });
    }
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof db !== 'undefined' && !!db && !!window.gimiPhotoAuthV147, null, { timeout: 30000 });
    await page.evaluate(() => openAuth());
    await page.locator('#modal [data-auth-tab-v77="login"]').click({ timeout: 2000 }).catch(() => {});
    await page.locator('#modal input[type=email]:visible').first().fill(who.email);
    await page.locator('#modal input[type=password]:visible').first().fill(who.password);
    await page.locator('#modal input[type=password]:visible').first().press('Enter');
    await page.waitForFunction(() => typeof user !== 'undefined' && !!user && typeof profile !== 'undefined' && !!profile, null, { timeout: 20000 });
    await page.waitForTimeout(1200);
    return page;
  }
  const until = async (what, fn, ms = 45000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 1000)); } throw Error('не дождались: ' + what); };

  /* Покупатель публикует желание (обычной вставкой под своими правами — как форма сайта). */
  const buyer = await session(users[0], { width: 1280, height: 900 });
  const wish = await buyer.evaluate(async title => { const r = await db.from('requests').insert({ buyer_id: user.id, title, description: 'Тестовая запись проверки фото, будет удалена.', category: 'Электроника', city: 'Екатеринбург', budget: 30000 }).select('id').single(); if (r.error) throw Error(r.error.message); return r.data.id; }, TITLE);
  ok('желание опубликовано', !!wish);

  /* Продавец отправляет отклик с фото: та же загрузка, что в форме отклика (uploadFileV54 → проверка файла → проверка подлинности). */
  async function offerWithPhotos(page, photos) {
    return page.evaluate(async ([wish, photos]) => {
      const o = await db.from('offers').insert({ request_id: wish, seller_id: user.id, price: 25000, description: 'Состояние: Б/у. Тест v147.' }).select('id').single();
      if (o.error) throw Error(o.error.message);
      const times = [], paths = [];
      for (const b64 of photos) {
        const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), file = new File([bytes], 'photo.jpg', { type: 'image/jpeg' });
        const p = user.id + '/' + o.data.id + '/' + crypto.randomUUID() + '.jpg', form = document.createElement('form'), t0 = performance.now();
        const up = await uploadFileV54('hochu-offer-images', p, file, form); if (up.error) throw Error(up.error.message || 'upload');
        times.push(Math.round(performance.now() - t0));
        const r = await db.from('offer_images').insert({ offer_id: o.data.id, path: p }); if (r.error) throw Error(r.error.message);
        paths.push(p);
      }
      return { offer: o.data.id, paths, times };
    }, [wish, photos]);
  }
  const A = await session(users[1]);
  const a = await offerWithPhotos(A, [fx('scene1-same.jpg'), fx('scene1-bright.jpg')]);
  ok('продавец A загрузил два фото; загрузка не ждёт проверку подлинности', a.paths.length === 2, 'время: ' + a.times.join(', ') + ' мс');
  await until('отпечатки фото A сохранены', () => A.evaluate(async p => (await db.functions.invoke('gimi-photo-auth-v147', { body: { bucket: 'hochu-offer-images', path: p } })).data?.ok, a.paths[1]));
  await A.waitForTimeout(1500);
  ok('своё повторное фото (второе фото A похоже на первое) не помечается', !(await A.locator('#photoHintV147').count()));

  const B = await session(users[2]);
  const b = await offerWithPhotos(B, [fx('scene1-small.jpg')]);
  ok('продавец B загрузил уменьшенную и пересжатую копию', b.paths.length === 1, 'время: ' + b.times.join(' мс'));
  await until('подсказка продавцу B', () => B.locator('#photoHintV147').count());
  const hint = await B.locator('#photoHintV147').innerText();
  ok('продавцу B: «…Покупатели больше доверяют своим фото…» и «Заменить фото»', hint.includes('Покупатели больше доверяют своим фото — сфотографируйте товар сами') && hint.includes('Заменить фото'));
  await shot(B, 'seller-hint');
  ok('загрузка у B прошла, ничего не заблокировано', await B.evaluate(async o => (await db.from('offer_images').select('id').eq('offer_id', o)).data.length === 1, b.offer));

  /* Обычный пользователь не может прочитать отпечатки и найденные страницы. */
  ok('таблица отпечатков недоступна обычному пользователю', await B.evaluate(async () => { const r = await db.schema('gimi_v147_private').from('prints').select('*').limit(1); return !!r.error || !(r.data || []).length; }));
  ok('функции проверки и админки закрыты для обычного пользователя', await B.evaluate(async () => { const p = await db.rpc('gimi_photo_print_v147', { p_bucket: 'hochu-offer-images', p_path: 'x', p_hash: '0000000000000000', p_sig: '0'.repeat(256) }); const ad = await db.rpc('gimi_photo_admin_v147', { p_action: 'list', p_data: {} }); return !!p.error && !!ad.error; }));
  ok('продавец A не видит пометки к чужому отклику', await A.evaluate(async p => JSON.stringify((await db.rpc('gimi_photo_marks_v147', { p_paths: [p] })).data) === '[]', b.paths[0]));

  /* Покупатель: страница желания — пометка только под фото B. */
  await buyer.evaluate(() => refreshAll());
  await buyer.evaluate(id => showRequest(id), wish);
  await until('пометка у отклика B', () => buyer.locator(`[data-photo-mark-v147="${b.offer}"]`).count(), 30000);
  const mark = buyer.locator(`[data-photo-mark-v147="${b.offer}"]`).first();
  ok('покупатель видит красную пометку «Это фото уже использовал другой продавец на ГИММИ»', (await mark.innerText()).includes('Это фото уже использовал другой продавец на ГИММИ') && await mark.evaluate(n => n.classList.contains('tone-dup')));
  ok('под фото A пометки нет (A загрузил фото первым)', !(await buyer.locator(`[data-photo-mark-v147="${a.offer}"]`).count()));
  ok('у красной пометки есть «Попросить фото» и «Пожаловаться», ссылок нет', await mark.locator('[data-pm-act=ask]').count() === 1 && await mark.locator('[data-pm-act=report]').count() === 1 && !(await mark.locator('a').count()));
  await mark.locator('[data-pm-act=toggle]').click();
  ok('по нажатию — пояснение, почему это не обязательно обман', (await mark.locator('.photo-mark-why-v147').isVisible()) && (await mark.locator('.photo-mark-why-v147').innerText()).includes('не обязательно'));
  await shot(buyer, 'buyer-mark-desktop');
  await mark.locator('[data-pm-act=ask]').click();
  const sent = await until('просьба в чате', () => buyer.evaluate(async o => (await db.from('messages').select('body').eq('offer_id', o)).data?.[0]?.body, b.offer));
  ok('в чат ушло: «Сфотографируйте, пожалуйста, товар рядом с листком, где написано „ГИММИ“ и сегодняшняя дата»', sent === 'Сфотографируйте, пожалуйста, товар рядом с листком, где написано „ГИММИ“ и сегодняшняя дата');
  await buyer.waitForTimeout(2500);
  ok('после просьбы открылся чат с продавцом, пометка видна и в чате', await buyer.locator('#chatMessages').count() === 1 && await until('пометка в чате', () => buyer.locator('.photo-mark-v147.in-chat-v147').count(), 15000) > 0);
  await shot(buyer, 'buyer-chat');

  /* Тёмная тема на телефоне у покупателя. */
  const dark = await session(users[0], { width: 390, height: 844 }, 'dark');
  await dark.evaluate(() => { try { localStorage.setItem('theme', 'dark'); } catch {} });
  await dark.evaluate(id => showRequest(id), wish);
  await until('пометка на телефоне', () => dark.locator(`[data-photo-mark-v147="${b.offer}"]`).count(), 30000);
  ok('на телефоне пометка помещается по ширине', await dark.locator(`[data-photo-mark-v147="${b.offer}"]`).first().evaluate(n => n.getBoundingClientRect().right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1));
  await shot(dark, 'buyer-mark-phone-dark');

  /* Продавец B видит ту же пометку у своего отклика, с кнопкой замены. */
  await B.evaluate(() => refreshAll()); await B.evaluate(id => showRequest(id), wish);
  await until('пометка у продавца', () => B.locator(`[data-photo-mark-v147="${b.offer}"] [data-pm-act=replace]`).count(), 30000);
  ok('продавец B видит пометку у своего отклика и «Заменить фото», без «Пожаловаться»', !(await B.locator(`[data-photo-mark-v147="${b.offer}"] [data-pm-act=report]`).count()));

  ok('ошибок JavaScript на страницах нет', !errors.length, errors.join(' | '));
  console.log(JSON.stringify({ wish, a: a.offer, b: b.offer, bPath: b.paths[0], aPath: a.paths[0], timesA: a.times, timesB: b.times }));
  console.log(`\nИтого: ${passed} пройдено`);
  await browser.close();
})().catch(e => { console.error('ОШИБКА: ' + e.message); process.exit(1); });
