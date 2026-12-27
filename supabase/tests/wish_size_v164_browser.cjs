// ГИММИ (аудит 116, пп. 700, 701) на закрытом стенде, Chromium 390 (касание): размеры в желании и предложении раздела «Мебель»,
// рамка по размеру (жест, «−/+», стрелки, набор числом), «Входит, запас…» у продавца, строка «Что важно на этом фото?».
//   STAND_DB=<стенд> PORT=… node supabase/tests/wish_size_v164_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 8767), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const M = '.overlay.show #modal', PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 15000 }).then(() => true, () => false);
const text = (page, sel = M) => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ').trim(), sel);
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const enter = async (browser, who) => { const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who }), page = await st.open(''); page.setDefaultTimeout(15000); await page.waitForFunction(() => typeof user !== 'undefined' && !!user && typeof openRequest === 'function'); await S.settle(page, 1500, 300); return { st, page }; };
const field = (page, name) => page.evaluate(n => document.querySelector('.overlay.show #modal form').elements[n]?.value, name);
const sizes = async page => (await field(page, 'detail_width')) + '×' + (await field(page, 'detail_height'));

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, A = S.addUser('ws_a' + n), B = S.addUser('ws_b' + n); calm();
    const title = 'Шкаф для прихожей ' + n, as = await enter(browser, A), a = as.page;

    console.log('Покупатель: поля и рамка');
    await a.evaluate(() => openRequest({ title: 'Дрель ударная', category: 'Ноутбуки' }));
    check('в других разделах полей размера нет', await a.locator(M + ' [name=detail_width]').count() === 0 && await a.locator(M + ' form').count() === 1);
    await a.evaluate(t => { closeModal(); openRequest({ title: t, category: 'Шкафы и комоды', city: 'Тюмень', budget: 30000 }); }, title);
    check('пока фото нет, вопроса о фото нет', await a.locator('[name=detail_photo]').isHidden() && await a.locator('[name=detail_photo]').isDisabled());
    await a.setInputFiles(M + ' [data-request-photos]', { name: 'a.png', mimeType: 'image/png', buffer: PIXEL });
    check('с фото появляется необязательная строка «Что важно на этом фото?»', await a.locator('[name=detail_photo]').isVisible() && /Что важно на этом фото\?/.test(await text(a)) && !await a.evaluate(() => document.querySelector('[name=detail_photo]').required));
    await a.fill('[name=detail_photo]', 'Важен цвет, ручки можно другие'); await shot(a, 'photo');
    await a.evaluate(() => { showWizardStepV59(document.querySelector('.overlay.show form'), 2); document.querySelector('.overlay.show .wizard-optional-v59').open = true; });
    await a.locator('[data-action="size-frame"]').click(); await a.waitForSelector('.g-size-dot'); await S.settle(a, 1500, 200);
    check('рамка открыта, пустые поля сами не заполнились', await sizes(a) === '×' && /Потяни золотую точку или впиши числа/.test(await text(a, '.g-size-say')), await sizes(a));
    const cdp = await a.context().newCDPSession(a), at = async () => { const b = await a.locator('.g-size-dot').boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const touch = async (from, dx, dy) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] }); for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + dx * i / 8, y: from.y + dy * i / 8 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
    const top = () => a.evaluate(() => document.getElementById('modal').scrollTop), was = await top();
    await touch(await at(), 30, -40);
    const pulled = (await sizes(a)).split('×').map(Number);
    check('тянешь золотую точку — меняются ширина и высота, шаг 5 см, страница под пальцем стоит', pulled[0] > 120 && pulled[0] % 5 === 0 && pulled[1] > 90 && pulled[1] % 5 === 0 && await top() === was, [pulled, was, await top()]);
    await touch(await at(), 400, 0);
    check('золотая точка не уходит за край рисунка', await a.evaluate(() => { const s = document.querySelector('.g-size').getBoundingClientRect(), d = document.querySelector('.g-size-dot').getBoundingClientRect(); return d.right <= s.right + 1 && d.top >= s.top - 1; }));
    const scene = await a.locator('.g-size').boundingBox();
    await touch({ x: scene.x + 60, y: scene.y + 200 }, 0, -120);
    check('рисунок не мешает листать страницу пальцем', await until(a, y => document.getElementById('modal').scrollTop > y + 40, was), [was, await top()]);
    await a.fill('[name=detail_width]', '120'); await a.fill('[name=detail_height]', '90');
    await a.getByRole('button', { name: 'Ширина больше' }).click(); await a.getByRole('button', { name: 'Высота меньше' }).click();
    check('«+» и «−» меняют на сантиметр', await sizes(a) === '121×89', await sizes(a));
    await a.locator('.g-size-dot').press('ArrowLeft'); await a.locator('.g-size-dot').press('Shift+ArrowUp');
    check('стрелки на точке: 1 см, с Shift — 10 см', await sizes(a) === '120×99', await sizes(a));
    await a.fill('[name=detail_width]', '1001');
    check('больше 1000 см не принимается', !await a.evaluate(() => document.querySelector('[name=detail_width]').checkValidity()));
    await a.fill('[name=detail_width]', '90'); await a.fill('[name=detail_height]', '210'); await a.selectOption('[name=detail_height_as]', 'ровно');
    check('под рамкой — словами, что уйдёт в желание', /В желании: ширина не больше 90 см, высота ровно 210 см\./.test(await text(a, '.g-size-say')), await text(a, '.g-size-say'));
    check('форма без горизонтальной прокрутки', await a.evaluate(() => { const m = document.getElementById('modal'); return m.scrollWidth <= m.clientWidth + 1; })); await shot(a, 'frame');
    calm(); await a.evaluate(() => document.querySelector('.overlay.show form').requestSubmit()); await a.waitForSelector('#wishPreviewV42');
    check('на проверке — размеры и строка о фото', /Ширина не больше 90 см Высота ровно 210 см Важно на фото Важен цвет, ручки можно другие/.test(await text(a, '#wishPreviewV42 article')), await text(a, '#wishPreviewV42 article'));
    /* само фото на стенде не загружаем: публикуем то же описание записью */
    const said = await a.evaluate(() => requestDescription(new FormData(wishPreviewV42.form), 'Шкафы и комоды'));
    check('в описании — обычные строки', said === 'Ширина: не больше 90 см\nВысота: ровно 210 см\nВажно на фото: Важен цвет, ручки можно другие\nБюджет указан за штуку', said);
    await a.evaluate(() => closeModal());
    const W = S.runAs(A, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(A.id)}, ${q(title)}, ${q(said)}, 'Шкафы и комоды', 'Тюмень', 30000) returning id`);
    await a.evaluate(async id => { await refreshAll(); openRequestEditor(id); }, W); await a.waitForSelector(M + ' [name=detail_width]', { state: 'attached' });
    const back = await a.evaluate(() => { const e = document.querySelector('.overlay.show form').elements; return ['detail_width', 'detail_width_as', 'detail_height', 'detail_height_as', 'detail_photo', 'description'].map(k => e[k].value).join('|'); });
    check('правка раскладывает строки обратно по полям', back === '90|не больше|210|ровно|Важен цвет, ручки можно другие|', back);

    console.log('Продавец');
    const b = (await enter(browser, B)).page, note = () => text(b, '.g-size-box [role=status]');
    await b.evaluate(async id => { if (!requests.some(r => r.id === id)) await refreshAll(); openOffer(id); }, W); await b.waitForSelector('.g-size-box');
    check('форма предложения называет нужный размер и то, что важно на фото', /Покупателю нужно: ширина не больше 90 см, высота ровно 210 см\./.test(await text(b)) && /Важно на фото: Важен цвет/.test(await text(b)), await text(b));
    await b.fill('[name=detail_width]', '83');
    check('одно число: запас по ширине, просим высоту', await note() === 'Запас 7 см по ширине. Осталось указать высоту.', await note());
    await b.fill('[name=detail_height]', '210');
    check('«Входит, запас 7 см по ширине, по высоте точно»', await note() === 'Входит, запас 7 см по ширине, по высоте точно.' && await b.locator('[data-action="size-alt"]').isHidden(), await note()); await b.locator('.g-size-box').scrollIntoViewIfNeeded(); await shot(b, 'fits');
    await b.fill('[name=detail_width]', '98');
    check('«Ширина больше на 8 см» и готовая отметка альтернативы', await note() === 'Ширина больше на 8 см.' && await b.locator('[data-action="size-alt"]').isVisible(), await note()); await shot(b, 'wider');
    await b.locator('[data-action="size-alt"]').click();
    check('отличие записано словами', await b.isChecked('[name=alt_offer_v117]') && await field(b, 'alt_diff_v117') === 'Ширина 98 см вместо 90 см', await field(b, 'alt_diff_v117'));
    await b.fill('[name=price]', '28000'); await b.fill(M + ' [name=description]', 'Шкаф новый, на складе'); calm();
    await b.evaluate(() => document.querySelector('.overlay.show form').requestSubmit());
    let row = null; for (let i = 0; i < 40 && !row; i++) { row = admin(`select description from public.offers where request_id = ${q(W)}`); if (!row) await S.settle(b, 500, 100); }
    check('размеры вещи — строками в предложении', /(^|\n)Ширина: 98 см\nВысота: 210 см\nШкаф новый, на складе$/.test(row), row);

    console.log('Покупатель сверяет');
    const fit = await a.evaluate(async id => { closeModal(); await refreshAll(); const r = requests.find(x => x.id === id), o = offers.find(x => x.request_id === id); return offerFit(r, o).checks.filter(c => /Ширина|Высота/.test(c.label)).map(c => [c.label, c.state, c.actual, c.wanted].join(' ')); }, W);
    check('те же числа у покупателя: ширина не подходит, высота совпала', fit.join('|') === 'Ширина mismatch 98 см не больше 90 см|Высота match 210 см ровно 210 см', fit);
    check('страницы без ошибок', !as.st.pageErrors.length, as.st.pageErrors);
  } catch (error) { failed++; console.log('FAIL  тест прерван — ' + String(error.stack || error).slice(0, 900)); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
