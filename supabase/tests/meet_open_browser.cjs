// Аудит 164.3.118, пп. 836, 837, 840, 843 на закрытом стенде, Chromium (это не настоящий iPhone).
//  · 836 — гость и посторонний видят район и город, точный адрес — после записи; в резерве так и написано; в форме есть строка «видно всем»;
//  · 837 — скрытая модератором встреча: автору причина и «Не согласен с решением», участнику «Не переводи деньги», запись закрыта;
//  · 840 — встреча началась: вместо «Отменить» и «Изменить» — «Встреча состоялась» и «Не состоялась» с объяснением;
//  · 843 — обрыв: «Нет связи с сервером — проверь интернет»; ответ потерялся — экран показывает занятое место.
// Запуск: STAND_DB=<стенд> PORT=<порт> node supabase/tests/meet_open_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 12119), ORIGIN = `http://localhost:${PORT}/`;
const SHOTS = process.argv[2] || process.env.SHOTS || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 900))); };
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const until = (page, fn, arg, timeout = 20000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const M = '.overlay.show #modal';
const text = (page, sel = M) => page.evaluate(s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ') || '', sel);
const as = (who, sql) => { calm(); return S.runAs(who, sql); };
const act = (who, action, data) => JSON.parse(as(who, `select public.gimi_meet_v101(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`));
const adult = { adult: true, rules: true, rules_version: '2026-12-03' };
const at = hours => new Date(Date.now() + hours * 36e5).toISOString();
const terms = (id, extra = {}) => ({ id, starts_at: at(96), confirm_deadline: at(72), address: 'ул. Примерная, 1, кв. 5', note: 'Скидываемся по 400 ₽ на месте. Домофон 5', area: 'Парк Маяковского', price: 0, ...extra });
const SECRET = /Примерная|кв\. 5|Домофон|mo_org|mo_a/;
const session = async (browser, who, { width = 390, height = 844, scheme = 'light' } = {}) => {
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop: width > 600, context: { viewport: { width, height }, colorScheme: scheme } }), page = await st.open('');
  page.setDefaultTimeout(15000);
  await page.waitForFunction(who ? () => !!user && !!profile : () => typeof db !== 'undefined' && !!db);
  return { st, page };
};
const open = async (page, id) => { await page.evaluate(id => { navigate('meet'); closeModal(); gimiMeetV101.open(id); }, id); return until(page, id => !!document.querySelector(`.overlay.show [data-meet-detail-v101="${id}"] .meet-ticket-v164`), id); };
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const start = (id, hoursAgo) => admin(`update gimi_meet_private.proposals set confirm_deadline = now() - interval '1 hour' * ${hoursAgo + 1}, starts_at = now() - interval '1 hour' * ${hoursAgo} where id = (select chosen_proposal_id from gimi_meet_private.meets where id = ${q(id)})`);

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, A = S.addUser('mo_a' + n), O = S.addUser('mo_org' + n), P = S.addUser('mo_p' + n), P2 = S.addUser('mo_q' + n), W = S.addUser('mo_w' + n), MOD = S.addUser('mo_mod' + n, { moderator: true });
    admin(`update auth.users set created_at = now() - interval '90 days' where id in (${[A, O, P, P2, W].map(u => q(u.id)).join(',')});
      insert into gimi_meet_private.config (key, value) values ('pay_mode', 'off'), ('rules_version', '2026-12-03') on conflict (key) do update set value = excluded.value`);
    const make = (title, needed) => act(A, 'create', { title, format: 'hike', city: 'Екатеринбург', needed, budget: 400 }).id;
    const wish = make('Прогулка по парку', 2);
    const guest = await session(browser, null), w = await session(browser, W), a = await session(browser, A), p = await session(browser, P);

    console.log('1. П. 836: форма условий и адрес до записи');
    await open(a.page, wish);
    await a.page.click(M + ' [data-meet-form-v101="propose"]');
    await a.page.waitForSelector('#meetAreaInV101');
    check('в форме: «Район или площадка — видно всем» и «Увидят организатор и те, кто занял место»', /Увидят организатор и те, кто занял место/.test(await text(a.page)) && /Район или площадка — видно всем/.test(await text(a.page)), await text(a.page));
    const day = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    await a.page.fill('#meetDayInV101', day); await a.page.fill('#meetClockInV101', '18:00');
    await a.page.fill('#meetAddrInV101', 'ул. Примерная, 1, кв. 5'); await a.page.fill('#meetAreaInV101', 'Парк Маяковского'); await a.page.fill('#meetNoteInV101', 'Скидываемся по 400 ₽ на месте. Домофон 5');
    await shot(a.page, '836-form-390');
    await a.page.uncheck(M + ' [name=join]'); calm();
    await a.page.click(M + ' form [type=submit]');
    check('автор видит адрес и то, что видно без записи', await until(a.page, () => /ул\. Примерная, 1, кв\. 5, Екатеринбург.*Без записи видно только: Парк Маяковского, Екатеринбург/.test(document.querySelector('.overlay.show .meet-ticket-v164')?.innerText.replace(/\s+/g, ' ') || '')), await text(a.page));
    for (const [who, s] of [['гость', guest], ['посторонний', w]]) {
      await open(s.page, wish);
      const seen = await text(s.page);
      check(`${who}: район, город и строка про адрес; адреса, примечания и имени нет`, /Парк Маяковского, Екатеринбург Точный адрес откроется, когда займёшь место/.test(seen) && /Скидываемся по 400 ₽/.test(seen) && /Кто организует — увидишь, когда займёшь место/.test(seen) && !SECRET.test(seen), seen);
      check(`${who}: в списке встреч адреса тоже нет`, !SECRET.test(await text(s.page, '#meetListV101')), await text(s.page, '#meetListV101'));
    }
    await shot(guest.page, '836-guest-390');
    if (SHOTS) for (const [width, scheme] of [[390, 'dark'], [1280, 'light'], [1280, 'dark']]) { const s = await session(browser, null, { width, height: 844, scheme }); await open(s.page, wish); await shot(s.page, `836-guest-${width}-${scheme}`); await s.st.ctx.close(); }

    console.log('2. П. 843: обрыв связи и потерянный ответ');
    const RPC = '**/rest/v1/rpc/gimi_meet_v101', TOAST = () => document.getElementById('toast')?.innerText || '';
    await S.noBatch(p.page); await open(p.page, wish);
    await p.page.click(M + ' [data-meet-form-v101="join"]');
    await p.page.check(M + ' input[name=adult]'); await p.page.check(M + ' input[name=rules]');
    await p.page.route(RPC, route => route.abort()); await p.page.route('**/rest/v1/rpc/gimi_meet_get_v101', route => route.abort());
    await p.page.click(M + ' [data-meet-act-v101="pay_start"]');
    check('обрыв до сервера: «Нет связи с сервером — проверь интернет», места нет', await until(p.page, () => document.getElementById('toast')?.innerText === 'Нет связи с сервером — проверь интернет') && admin(`select count(*) from gimi_meet_private.confirmations where meet_id = ${q(wish)}`) === '0', await p.page.evaluate(TOAST));
    await p.page.unroute(RPC); await p.page.unroute('**/rest/v1/rpc/gimi_meet_get_v101'); calm();
    await p.page.route(RPC, route => { S.rpc(P, 'gimi_meet_v101', JSON.parse(route.request().postData())); return route.abort(); });
    await p.page.click(M + ' [data-meet-act-v101="pay_start"]');
    check('ответ потерялся: экран показывает занятое место и адрес', await until(p.page, () => /Ты участвуешь — место за тобой/.test(document.querySelector('.overlay.show #modal')?.innerText || '') && /кв\. 5/.test(document.querySelector('.overlay.show .meet-ticket-v164').innerText)) && admin(`select count(*) from gimi_meet_private.confirmations where meet_id = ${q(wish)}`) === '1', [await text(p.page), await p.page.evaluate(TOAST)]);
    await p.page.unroute(RPC);
    await shot(p.page, '836-member-390');
    /* связь вернулась позже: ни ответа, ни проверки сразу */
    await p.page.route(RPC, route => { S.rpc(P, 'gimi_meet_v101', JSON.parse(route.request().postData())); return route.abort(); });
    await p.page.route('**/rest/v1/rpc/gimi_meet_get_v101', route => route.abort());
    await p.page.click(M + ' [data-meet-act-v101="decline"]'); await p.page.click('dialog.g-ask [value=ok]');
    await until(p.page, () => /Нет связи/.test(document.getElementById('toast')?.innerText || ''));
    await p.page.unroute(RPC); await p.page.unroute('**/rest/v1/rpc/gimi_meet_get_v101');
    await p.page.evaluate(() => dispatchEvent(new Event('online')));
    check('связь вернулась — экран сам показывает, что место освобождено', await until(p.page, () => !!document.querySelector('.overlay.show [data-meet-form-v101="join"]')), await text(p.page));

    console.log('3. П. 836: резерв');
    act(P, 'confirm', { id: wish, ...adult }); act(P2, 'confirm', { id: wish, ...adult }); act(W, 'reserve', { id: wish, ...adult });
    await open(w.page, wish);
    check('в резерве: «Точный адрес откроется, когда получишь место»', /Точный адрес откроется, когда получишь место/.test(await text(w.page)) && !SECRET.test(await text(w.page)), await text(w.page));
    await shot(w.page, '836-reserve-390');

    console.log('4. П. 840: встреча началась');
    act(A, 'mark_booked', { id: wish }); start(wish, 3);
    await open(a.page, wish);
    let manage = await text(a.page, M + ' .meet-manage-v101');
    check('вместо отмены и переноса — «Встреча состоялась» и «Не состоялась»', /Встреча состоялась Не состоялась/.test(manage) && !/Отменить|Изменить условия|Площадка не|Отозвать/.test(manage), manage);
    await shot(a.page, '840-manage-390');
    await a.page.click(M + ' [data-meet-form-v101="missed"]'); await a.page.fill('#meetReasonInV101', 'Заболел'); calm();
    await a.page.click(M + ' form [type=submit]');
    check('отмечено: «Не состоялась», объяснение видно', await until(a.page, () => /Организатор отметил: встреча не состоялась\. Заболел/.test(document.querySelector('.overlay.show #modal')?.innerText || '')), await text(a.page));
    await open(p.page, wish);
    check('участник: объяснение и вопрос «Как прошла встреча?»', /Организатор отметил: встреча не состоялась\. Заболел.*Как прошла встреча\?/.test(await text(p.page)), await text(p.page));
    await shot(p.page, '840-member-390');

    console.log('5. П. 837: модератор скрыл встречу');
    const bad = make('Поход выходного дня', 3); act(A, 'propose', terms(bad)); act(P, 'confirm', { id: bad, ...adult }); act(W, 'interest', { id: bad });
    as(P, `insert into public.hochu_reports (reporter_id, target_type, target_id, reason, details) values (${q(P.id)}, 'meet', ${q(bad)}, 'prepay', 'Просит перевести на карту заранее')`);
    const m = await session(browser, MOD);
    await m.page.waitForFunction(() => typeof isAdmin !== 'undefined' && isAdmin); await m.page.evaluate(() => navigate('admin'));
    await m.page.click('#adminReportsSection [data-action="report-review"]:not([data-id])');
    check('разбор жалобы: сама встреча и мера «Скрыть встречу»', await until(m.page, () => /Поход выходного дня/.test(document.querySelector('.overlay.show [data-rr-material]')?.innerText || '') && document.querySelector('[data-action="rr-measure"]')?.textContent === 'Скрыть встречу'), await text(m.page));
    await shot(m.page, '837-review-390');
    await m.page.click('[data-action="rr-measure"]'); await m.page.selectOption('#modRuleV164', 'meets'); await m.page.fill('#modReasonV164', 'Просит перевести деньги заранее');
    await m.page.click(M + ' form [type=submit]'); await m.page.evaluate(() => closeModal());
    check('встреча скрыта', await until(m.page, () => true) && await (async () => { for (let i = 0; i < 40; i++) { if (admin(`select hidden_at is not null from gimi_meet_private.meets where id = ${q(bad)}`) === 't') return true; await S.settle(m.page, 300, 50); } return false; })());
    await m.page.evaluate(id => gimmiModeration.open({ kind: 'meet', id }), bad);
    check('в окне мер — «Вернуть встречу» и история', await until(m.page, () => /Вернуть встречу/.test(document.querySelector('.overlay.show #modal')?.innerText || '') && /Прежние меры/.test(document.querySelector('.overlay.show #modal').innerText)), await text(m.page));
    await guest.page.evaluate(() => closeModal()); await open(guest.page, bad);
    check('гость по ссылке: «Встреча недоступна»', /Встреча недоступна/.test(await text(guest.page)), await text(guest.page));
    await open(a.page, bad);
    check('автор: причина, пункт правил и «Не согласен с решением»', /Приостановлена/.test(await text(a.page)) && /раздел 7.*Причина: Просит перевести деньги заранее Не согласен с решением/.test(await text(a.page)), await text(a.page));
    await shot(a.page, '837-author-390');
    await a.page.click(M + ' [data-action="meet-appeal"]'); await a.page.fill('dialog.g-ask textarea', 'Это сбор на аренду, деньги отдают на месте'); calm();
    await a.page.click('dialog.g-ask [value=ok]');
    check('возражение ушло в поддержку', await until(a.page, () => /Возражение отправлено — ответ придёт в «Поддержку»/.test(document.querySelector('.overlay.show #modal')?.innerText || '')) && admin(`select count(*) from hochu_service_private.tickets where owner_id = ${q(A.id)} and subject = 'Возражение: модератор скрыл встречу'`) === '1', await text(a.page));
    await open(p.page, bad);
    const member = await text(p.page);
    check('участник: предупреждение про деньги, причины не видно, можно отказаться', /Модератор скрыл встречу, она приостановлена\. Не переводи деньги/.test(member) && !/Просит перевести/.test(member) && /Отказаться от участия/.test(member), member);
    await shot(p.page, '837-member-390');
    await open(w.page, bad);
    check('интересующийся: записаться нельзя', !await w.page.locator(M + ' [data-meet-form-v101="join"]').count() && /Приостановлена/.test(await text(w.page)), await text(w.page));

    for (const [name, s] of [['гость', guest], ['посторонний', w], ['автор', a], ['участник', p], ['модератор', m]])
      check(name + ': ошибок на странице нет', !s.st.errors.filter(e => !/ERR_FAILED|Failed to load|недоступна/.test(e)).length && !s.st.pageErrors.length, [...s.st.errors, ...s.st.pageErrors]);
  } finally { await browser.close(); server.close(); }
  console.log(`Итог: пройдено ${passed}, не прошло ${failed}`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
