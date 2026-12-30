// ГИММИ (новый аудит, п. 538) на закрытом стенде, Chromium: проверка фото не отвечает.
// Форма желания закрывается через 20 секунд с объяснением, желание одно, загруженный файл не удаляется; на устройстве
// запоминается только путь файла. Проверка ответила — фото появляется: само при следующем открытии сайта (телефон)
// или по кнопке «Повторить фото сейчас» (компьютер). Отклонённое фото забывается. То же для фото в предложении.
// Запуск: STAND_DB=<база> PORT=<порт> node supabase/tests/photo_late_v164_browser.cjs [папка для снимков]
const { chromium } = require('playwright');
const zlib = require('zlib'), path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 9370), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || process.env.SHOT || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700))); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { try { if (await fn()) return true; } catch { /* ещё не готово */ } if (Date.now() > end) return false; await sleep(200); } };
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch { /* таблиц может не быть */ } };
function png(w, h, [r, g, b]) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3; raw[i] = (r + x * 3) & 255; raw[i + 1] = (g + y * 2) & 255; raw[i + 2] = b; }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(body) >>> 0); return Buffer.concat([len, body, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PIC = { name: 'divan.png', mimeType: 'image/png', buffer: png(320, 240, [200, 60, 40]) };
const M = '.overlay.show .modal', KEY = 'gimmi_photo_late_v164';

/* Серверная проверка фото: молчит (hang), отвечает как стенд (pass) или отклоняет (reject). */
function watchCheck(page) {
  const state = { mode: 'pass', calls: 0 }, cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  page.route('**/functions/v1/gimi-image-check-v116', route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    state.calls++;
    if (state.mode === 'hang') return; /* ответа нет */
    if (state.mode === 'reject') return route.fulfill({ status: 422, contentType: 'application/json', headers: cors, body: JSON.stringify({ ok: false, code: 'not_an_image', message: 'Файл повреждён или не является фотографией' }) });
    return route.fallback();
  });
  return state;
}
const start = async (browser, desktop, who) => {
  const st = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: who, context: { deviceScaleFactor: SHOTS ? 2 : 1 } }), page = await st.open();
  await page.waitForFunction(() => typeof user !== 'undefined' && !!user && !!profile, null, { timeout: 20000 });
  await S.settle(page, 1500, 300);
  return { st, page, check: watchCheck(page) };
};
const posts = st => st.log.filter(x => x === 'STORAGE POST').length, deletes = st => st.log.filter(x => x === 'STORAGE DELETE').length;
const saved = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) || '[]'), KEY);
const wishes = (who, title) => admin(`select coalesce(json_agg(json_build_object('id', id, 'photos', coalesce(array_length(image_paths, 1), 0), 'status', status)), '[]') from public.requests where buyer_id = ${q(who.id)} and title = ${q(title)}`);

/* Заполнить форму желания с одним фото и пройти её шаги до публикации. */
async function publish(page, title) {
  await page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); openRequestEditor(); });
  await page.waitForSelector(`${M} form [name=title]`, { timeout: 10000 });
  await page.evaluate(t => { const f = document.querySelector('.overlay.show .modal form [name=title]').form; const set = (n, v) => { const el = f.elements[n]; if (el) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } };
    set('title', t); set('categoryParent', 'Мебель'); set('category', 'Мебель'); set('city', 'Екатеринбург'); set('budget', '25000'); }, title);
  await page.setInputFiles(`${M} input[data-request-photos]`, PIC);
  await S.settle(page, 1500, 300);
  calm();
  for (let i = 0; i < 8; i++) {
    const state = await page.evaluate(() => { const f = document.querySelector('.overlay.show .modal form [name=title]')?.form; if (!f) return 'gone'; if (typeof requestEditorState !== 'undefined' && requestEditorState?.busy) return 'busy';
      const confirm = document.querySelector('.overlay.show .modal button[data-on-click^="confirmWishV42"]'); if (confirm && confirm.offsetParent) { confirm.click(); return 'confirm'; }
      const btn = [...f.querySelectorAll('[type=submit]')].filter(x => x.offsetParent).pop() || f.querySelector('[type=submit]'); if (btn.disabled) return 'busy'; f.requestSubmit(btn); return 'step'; });
    if (state === 'gone' || state === 'busy') break;
    await S.settle(page, 1500, 300);
  }
}
const formOpen = page => page.evaluate(() => !!document.querySelector('.overlay.show .modal form [name=title]'));
const notice = page => page.evaluate(() => { const n = document.querySelector('.overlay.show .modal [data-photo-late]'); return n ? { text: n.querySelector('p').textContent, button: n.querySelector('button')?.textContent || '' } : null; });

async function wish(browser, desktop) {
  const tag = desktop ? 'компьютер' : 'телефон', n = Date.now() % 1e6, buyer = S.addUser('late_b' + (desktop ? 'd' : 'm') + n), title = `Диван угловой ${desktop ? 'д' : 'т'}${n}`;
  const { st, page, check: fn } = await start(browser, desktop, buyer);
  console.log(`\n=== ЖЕЛАНИЕ · ${tag.toUpperCase()} ===`);
  fn.mode = 'hang';
  const t0 = Date.now(); await publish(page, title);
  const at5 = await (async () => { await until(() => Date.now() - t0 > 6000, 8000); return { open: await formOpen(page), list: JSON.parse(wishes(buyer, title)) }; })();
  check(`${tag}: проверка молчит — желание уже опубликовано без фото, форма пока ждёт`, at5.open && at5.list.length === 1 && at5.list[0].photos === 0, at5);
  const closed = await until(async () => !(await formOpen(page)), 40000), took = Date.now() - t0;
  check(`${tag}: форма закрылась сама не позже чем через 20 секунд ожидания проверки`, closed && took < 40000, took);
  check(`${tag}: в открытом желании — «Желание опубликовано. Фото ещё проверяется, добавим сами» и кнопка «Повторить фото сейчас»`, await until(async () => { const x = await notice(page); return x?.text === 'Желание опубликовано. Фото ещё проверяется, добавим сами.' && x.button === 'Повторить фото сейчас'; }, 10000), await notice(page));
  if (SHOTS) { await S.settle(page, 1500, 300); await page.locator(`${M} [data-photo-late]`).scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(SHOTS, `late-wish-${desktop ? '1280' : '390'}.png`) }); }
  let list = JSON.parse(wishes(buyer, title)), mem = await saved(page);
  const stored = () => Number(admin(`select count(*) from storage.objects where bucket_id = 'hochu-request-images' and owner = ${q(buyer.id)}`));
  check(`${tag}: желание одно, фото к нему ещё не прикреплено`, list.length === 1 && list[0].photos === 0 && list[0].status === 'open', list);
  check(`${tag}: загруженный файл не удалён: одна передача, ни одного удаления`, posts(st) === 1 && deletes(st) === 0 && stored() === 1, [posts(st), deletes(st), stored()]);
  check(`${tag}: на устройстве запомнен только путь файла и номер желания — без названия и самого снимка`, mem.length === 1 && mem[0].kind === 'wish' && mem[0].id === list[0].id && mem[0].user === buyer.id && mem[0].paths.length === 1 && mem[0].paths[0].startsWith(buyer.id + '/') && Object.keys(mem[0]).every(k => ['user', 'kind', 'id', 'paths', 'at', 'tries'].includes(k)), mem);
  await page.evaluate(() => closeModal());
  check(`${tag}: окно закрывается, «Дождись сохранения» больше нет`, await page.evaluate(() => !document.querySelector('.overlay.show')));

  fn.mode = 'pass';
  if (desktop) {
    await page.evaluate(id => showRequest(id), list[0].id);
    await page.waitForSelector(`${M} [data-action="photo-late-retry"]`, { timeout: 10000 });
    await page.click(`${M} [data-action="photo-late-retry"]`);
  } else {
    await S.reload(page, st); /* человек открыл сайт снова */
  }
  const done = await until(() => JSON.parse(wishes(buyer, title))[0]?.photos === 1, 40000);
  check(`${tag}: проверка ответила — фото появилось в желании ${desktop ? 'по кнопке «Повторить фото сейчас»' : 'само, когда сайт открыли снова'}`, done, wishes(buyer, title));
  check(`${tag}: файл заново не передавался, желание по-прежнему одно`, posts(st) === 1 && JSON.parse(wishes(buyer, title)).length === 1, [posts(st), wishes(buyer, title)]);
  check(`${tag}: запомненное фото с устройства убрано, строки о проверке больше нет`, await until(async () => (await saved(page)).length === 0 && !(await notice(page)), 10000), [await saved(page), await notice(page)]);

  console.log('  — фото не прошло проверку');
  await page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); });
  const title2 = title + ' второй'; fn.mode = 'hang';
  await publish(page, title2);
  check(`${tag}: второе желание тоже закрылось со строкой о проверке`, await until(async () => !(await formOpen(page)) && !!(await notice(page)), 45000), await notice(page));
  fn.mode = 'reject';
  await page.click(`${M} [data-action="photo-late-retry"]`);
  check(`${tag}: отклонённое фото забыто, строка убрана, желание осталось без фото`, await until(async () => (await saved(page)).length === 0 && !(await notice(page)), 30000) && JSON.parse(wishes(buyer, title2))[0]?.photos === 0, [await saved(page), wishes(buyer, title2)]);
  check(`${tag}: ошибок страницы нет`, st.pageErrors.length === 0, st.pageErrors);
  await st.ctx.close();
  return { buyer, wish: list[0].id };
}

async function offer(browser, desktop, wishId) {
  const tag = desktop ? 'компьютер' : 'телефон', n = Date.now() % 1e6, seller = S.addUser('late_s' + (desktop ? 'd' : 'm') + n);
  console.log(`\n=== ПРЕДЛОЖЕНИЕ · ${tag.toUpperCase()} ===`);
  const { st, page, check: fn } = await start(browser, desktop, seller), form = `${M} form`;
  await page.evaluate(id => showRequest(id), wishId); await S.settle(page, 1500, 500);
  await page.click(S.wishAction('button[data-on-click^="openOffer("]')); await page.waitForSelector(form + ' [name=price]', { timeout: 10000 }); await S.settle(page, 900);
  await page.fill(form + ' [name=price]', '21000'); await page.fill(form + ' [name=description]', 'Диван в наличии, фото приложено');
  const fold = page.locator(form + ' details.terms-fold-v87 > summary'); if (await fold.count()) { await fold.first().click(); await S.settle(page, 1500, 100); }
  for (const el of await page.locator(form + ' select[required], ' + form + ' input[required]').all()) {
    if (!await el.isVisible()) continue;
    if (['file', 'date', 'checkbox', 'radio'].includes(await el.getAttribute('type'))) continue;
    if (await el.inputValue().catch(() => 'x')) continue;
    if (await el.evaluate(e => e.tagName) === 'SELECT') await el.selectOption({ index: 1 }).catch(() => {}); else await el.fill('1').catch(() => {});
  }
  await page.setInputFiles(form + ' [name=photos]', PIC); await S.settle(page, 500);
  calm(); fn.mode = 'hang';
  await page.locator(form + ' [type=submit]').scrollIntoViewIfNeeded(); await page.click(form + ' [type=submit]');
  const ask = () => page.evaluate(() => { const d = document.querySelector('dialog.g-ask[open]'); return d ? { title: d.querySelector('h3').textContent, text: d.querySelector('p')?.textContent || '', buttons: [...d.querySelectorAll('button')].map(b => b.textContent) } : null; });
  check(`${tag}: проверка молчит — через 20 секунд форма закрыта, окно «Предложение отправлено. Фото ещё проверяется, добавим сами»`, await until(async () => { const a = await ask(); return a?.title === 'Предложение отправлено' && a.text === 'Фото ещё проверяется, добавим сами.' && a.buttons.join('|') === 'Повторить фото сейчас|Хорошо' && !(await page.evaluate(() => !!document.querySelector('.overlay.show .modal form [name=price]'))); }, 45000), await ask());
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `late-offer-${desktop ? '1280' : '390'}.png`) });
  const row = () => JSON.parse(admin(`select coalesce(json_agg(json_build_object('id', o.id, 'photos', (select count(*) from public.offer_images i where i.offer_id = o.id))), '[]') from public.offers o where o.request_id = ${q(wishId)} and o.seller_id = ${q(seller.id)}`));
  check(`${tag}: предложение одно, фото к нему ещё не прикреплено, файл не удалён`, row().length === 1 && row()[0].photos === 0 && posts(st) === 1 && deletes(st) === 0, [row(), posts(st), deletes(st)]);
  fn.mode = 'pass';
  await page.click('dialog.g-ask[open] button[value=ok]');
  check(`${tag}: «Повторить фото сейчас» — фото прикреплено к предложению без новой передачи файла`, await until(() => row()[0].photos === 1, 40000) && posts(st) === 1 && row().length === 1, [row(), posts(st)]);
  check(`${tag}: запомненное фото с устройства убрано`, await until(async () => (await saved(page)).length === 0, 10000), await saved(page));
  check(`${tag}: ошибок страницы нет`, st.pageErrors.length === 0, st.pageErrors);
  await st.ctx.close();
}

(async () => {
  const server = await S.serve(PORT), browser = await chromium.launch();
  try {
    for (const desktop of [false, true]) {
      const { wish: id } = await wish(browser, desktop);
      await offer(browser, desktop, id);
    }
  } catch (error) { failed++; console.log('СБОЙ ПРОВЕРКИ', String(error.stack || error).slice(0, 1200)); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
