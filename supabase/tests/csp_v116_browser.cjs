// Политика безопасности содержимого (deploy/regru/csp.txt) на стенде: вход, фото, чат, «Идём вместе».
// Запуск: STAND_CSP=report|enforce node supabase/tests/csp_v116_browser.cjs
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const MODE = process.env.STAND_CSP || 'report'; process.env.STAND_CSP = MODE;
const LOG = process.env.STAND_CSP_LOG || path.join(os.tmpdir(), `gimi-csp-${process.pid}.log`); process.env.STAND_CSP_LOG = LOG; fs.writeFileSync(LOG, '');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = 8161, ORIGIN = `http://localhost:${PORT}/`, M = '.overlay.show .modal';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700))); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAADAAAAAkCAIAAABAJy5dAAAAQUlEQVR4nO3OMQHAIADAMEDXhCERWfv39GRHoiDz2Wf8ybod+BIqQkWoCBWhIlSEilARKkJFqAgVoSJUhIpQESovNU8BxFZcHPsAAAAASUVORK5CYII=', 'base64');
(async () => {
  const n = Date.now() % 100000, buyer = S.addUser('cbuyer' + n), seller = S.addUser('cseller' + n);
  const server = await S.serve(PORT, '/'), browser = await chromium.launch();
  try {
    const head = await fetch(ORIGIN); const name = MODE === 'enforce' ? 'content-security-policy' : 'content-security-policy-report-only';
    check(`стенд отдаёт политику в режиме «${MODE === 'enforce' ? 'действует' : 'только отчёты'}» и X-Content-Type-Options`, !!head.headers.get(name) && head.headers.get('x-content-type-options') === 'nosniff');
    for (const desktop of [false, true]) {
      const tag = desktop ? 'компьютер' : 'телефон';
      const G = await S.openBrowser(browser, { desktop, origin: ORIGIN }), g = await G.open();
      check(`${tag}: страница загрузилась, библиотека подключения и лента работают`, await g.evaluate(() => typeof db !== 'undefined' && !!db && typeof requests !== 'undefined'));
      await g.evaluate(() => openAuth()); await g.waitForSelector(M + ' input[name=email]'); await g.fill(M + ' input[name=email]', buyer.email); await g.fill(M + ' input[name=password]', 'secret-password'); await g.click(M + ' button[type=submit][value=login]');
      await g.waitForFunction(() => typeof user !== 'undefined' && !!user, null, { timeout: 15000 }).catch(() => {});
      check(`${tag}: вход по почте работает`, await g.evaluate(() => !!user));
      await S.settle(g, 1500, 500); await g.evaluate(() => document.querySelector('.overlay.show') && closeModal());
      await g.fill('#wishInputV64', `Диван серый для проверки ${tag} ${n}`); await g.click('#wishBarV64 button[type=submit]'); await g.waitForSelector(M + ' form [name=title]'); await S.settle(g, 900);
      const file = g.locator(M + ' form input[type=file]').first();
      await file.setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PNG }); await S.settle(g, 1500, 500);
      const preview = await g.evaluate(() => [...document.querySelectorAll('.overlay.show .modal form img')].filter(i => /^blob:|^data:/.test(i.src)).map(i => i.naturalWidth));
      check(`${tag}: превью выбранного фото показывается`, preview.length >= 1 && preview.every(w => w > 0), preview);
      const next = async () => { const b = g.locator(M + ' form .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (await b.count()) { await b.scrollIntoViewIfNeeded(); await b.click(); await S.settle(g, 500); } };
      if (!await g.locator(M + ' form [name=budget]').isVisible()) await next();
      await g.fill(M + ' form [name=budget]', '30000');
      for (let i = 0; i < 3 && !await g.locator(M + ' form [type=submit]').isVisible(); i += 1) await next();
      const sub = g.locator(M + ' form [type=submit]').first(); await sub.scrollIntoViewIfNeeded(); await sub.click(); await S.settle(g, 700);
      const confirm = g.locator('#wishPublishConfirmV42'); if (await confirm.count()) { await confirm.scrollIntoViewIfNeeded(); await confirm.click(); }
      /* Ждём само событие, а не секунды: на загруженной машине публикация с фото занимает дольше четырёх секунд. */
      const wishId = () => admin(`select id from public.requests where buyer_id = ${q(buyer.id)} and title like ${q('%' + tag + ' ' + n)}`);
      for (let i = 0; i < 60 && !(/^[0-9a-f-]{36}$/.test(wishId()) && G.log.some(x => x.startsWith('STORAGE'))); i += 1) await S.settle(g, 500, 0);
      await S.settle(g, 1500, 500);
      const wish = wishId();
      check(`${tag}: желание с фото опубликовано, фото ушло в хранилище`, /^[0-9a-f-]{36}$/.test(wish) && G.log.some(x => x.startsWith('STORAGE')), { wish, errors: G.errors.slice(-3), text: await g.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.slice(0, 200)) });
      const offer = S.runAs(seller, `insert into public.offers (request_id,seller_id,price,description) values (${q(wish)},${q(seller.id)},${desktop ? 28000 : 27000},'Есть диван в наличии, привезу завтра') returning id`).trim();
      await g.reload({ waitUntil: 'load' }); await g.waitForFunction(() => typeof offers !== 'undefined' && offers.length > 0 && typeof openChat === 'function', null, { timeout: 30000 }).catch(() => {});
      await g.evaluate(id => openChat(id), offer); await g.waitForSelector(M + ' form[data-on-submit*="sendMessage"] textarea', { timeout: 10000 });
      await g.fill(M + ' form[data-on-submit*="sendMessage"] textarea', 'Добрый день, когда можно посмотреть?'); await g.click(M + ' button[aria-label="Отправить сообщение"]'); await S.settle(g, 1800, 500);
      check(`${tag}: сообщение в чате отправлено`, admin(`select count(*) from public.messages where offer_id = ${q(offer)} and sender_id = ${q(buyer.id)}`) === '1', G.errors.slice(-3));
      await g.evaluate(id => { closeModal(); showRequest(id); }, wish); await S.settle(g, 1000, 500);
      await g.waitForFunction(() => [...document.querySelectorAll('.overlay.show .modal .request-photo-gallery img')].some(i => !i.hidden && i.naturalWidth > 0), null, { timeout: 20000 }).catch(() => { /* ignore: итог — в проверке ниже */ });
      check(`${tag}: фото в карточке желания показывается`, await g.evaluate(() => [...document.querySelectorAll('.overlay.show .modal .request-photo-gallery img')].some(i => !i.hidden && i.naturalWidth > 0)));
      await g.evaluate(() => { closeModal(); navigate('meet'); }); await S.settle(g, 1500, 500);
      await g.evaluate(() => signOut()); await S.settle(g, 1500, 500);
      check(`${tag}: ошибок страницы нет`, G.pageErrors.length === 0, G.pageErrors);
      await G.ctx.close();
    }
    const seen = [...new Set(fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map(line => { const v = JSON.parse(line); return `${v.d} ← ${v.u}${v.s ? ' (' + v.s + ':' + v.l + ')' : ''}`; }))];
    check(`нарушений политики за весь сценарий нет (${MODE === 'enforce' ? 'политика действует' : 'режим отчётов'})`, seen.length === 0, seen);
  } catch (error) { failed += 1; console.log('FAIL  сценарий прерван — ' + error.message.split('\n').slice(0, 2).join(' ')); }
  await browser.close(); server.close();
  console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`); process.exit(failed ? 1 : 0);
})();
