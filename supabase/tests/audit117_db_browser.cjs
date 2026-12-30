// ГИММИ (аудит 164.3.117) на закрытом стенде, Chromium: экраны пунктов, которым нужна база —
// 759 (продавец снимает и возвращает предложение), 765 (автор встречи занимает своё место), 791 (отзыв согласия).
// Запуск: STAND_DB=gimi_ci node supabase/tests/audit117_db_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8766), ORIGIN = `http://localhost:${PORT}/`, q = S.q;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 1800))); };
const calm = () => S.admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const until = (page, fn, arg, timeout = 12000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const M = '.overlay.show #modal';
const text = (page, sel = M) => page.evaluate(s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ') || '', sel);
const said = (page, words) => until(page, ([s, w]) => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').includes(w), [M, words]);

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, [buyer, seller, author, guest, owner] = ['wb', 'ws', 'wa', 'wg', 'wo'].map(x => S.addUser(x + n)), people = [buyer, seller, author, guest, owner], errors = [];
    S.admin(`update auth.users set created_at = now() - interval '90 days' where id in (${people.map(u => q(u.id)).join()});
      insert into public.hochu_admins (user_id) values (${q(owner.id)}); insert into public.hochu_owners (user_id) values (${q(owner.id)});
      insert into gimi_meet_private.config (key, value) values ('rules_version', '2026-12-03') on conflict (key) do nothing`);
    const wish = title => { calm(); return S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q(title)}, '', 'Электроника', 'Екатеринбург', 60000) returning id`).trim(); };
    const title = 'Наушники с шумоподавлением ' + n, w = wish(title);
    calm(); const o = S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(w)}, ${q(seller.id)}, 12000, 'Новые, запечатаны') returning id`).trim();
    calm(); S.runAs(buyer, `insert into public.messages (offer_id, sender_id, body) values (${q(o)}, ${q(buyer.id)}, 'Здравствуйте! Есть чек?')`);
    S.admin('select gimmi_outbox.drain()');
    const open = async (who, width = 390) => {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop: width > 700, context: { viewport: { width, height: width > 700 ? 900 : 844 }, ...(width > 700 ? {} : { isMobile: true, hasTouch: true }) } }), page = await st.open();
      page.on('pageerror', e => errors.push(e.message));
      await until(page, x => typeof requests !== 'undefined' && requestsReadyV138 && (!x || (!!user && !!profile)), !!who, 30000);
      return page;
    };
    const show = async (page, id) => { await page.evaluate(x => showRequest(x), id); await until(page, s => !!document.querySelector(s + ' .next-step-v58'), M); await S.settle(page, 4000, 900); };
    const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.overlay.show #modal button')].every(b => !b.checkVisibility() || b.getBoundingClientRect().right <= innerWidth));

    console.log('— 759: снять предложение');
    const s = await open(seller); await show(s, w);
    const off = `${M} [data-action="offer-off"][data-offer="${o}"]`;
    check('у продавца есть «Снять предложение»', await s.waitForSelector(off, { timeout: 12000 }).then(() => true, () => false), await text(s));
    await s.locator(off).first().click();
    check('спрашивает причину и объясняет, что будет', await said(s, 'Товар уже продан') && /Переписка останется/.test(await text(s)) && await fits(s), await text(s));
    calm(); await s.click(`${M} [data-why="sold"]`);
    await until(s, () => /Предложение снято/.test(document.body.innerText));
    check('в базе — снято, причина «продано»', S.admin(`select answer || ' ' || reason from gimmi_market.price_asks where offer_id = ${q(o)}`).trim() === 'false sold');
    await show(s, w);
    check('продавец видит, что снял, и может вернуть; «Снять» больше нет', await said(s, 'Ты снял предложение: товар продан') && await said(s, 'Вернуть предложение') && await s.locator(off).count() === 0, await text(s));
    S.admin('select gimmi_outbox.drain()');
    check('покупателю пришло уведомление', S.admin(`select count(*) from public.notifications where recipient_id = ${q(buyer.id)} and title = 'Продавец снял предложение'`).trim() === '1');
    const b = await open(buyer); await show(b, w);
    check('в списке предложений — «Снято продавцом»', await said(b, 'Снято продавцом'), await text(b));
    await b.locator(`${M} [data-action="room-open"][data-offer="${o}"]`).first().click();
    check('покупатель видит «Продавец снял предложение: товар продан»', await said(b, 'Продавец снял предложение: товар продан'), await text(b));
    calm(); const refusal = await b.evaluate(async id => { await selectOffer(id); return new Promise(r => setTimeout(() => r(document.body.innerText), 1500)); }, o);
    check('выбрать нельзя: сделки нет, сайт говорит почему', /Продавец снял предложение/.test(refusal) && S.admin(`select count(*) from public.deals where offer_id = ${q(o)}`).trim() === '0');
    check('переписка на месте', S.admin(`select count(*) from public.messages where offer_id = ${q(o)}`).trim() === '1');
    calm();
    // 883: два осмысленных места восстановления — краткое предложение и главный нижний бар.
    const restore = `[data-action="price-answer"][data-ok="1"][data-offer="${o}"]`;
    const mainRestore = s.locator(`${M}:has(${restore}[data-wbar-source-v164]) .wbar-v164:not([hidden]) [data-action="wish-bar-go"]:visible`);
    check('главное действие восстанавливает именно это предложение', await mainRestore.count() === 1 && (await mainRestore.innerText()) === 'Вернуть предложение');
    await mainRestore.click();
    check('«Вернуть предложение» — снова в силе, «Снять» опять доступно', await until(s, x => !!document.querySelector(x), off) && S.admin(`select answer::text || coalesce(reason, '') from gimmi_market.price_asks where offer_id = ${q(o)}`).trim() === 'true', await text(s));
    calm(); S.rpc(buyer, 'stand_select_offer', { p_offer_id: o, p_expected_price: 12000, p_expected_description: 'Новые, запечатаны' });
    await s.context().close(); const s2 = await open(seller); await show(s2, w);
    check('после выбора продавца кнопки «Снять» нет', await s2.locator(off).count() === 0);
    await s2.context().close(); await b.context().close();

    console.log('— 765: место автора встречи');
    const meet = name => { calm(); return JSON.parse(S.runAs(author, `select public.gimi_meet_v101('create', ${q(JSON.stringify({ format: 'boardgames', title: name, city: 'Екатеринбург', needed: 2 }))}::jsonb)`)).id; };
    const m1 = meet('Настолки вдвоём ' + n), a = await open(author);
    const need = page => page.evaluate(sel => (document.querySelector(sel).innerText.match(/Ещё\s\d+\sчелов\S+/) || [''])[0].replace(/\s/g, ' '), M);
    const openMeet = async (page, id) => { await page.evaluate(x => gimiMeetV101.open(x), id); await until(page, s => !!document.querySelector(s + ' [data-meet-form-v101], ' + s + ' [data-meet-act-v101]'), M); await S.settle(page, 4000, 600); };
    await openMeet(a, m1);
    const before = await need(a);
    await a.click(`${M} [data-meet-form-v101="propose"]`);
    check('в форме — «Я тоже иду», отмечено', await until(a, s => !!document.querySelector(s + ' [name=join]')?.checked, M) && await fits(a));
    const day = await a.evaluate(() => { const d = new Date(Date.now() + 5 * 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); });
    await a.fill(`${M} [name=day]`, day); await a.fill(`${M} [name=time]`, '19:00'); await a.fill(`${M} [name=address]`, 'Кафе «Кубик», ул. Ленина, 5');
    calm(); await a.click(`${M} form[data-meet-submit-v101="propose"] button[type=submit]`);
    check('без подтверждений возраста и правил не отправляет', await until(a, () => /исполнилось 18 лет, или сними/.test(document.body.innerText)) && S.admin(`select chosen_proposal_id is null from gimi_meet_private.meets where id = ${q(m1)}`).trim() === 't');
    await a.uncheck(`${M} [name=join]`);
    check('снял «Я тоже иду» — подтверждения не нужны', !await a.locator(`${M} [name=adult]`).isVisible());
    await a.check(`${M} [name=join]`); await a.check(`${M} [name=adult]`); await a.check(`${M} [name=rules]`);
    calm(); await a.click(`${M} form[data-meet-submit-v101="propose"] button[type=submit]`);
    await until(a, () => /твоё место занято/.test(document.body.innerText));
    await openMeet(a, m1);
    check('автор в списке, счёт «ещё столько-то» не вырос', S.admin(`select count(*) from gimi_meet_private.confirmations where meet_id = ${q(m1)} and user_id = ${q(author.id)} and state = 'confirmed'`).trim() === '1' && before !== '' && await need(a) === before, [before, await need(a), await text(a)]);
    const rules = S.admin(`select gimi_meet_private.setting('rules_version')`).trim();
    calm(); S.runAs(guest, `select public.gimi_meet_v101('pay_start', ${q(JSON.stringify({ id: m1, adult: true, rules: true, rules_version: rules }))}::jsonb)`);
    check('записался один человек — группа собрана, автор и гость в списке', S.admin(`select count(*) from gimi_meet_private.confirmations where meet_id = ${q(m1)} and state = 'confirmed'`).trim() === '2');
    await openMeet(a, m1);
    check('автору не предлагают встать в резерв', !/Встать в резерв/.test(await text(a)), await text(a));
    await a.context().close();

    console.log('— 791: отзыв согласия');
    const w2 = wish('Кофемолка ручная ' + n); S.admin('select gimmi_outbox.drain()');
    S.admin(`select gimmi_v157_private.record_consents(${q(buyer.id)}, array['terms','consent','privacy'], 'email', null)`);
    calm(); S.runAs(buyer, 'select public.gimmi_consent_revoke()');
    const g = await open(null);
    check('гость желания отозвавшего не видит', await g.evaluate(id => !requests.some(r => r.id === id), w2) && S.admin(`select count(*) from public.requests where id = ${q(w2)}`).trim() === '1');
    await g.context().close();
    for (const width of [390, 1280]) {
      const c = await open(owner, width);
      await until(c, () => typeof isAdmin !== 'undefined' && isAdmin && isOwner);
      await c.evaluate(() => navigate('admin')); await S.adminTab(c, 'control156');
      await until(c, () => !!document.querySelector('#adminControlV156 [data-c156-pick]'), null, 20000);
      await c.selectOption('#adminControlV156 [data-c156-pick]', 'users');
      const box = '[data-c156-revoked]';
      check(`${width}: владелец видит, кто отозвал согласие и до какого дня решить`, await until(c, x => /Отозвали согласие · 1.*решить до.*желаний на паузе: 1/s.test(document.querySelector(x)?.innerText || ''), box) && await c.evaluate(() => document.documentElement.scrollWidth <= innerWidth), await text(c, box));
      if (process.env.SHOT) await c.screenshot({ path: `${process.env.SHOT}/revoked-${width}.png` });
      if (width === 1280) {
        await c.fill(box + ' [name=note]', 'Данные удалены по обращению'); await c.click(box + ' button[type=submit]');
        check('решение записано — запись ушла из открытых', await until(c, x => /Открытых записей нет/.test(document.querySelector(x)?.innerText || ''), box) && S.admin(`select note from gimmi_v157_private.revoke_cases where user_id = ${q(buyer.id)}`).trim() === 'Данные удалены по обращению');
      }
      await c.context().close();
    }
    S.admin(`select gimmi_v157_private.record_consents(${q(buyer.id)}, array['consent'], 'email', null)`);
    S.admin('select gimmi_outbox.drain()');
    const g2 = await open(null);
    check('согласие принято снова — желание вернулось в каталог', await g2.evaluate(id => requests.some(r => r.id === id), w2));
    await g2.context().close();
    check('ошибок на страницах нет', !errors.length, errors);
  } catch (e) { failed++; console.log('FAIL  ' + (e.stack || e)); }
  finally { await browser.close(); server.close(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
