// Аудит 116, пп. 669, 677, 678 (форма группы), 679, 681 на закрытом стенде, Chromium (это не настоящий iPhone).
//  · 669 — авансы выключены: форма говорит об этом, цену не спрашивает, сумма — в примечании, день — из желания; второй человек
//    занимает место, слова «аванс» на экране встречи нет; назначенную раньше платную встречу организатор открывает одной кнопкой;
//  · 677 — форма «Позвать людей» сохраняет черновик, прошедший день просит выбрать заново, чужому на устройстве его не видно;
//  · 679 — список встреч не переписывается, пока данные те же и пока карточка сдвинута;
//  · 681 — «Приходи…» только занявшему место; формат не выбран заранее; после «Скрыть» одна плашка;
//  · 678 — пустая форма группы: одна причина у верхнего поля; «2 тыс» понимается.
// Запуск: STAND_DB=<стенд> PORT=<порт> node supabase/tests/meet_turn_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 12117), ORIGIN = `http://localhost:${PORT}/`;
const SHOTS = process.argv[2] || process.env.SHOTS || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 900))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const until = (page, fn, arg, timeout = 20000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const text = (page, sel) => page.evaluate(s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ') || '', sel);
const as = (who, sql) => { calm(); return S.runAs(who, sql); };
const meet = (who, action, data) => as(who, `select public.gimi_meet_v101(${q(action)}, ${q(JSON.stringify(data))}::jsonb) ->> 'id'`);
const M = '.overlay.show #modal', CREATE = M + ' form[data-meet-submit-v101="create"]', PROPOSE = M + ' form[data-meet-submit-v101="propose"]';
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const session = async (browser, who, { width = 390, height = 844, scheme = 'light' } = {}) => {
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop: width > 600, context: { viewport: { width, height }, colorScheme: scheme } }), page = await st.open('');
  page.setDefaultTimeout(15000);
  await page.waitForFunction(() => !!user && !!profile);
  return { st, page };
};
const open = async (page, id) => { await page.evaluate(id => { closeModal(); gimiMeetV101.open(id); }, id); return until(page, id => !!document.querySelector(`.overlay.show [data-meet-detail-v101="${id}"] .meet-ticket-v164`), id); };
const iso = days => { const d = new Date(Date.now() + days * 864e5); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const words = day => new Date(day + 'T12:00:00').toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', ...(day.slice(0, 4) !== String(new Date().getFullYear()) ? { year: 'numeric' } : {}) });
const clean = (name, st) => check(name + ': ошибок на странице нет', !st.errors.length && !st.pageErrors.length, [...st.errors, ...st.pageErrors]);
const draftKey = u => `hochu_draft_v52_${u.id}_meet`;

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, mk = name => S.addUser(name + n);
    const A = mk('mt_org'), B = mk('mt_b'), C = mk('mt_c'), D = mk('mt_d');
    admin(`update auth.users set created_at = now() - interval '90 days' where id in (${[A, B, C, D].map(u => q(u.id)).join(',')});
      insert into gimi_meet_private.config (key, value) values ('pay_mode', 'off'), ('rules_version', '2026-12-03') on conflict (key) do update set value = excluded.value`);
    const DAY = iso(9), adult = { adult: true, rules: true, rules_version: '2026-12-03' };
    const make = (title, extra = {}) => meet(A, 'create', { title, format: 'other', city: 'Екатеринбург', time_hint: words(DAY), needed: 2, budget: 400, description: '', ...extra });
    const a = await session(browser, A), b = await session(browser, B);

    console.log('1. пп. 677 и 681: форма «Позвать людей»');
    await a.page.evaluate(() => { navigate('meet'); gimiMeetV101.openCreate(); });
    await a.page.waitForSelector(CREATE);
    check('формат заранее не выбран', !await a.page.locator(CREATE + ' [name=format]:checked').count());
    await a.page.fill('#meetTitleInV101', 'Каток на Плотинке'); await a.page.fill('#meetTimeInV101', DAY); await a.page.fill('#meetNeedInV101', '2'); await a.page.fill('#meetBudgetInV101', '400'); await a.page.fill('#meetDescInV101', 'Коньки есть в прокате');
    await a.page.click(CREATE + ' [type=submit]');
    check('без формата не публикуется: «Выбери формат встречи»', await until(a.page, () => document.getElementById('toast')?.textContent === 'Выбери формат встречи') && await a.page.evaluate(() => document.activeElement?.name) === 'format' && admin(`select count(*) from gimi_meet_private.meets where author_id = ${q(A.id)}`) === '0');
    await shot(a.page, 'meet-create');
    await a.page.click(CREATE + ' label:has([value="sport"])');
    await a.page.evaluate(() => { closeModal(); return gimmiDrafts.settled(); });
    await a.page.reload(); await a.page.waitForFunction(() => !!user && !!profile);
    await a.page.evaluate(() => gimiMeetV101.openCreate());
    check('закрыли и обновили страницу: «Продолжить» и «Удалить черновик»', await until(a.page, () => /Есть черновик «Каток на Плотинке» от .+ Продолжить Удалить черновик/.test(document.querySelector('.overlay.show .guest-ask-v121')?.innerText.replace(/\s+/g, ' ') || '')), await text(a.page, M));
    await shot(a.page, 'meet-draft');
    await a.page.click(CREATE + ' [data-guest-resume-v121]');
    const values = () => a.page.evaluate(() => { const e = document.querySelector('.overlay.show form[data-meet-submit-v101="create"]').elements; return [e.format.value, e.title.value, e.city.value, e.date.value, e.needed.value, e.budget.value, e.description.value].join('|'); });
    const full = `sport|Каток на Плотинке|Екатеринбург|${DAY}|2|400|Коньки есть в прокате`;
    check('всё введённое на месте', await until(a.page, () => document.querySelector('.overlay.show #meetTitleInV101')?.value === 'Каток на Плотинке') && await values() === full, await values());
    await a.page.evaluate(() => { closeModal(); navigate('activity'); setActivityV34('requests'); gimmiDrafts.view.set(true); });
    check('черновик — в общем списке, с подписью «Встреча»', await until(a.page, () => /Черновик · Встреча/.test(document.querySelector('.draft-card-v59')?.textContent || '')), await text(a.page, '#activityContent'));
    await a.page.evaluate(([key, day]) => { const d = JSON.parse(localStorage.getItem(key)); d.fields.date = day; localStorage.setItem(key, JSON.stringify(d)); }, [draftKey(A), iso(-2)]);
    await a.page.click('.draft-card-v59 [data-action="draft-continue"]');
    check('«Продолжить» из списка: прошедший день не подставлен, просим выбрать новый', await until(a.page, () => /День встречи уже прошёл — выбери новый/.test(document.querySelector('.overlay.show .draft-recovery-v52')?.textContent || '')) && await values() === full.replace(DAY, ''), [await values(), await text(a.page, M)]);
    /* другой человек на том же устройстве */
    const saved = await a.page.evaluate(key => localStorage.getItem(key), draftKey(A));
    await b.page.evaluate(([key, value]) => localStorage.setItem(key, value), [draftKey(A), saved]);
    await b.page.evaluate(() => { navigate('meet'); gimiMeetV101.openCreate(); }); await b.page.waitForSelector(CREATE);
    await b.page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    check('другому человеку на этом устройстве черновик не предлагается', !await b.page.locator(M + ' .guest-ask-v121').count() && !(await b.page.evaluate(() => gimmiDrafts.list(user.id))).length);
    await b.page.evaluate(() => closeModal());
    await a.page.fill('#meetTimeInV101', DAY); calm();
    await a.page.click(CREATE + ' [type=submit]');
    const published = await until(a.page, () => !!document.querySelector('.overlay.show .meet-ticket-v164')), M1 = admin(`select id from gimi_meet_private.meets where author_id = ${q(A.id)}`);
    check('после публикации черновика нет', published && /^[0-9a-f-]{36}$/.test(M1) && await a.page.evaluate(key => localStorage.getItem(key), draftKey(A)) === null && !(await a.page.evaluate(() => gimmiDrafts.list(user.id))).length, [M1, await text(a.page, M)]);

    console.log('2. п. 669: назначить условия, пока авансы выключены');
    await a.page.click(M + ' [data-meet-form-v101="propose"]'); await a.page.waitForSelector(PROPOSE);
    const v = await a.page.evaluate(f => { const e = document.querySelector(f).elements; return { day: e.day.value, time: e.time.value, price: e.price.value, type: e.price.type, note: e.note.value, dead: e.confirm_deadline.value }; }, PROPOSE);
    check('день из желания, время пустое, цены нет, сумма — в примечании', v.day === DAY && v.time === '' && v.price === '0' && v.type === 'hidden' && /^Скидываемся по 400\s₽ на месте$/.test(v.note), v);
    check('форма сразу говорит: «Записаться можно только на встречу без аванса» и что деньги отдают лично', /Записаться можно только на встречу без аванса\. Цена будет 0 ₽: ГИММИ не принимает деньги за встречи.+отдают организатору лично на месте/.test(await text(a.page, M)) && !/авансом 30%/.test(await text(a.page, M)), await text(a.page, M));
    await shot(a.page, 'meet-terms');
    await a.page.fill('#meetAddrInV101', 'Плотинка, у фонтана');
    await a.page.click(PROPOSE + ' [type=submit]');
    check('без времени не отправляется', await until(a.page, () => document.getElementById('toast')?.textContent === 'Выбери время начала'));
    await a.page.fill('#meetDayInV101', iso(10));
    check('выбран другой день — видны оба', await until(a.page, ([x, y]) => document.querySelector('.meet-wished-v164').textContent === `В желании — ${x}, ты выбираешь — ${y}.`, [words(DAY), words(iso(10))].map(x => x.replace(/ г\.$/, ''))), await text(a.page, '.meet-wished-v164'));
    await a.page.fill('#meetDayInV101', DAY); await a.page.fill('#meetClockInV101', '18:30');
    check('срок сбора подставился сам — за сутки', await a.page.inputValue('#meetDeadInV101') === iso(8) + 'T18:30', await a.page.inputValue('#meetDeadInV101'));
    // аудит 164.3.117, п. 765: автор занимает место той же формой
    check('«Я тоже иду» отмечено сразу', await a.page.isChecked(PROPOSE + ' [name=join]'));
    for (const name of ['adult', 'rules']) await a.page.check(`${PROPOSE} [name=${name}]`);
    calm(); await a.page.click(PROPOSE + ' [type=submit]');
    check('условия назначены: цена 0, время то же', await until(a.page, () => /18:30/.test(document.querySelector('.overlay.show .meet-ticket-v164')?.innerText || '')) && admin(`select price_per_person::integer || '|' || note from gimi_meet_private.proposals where meet_id = ${q(M1)}`).replace(/\s/g, ' ') === '0|Скидываемся по 400 ₽ на месте', await text(a.page, M));
    check('слова «аванс» на экране встречи нет', !/аванс/i.test(await text(a.page, M)) && /Скидываемся по 400\s₽ на месте/.test(await text(a.page, M)), await text(a.page, M));
    await shot(a.page, 'meet-org');
    const seat = async s => { calm(); await s.page.click(M + ' [data-meet-form-v101="join"]'); await s.page.waitForSelector(M + ' [data-meet-pay-v101]'); const t = await text(s.page, M); for (const name of ['adult', 'rules']) await s.page.check(`${M} [data-meet-pay-v101] input[name=${name}]`); await s.page.click(M + ' [data-meet-pay-v101] [data-main-action-v51]'); return t; };
    await open(b.page, M1);
    const sheet = await seat(b);
    check('второй человек занимает место; денег заранее не просим', await until(b.page, () => /Ты участвуешь — место за тобой/.test(document.querySelector('.overlay.show #modal')?.innerText || '')) && /не переводи деньги заранее: если скидываетесь, отдай их организатору на месте/.test(sheet) && !/аванс/i.test(sheet + await text(b.page, M)), [sheet, await text(b.page, M)]);
    await shot(b.page, 'meet-joined');

    console.log('3. п. 669: платная встреча, назначенная раньше');
    const M2 = make('Мастер-класс по керамике'), start = new Date(Date.now() + 9.2 * 864e5).toISOString(), dead = new Date(Date.now() + 8 * 864e5).toISOString();
    meet(A, 'propose', { id: M2, starts_at: start, confirm_deadline: dead, address: 'Ленина, 5', price: 400, note: 'Глина включена' });
    await open(b.page, M2);
    check('участник: «Запись пока закрыта», цена названа, слова «аванс» нет', await until(b.page, () => document.querySelector('.overlay.show .meet-foot-v164 [data-main-action-v51]')?.textContent === 'Запись пока закрыта') && /Цена: 400\s₽ с человека/.test(await text(b.page, M)) && !/аванс/i.test(await text(b.page, M)), await text(b.page, M));
    await open(a.page, M2);
    check('организатор: кнопка «Сделать запись без аванса»', await text(a.page, M + ' [data-action="meet-free"]') === 'Сделать запись без аванса' && !/30%|сейчас/.test(await text(a.page, M)), await text(a.page, M));
    await shot(a.page, 'meet-paid-org');
    calm(); await a.page.click(M + ' [data-action="meet-free"]'); await a.page.waitForSelector('dialog.g-ask');
    check('перед этим сказано, что станет с суммой и кому её отдают', /Цена станет 0 ₽, в примечании будет: «Скидываемся по 400\s₽ на месте\. Глина включена»\. Деньги отдают тебе лично на месте — ГИММИ их не принимает/.test(await text(a.page, 'dialog.g-ask')), await text(a.page, 'dialog.g-ask'));
    await a.page.click('dialog.g-ask button[value="ok"]');
    check('нажал — запись открыта, время и место прежние', await until(a.page, () => !!document.querySelector('.overlay.show [data-meet-form-v101="join"]')) && admin(`select price_per_person::integer || '|' || address || '|' || (starts_at = ${q(start)}::timestamptz) from gimi_meet_private.proposals where meet_id = ${q(M2)}`) === '0|Ленина, 5|true' && !/аванс/i.test(await text(a.page, M)), await text(a.page, M));
    await open(b.page, M2); await seat(b);
    check('второй человек теперь записывается', await until(b.page, () => /Ты участвуешь — место за тобой/.test(document.querySelector('.overlay.show #modal')?.innerText || '')), await text(b.page, M));

    console.log('4. п. 681: площадка подтверждена');
    meet(C, 'pay_start', { id: M1, ...adult }); meet(D, 'reserve', { id: M1, ...adult }); meet(A, 'mark_booked', { id: M1 });
    const d = await session(browser, D);
    await open(d.page, M1);
    check('в резерве: «Площадка подтверждена, мест нет», слова «Приходи» нет', /Площадка подтверждена, мест нет/.test(await text(d.page, M)) && !/Приходи/.test(await text(d.page, M)), await text(d.page, M));
    await shot(d.page, 'meet-reserve');
    for (const [who, s] of [['занявший место', b], ['организатор', a]]) { await open(s.page, M1); check(`${who}: «Приходи к назначенному времени»`, /Площадка подтверждена\. Приходи к назначенному времени/.test(await text(s.page, M)), await text(s.page, M)); }

    console.log('5. п. 679: список встреч');
    const M3 = make('Вечер настольных игр', { needed: 6 });
    await d.page.evaluate(() => { closeModal(); navigate('meet'); return gimiMeetV101.reload(); });
    const CARD = `[data-meet-card-v101="${M3}"]`;
    await d.page.waitForSelector(CARD); await S.settle(d.page, 6000, 500);
    const feed = () => d.page.waitForResponse(r => r.url().includes('gimi_meet_feed_v101')), quiet = async () => { const got = feed(); await d.page.evaluate(() => gimmiCore.hooks.run('refresh:done', {})); await got; await d.page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))); };
    const mark = () => d.page.evaluate(c => { document.querySelector(c).markT = 1; }, CARD), kept = () => d.page.evaluate(c => document.querySelector(c)?.markT === 1, CARD);
    await mark(); await quiet();
    check('данные те же — карточка не переписана', await kept());
    const cdp = await d.page.context().newCDPSession(d.page), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    await d.page.locator(CARD).scrollIntoViewIfNeeded(); await until(d.page, () => !!window.gimmiSwipe);
    const box = await d.page.locator(CARD).boundingBox(), y = box.y + 40;
    await send('touchStart', [{ x: 320, y }]); for (let i = 1; i <= 8; i++) await send('touchMove', [{ x: 320 - i * 14, y }]); await send('touchEnd', []);
    const shown = () => d.page.evaluate(() => { const p = document.querySelector('.wswipe-v164'); return !!p && !p.hidden && p.offsetWidth > 60; });
    check('карточка сдвинута, видна «Скрыть»', await until(d.page, () => document.querySelector('.wswipe-v164')?.offsetWidth > 60));
    await shot(d.page, 'meet-swiped');
    meet(B, 'interest', { id: M3 });
    await quiet(); await quiet(); await quiet();
    check('встречу изменил другой человек, три обновления подряд — карточка сдвинута, кнопка на месте', await kept() && await shown() && /Тебе|1 из 6/.test(await text(d.page, CARD)), await text(d.page, CARD));
    await d.page.touchscreen.tap(195, 120);
    check('карточку закрыли — она обновилась', await until(d.page, c => /2 из 6/.test(document.querySelector(c)?.innerText || '') && !document.querySelector(c).markT, CARD), await text(d.page, CARD));
    const calls = []; d.page.on('request', r => r.url().includes('gimi_meet_feed_v101') && calls.push(1));
    await d.page.evaluate(() => { navigate('home'); gimmiCore.hooks.run('refresh:done', {}); return new Promise(done => requestAnimationFrame(done)); });
    check('экран закрыт — список не запрашивается', !calls.length, calls.length);

    console.log('6. п. 681: «Скрыть» — одна плашка; п. 678: форма новой группы');
    const R = admin(`set session_replication_role = replica; insert into public.requests (buyer_id, title, category, city, budget, description, status, expires_at) values (${q(A.id)}, 'Настольная лампа зелёная', 'Освещение', 'Екатеринбург', 3000, 'Для письменного стола', 'open', now() + interval '10 days') returning id`).split('\n')[0];
    await d.page.evaluate(() => refreshAll());
    await until(d.page, id => requests.some(r => r.id === id), R);
    const said = await d.page.evaluate(async id => { const out = [], base = window.toast; window.toast = t => { out.push(String(t)); return base(t); }; const b = document.createElement('button'); document.body.append(b); await hideDiscoveryRequest(id, b); b.remove(); window.toast = base; return { out, bars: [...document.querySelectorAll('.undo-v57')].filter(x => x.getClientRects().length).map(x => x.innerText.replace(/\s+/g, ' ')) }; }, R);
    check('после «Скрыть» одно сообщение — с кнопкой возврата', !said.out.some(t => /скрыт/i.test(t)) && said.bars.length === 1 && /Желание скрыто/.test(said.bars[0]), said);
    await d.page.evaluate(() => newCrowdV200());
    await d.page.waitForSelector(M + ' #crowdFormV43 .wizard-actions-v59');
    const errors = () => d.page.evaluate(() => ({ at: document.activeElement?.name, notes: [...document.querySelectorAll('#crowdFormV43 .field-error-v54,#crowdFormV43 .money-hint-v121.bad')].map(x => x.textContent).filter(Boolean), toast: (t => (t && t.style.display !== 'none' && getComputedStyle(t).opacity !== '0' ? t.textContent : ''))(document.getElementById('toast')) }));
    await until(d.page, () => { const t = document.getElementById('toast'); return !t || t.style.display === 'none' || !t.textContent; }, null, 12000);
    const next = () => d.page.evaluate(() => document.querySelector('#crowdFormV43 section:not([hidden]) .wizard-actions-v59 [data-main-action-v51]').click());
    await next(); let e = await errors();
    check('пустая форма: внимание на названии, причина одна', e.at === 'title' && e.notes.length === 1 && !e.toast, e);
    await shot(d.page, 'crowd-create-empty');
    await d.page.fill('#crowdFormV43 [name=title]', 'Чай листовой чёрный'); await next(); e = await errors();
    check('название есть — теперь категория, причина одна', e.at === 'categoryParent' && e.notes.join() === 'Выбери категорию' && !e.toast, e);
    await d.page.selectOption('#crowdFormV43 [name=categoryParent]', { index: 1 }); await next();
    check('дальше — второй шаг', await until(d.page, () => document.querySelector('#crowdFormV43').wizardV59.step === 2), await errors());
    await d.page.fill('#crowdFormV43 [name=wanted_price]', 'дёшево'); await next(); e = await errors();
    check('непонятная цена: причина одна, под полем', e.at === 'wanted_price' && e.notes.length === 1 && !e.toast, e);
    await d.page.fill('#crowdFormV43 [name=wanted_price]', '2 тыс');
    check('«2 тыс» понимается', await until(d.page, () => /Сумма: 2\s000\s₽/.test(document.querySelector('#crowdFormV43 .money-hint-v121')?.textContent || '')) && await d.page.evaluate(() => document.querySelector('#crowdFormV43').elements.wanted_price.value) === '2000', await errors());
    if (SHOTS) for (const [width, scheme] of [[1280, 'light'], [1280, 'dark'], [390, 'dark']]) {
      const x = await session(browser, D, { width, height: width > 600 ? 900 : 844, scheme });
      await x.page.evaluate(() => navigate('meet')); await open(x.page, M3); await shot(x.page, `meet-open-${width}-${scheme}`);
      await x.page.click(M + ' [data-meet-form-v101="propose"]'); await x.page.waitForSelector(PROPOSE); await shot(x.page, `meet-terms-${width}-${scheme}`);
      const wide = await x.page.evaluate(() => { const m = document.querySelector('.overlay.show #modal'); return m.scrollWidth - m.clientWidth; });
      check(`${width}, ${scheme}: форма условий без прокрутки вбок`, wide <= 1, wide);
      await x.st.ctx.close();
    }
    clean('организатор', a.st); clean('участник', b.st); clean('в резерве', d.st);
  } catch (error) { failed++; console.log('FAIL  сценарий прервался — ' + error.stack); }
  finally { await browser.close(); server.close(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
