// ГИММИ 158 (AUDIT-133): окно gimmiCore.ask вместо системных prompt()/confirm() — ввод, отмена, подтверждение,
// окно «Скопируй ссылку» без отмены. Только локальный стенд.
// Новый аудит, п. 441: окно перед глазами (телефон — внизу во всю ширину, компьютер — по центру), названо своим вопросом,
// в вопросе без поля курсор стоит на «Отмена» — случайный Enter ничего не удаляет.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8974), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const seller = S.addUser('ask158');
  S.admin(`insert into public.seller_subscriptions (seller_id,category,city,enabled) values (${S.q(seller.id)},'Спорт и отдых','',true)`);
  const subs = () => Number(S.admin(`select count(*) from public.seller_subscriptions where seller_id = ${S.q(seller.id)}`));
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const D = 'dialog.g-ask';
  const place = p => p.evaluate(sel => { const d = document.querySelector(sel), r = d.getBoundingClientRect(), b = [...d.querySelectorAll('button')].map(x => x.getBoundingClientRect());
    return { left: Math.round(r.left), right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom), dx: Math.round(r.left + r.width / 2 - innerWidth / 2), dy: Math.round(r.top + r.height / 2 - innerHeight / 2),
      wide: b.every(x => x.width > r.width - 60), stacked: b.length < 2 || b[1].top >= b[0].bottom, field: (f => f ? f.getBoundingClientRect().right <= r.right && f.getBoundingClientRect().left >= r.left : true)(d.querySelector('input,textarea')) }; }, D);
  try {
    const st = await S.openBrowser(browser, { origin, startAs: seller, context: { viewport: { width: 390, height: 844 } } });
    const p = await st.open();
    let native = 0; p.on('dialog', d => { native++; d.dismiss(); });
    await p.waitForFunction(() => !!window.gimmiCore?.ask && !!user);
    await p.evaluate(() => { window.__ask = gimmiCore.ask({ title: 'Причина', text: 'Минимум 4 символа', value: 'Нарушение' }); });
    await p.waitForSelector(D + '[open] input');
    const focused = await p.evaluate(sel => document.activeElement?.matches(sel + ' input'), D);
    await p.fill(D + ' input', 'Спам в переписке');
    await p.press(D + ' input', 'Enter');
    check('ввод: поле в фокусе, Enter возвращает текст, окно закрыто', focused && await p.evaluate(() => window.__ask) === 'Спам в переписке' && !(await p.$(D)), focused);
    await p.evaluate(() => { window.__ask = gimmiCore.ask({ title: 'Причина' }); });
    await p.waitForSelector(D + '[open]');
    await p.keyboard.press('Escape');
    check('Escape — отмена (null)', await p.evaluate(() => window.__ask) === null);
    await p.evaluate(() => { window.__ask = gimmiCore.ask({ title: 'Удалить подписку?', input: false, ok: 'Удалить', danger: true }); });
    await p.waitForSelector(D + '[open]');
    const confirmView = await p.evaluate(sel => { const d = document.querySelector(sel), ok = d.querySelector('button[value=ok]');
      return { field: !!d.querySelector('input,textarea'), buttons: [...d.querySelectorAll('button')].map(b => b.textContent), active: document.activeElement?.textContent, cls: d.className, warn: ok.classList.contains('warn'), okImage: getComputedStyle(ok).backgroundImage }; }, D);
    check('окно названо своим вопросом (для экранного диктора)', await p.getByRole('dialog', { name: 'Удалить подписку?' }).count() === 1);
    check('у окна своё имя стиля: правило полоски «Уточни у продавца» его не сдвигает', confirmView.cls === 'g-ask', confirmView);
    check('вопрос без поля: курсор на «Отмена», опасная кнопка красная', confirmView.active === 'Отмена' && confirmView.warn && confirmView.okImage === 'none', confirmView);
    const phone = await place(p);
    check('телефон: окно внизу во всю ширину, кнопки одна под другой во всю ширину', phone.left === 0 && phone.right === 0 && phone.bottom === 0 && phone.wide && phone.stacked, phone);
    await p.click(D + ' button[value=ok]');
    check('подтверждение: без поля, «Удалить»/«Отмена», ответ true', !confirmView.field && confirmView.buttons.join('|') === 'Удалить|Отмена' && await p.evaluate(() => window.__ask) === true, confirmView);
    // Настоящая кнопка «Удалить» у подписки: Enter сразу после открытия ничего не удаляет.
    const sub = S.admin(`select id from public.seller_subscriptions where seller_id = ${S.q(seller.id)}`);
    await p.evaluate(id => { void deleteSubscription(id); }, sub);
    await p.waitForSelector(D + '[open]');
    await p.keyboard.press('Enter');
    await p.waitForSelector(D, { state: 'detached' }); await S.settle(p, 1500, 100);
    check('Enter сразу после вопроса «Удалить подписку?» ничего не удаляет', subs() === 1, subs());
    await p.evaluate(id => { void deleteSubscription(id); }, sub);
    await p.waitForSelector(D + '[open]');
    await p.click(D + ' button[value=ok]');
    await p.waitForSelector(D, { state: 'detached' }); await S.settle(p, 2500, 100);
    check('нажатие «Удалить» удаляет подписку', subs() === 0, subs());
    await p.evaluate(() => { window.__ask = gimmiCore.ask({ title: '<b>Скопируй ссылку</b>', value: 'https://example.test/x', readonly: true, ok: 'Закрыть', cancel: null }); });
    await p.waitForSelector(D + '[open]');
    const copy = await p.evaluate(sel => ({ html: document.querySelector(sel + ' h3').innerHTML, ro: document.querySelector(sel + ' input').readOnly, selected: document.querySelector(sel + ' input').selectionEnd, buttons: document.querySelectorAll(sel + ' button').length }), D);
    await p.click(D + ' button[value=ok]');
    check('«Скопируй ссылку»: текст выделен, только чтение, одна кнопка, заголовок экранирован', copy.ro && copy.selected === 22 && copy.buttons === 1 && copy.html.startsWith('&lt;b&gt;'), copy);
    // Узкий экран 320: поле со ссылкой помещается в окно.
    await p.setViewportSize({ width: 320, height: 640 });
    await p.evaluate(() => { window.__ask = gimmiCore.ask({ title: 'Ссылка на желание', value: 'https://example.test/wish/9c625311-eec4-4907-9705-e2fee10302bc/', readonly: true, ok: 'Закрыть', cancel: null }); });
    await p.waitForSelector(D + '[open]');
    const narrow = await place(p);
    check('320 px: окно со ссылкой не шире экрана, поле внутри окна', narrow.left === 0 && narrow.right === 0 && narrow.bottom === 0 && narrow.field && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), narrow);
    await p.keyboard.press('Escape');
    // Компьютер: окно по центру экрана.
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.evaluate(() => { window.__ask = gimmiCore.ask({ title: 'Удалить подписку?', input: false, ok: 'Удалить', danger: true }); });
    await p.waitForSelector(D + '[open]');
    const desk = await place(p);
    check('компьютер: окно по центру, а не в левом верхнем углу', Math.abs(desk.dx) <= 1 && Math.abs(desk.dy) <= 1 && desk.left > 300, desk);
    await p.keyboard.press('Escape');
    check('Escape в вопросе — отказ (false)', await p.evaluate(() => window.__ask) === false);
    check('системные окна не открывались', native === 0, native);
    check('без ошибок страницы', st.pageErrors.length === 0, st.pageErrors.slice(0, 3));
    await st.ctx.close();
  } finally { await browser.close(); server.close(); }
  console.log(failed ? `ask_v158: не пройдено ${failed}` : 'ask_v158: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
