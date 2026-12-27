// ГИММИ (новый аудит, пп. 501, 502) на закрытом стенде, Chromium: «Мои дела → Предложения» строками с группами
// и карточка «Предложение отправлено» с именем и подпиской; 390 и 320, светлая и тёмная тема.
//   STAND_DB=<стенд> STAND_PORT=… node supabase/tests/offer_mine_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 8767), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const LIST = '#activityContent';
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 15000 }).then(() => true, () => false);
const text = (page, sel) => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' '), sel);
const see = (page, re, sel) => until(page, ([s, r]) => new RegExp(r).test((document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ')), [sel, re.source]);
const shot = async (page, name, fullPage) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage }); } };
const enter = async (browser, who, context = {}, query = '') => { const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context }), page = await st.open(query); page.setDefaultTimeout(15000); await page.waitForFunction(() => typeof user !== 'undefined' && !!user && typeof window.gimmiOffers === 'object' && requests.length > 0); return { ...st, page }; };
const mine = async page => { await page.evaluate(() => refreshAll().then(() => { navigate('activity'); setActivityV34('offers'); })); await page.waitForSelector('.offer-rows-v164'); };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, A = S.addUser('om_a' + n), B = S.addUser('om_b' + n), N = S.addUser('om_n' + n); calm();
    const Z = S.addUser('om_z' + n), wish = (title, category = 'Спорт', who = A) => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, 'Описание', ${q(category)}, 'Тюмень', 20000) returning id`); };
    const names = ['Велосипед для города', 'Ремонт стиральной машины', 'Смартфон на 128 ГБ', 'Диван угловой в гостиную с ящиком для белья', 'Настройка роутера', 'Коляска прогулочная', 'Стол письменный', 'Кофемашина для дома'];
    const offers = names.map((t, i) => { const w = wish(t); calm(); return S.runAs(B, `insert into public.offers (request_id, seller_id, price, description) values (${q(w)}, ${q(B.id)}, ${9000 + i * 1000}, ${q('Условия предложения:\nПолучение товара: Самовывоз\n\nХороший вариант')}) returning id`); });
    calm(); S.runAs(A, `insert into public.messages (offer_id, sender_id, body) values (${q(offers[2])}, ${q(A.id)}, 'А гарантия есть?')`);
    admin(`set session_replication_role = replica; update public.offers set valid_until = now() - interval '1 day' where id = ${q(offers[4])}; set session_replication_role = origin`);

    console.log('Строки предложений');
    const st = await enter(browser, B, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), p = st.page;
    await mine(p);
    check('две группы: «Твой шаг · 2» и «Ждём покупателя · 6»', await see(p, /Твой шаг · 2 .*Ждём покупателя · 6 /, LIST), await text(p, LIST));
    const got = await p.evaluate(() => [...document.querySelectorAll('.offer-row-v164')].map(r => ({ you: r.classList.contains('is-you'), title: r.querySelector('strong').innerText, now: r.querySelector('small').innerText, price: r.querySelector('b').innerText.replace(/\s/g, ' '), icon: !!r.querySelector('svg,img') })));
    check('в строке — значок, название желания, что происходит и цена', got.length === 8 && got.every(r => r.icon && names.includes(r.title) && r.now && /\d ₽$/.test(r.price)), got);
    check('ответ ждут: сообщение покупателя и истёкший срок', got.filter(r => r.you).map(r => r.title + ': ' + r.now).sort().join('|') === 'Настройка роутера: Срок предложения истёк|Смартфон на 128 ГБ: Покупатель ждёт ответа', got);
    const size = await p.evaluate(() => ({ page: document.documentElement.scrollHeight, screen: innerHeight }));
    check('8 предложений — не больше полутора экранов телефона', size.page <= size.screen * 1.5, size);
    check('«Нужно сделать» — одной строкой и на этой вкладке (аудит 116, п. 663), второго ряда вкладок нет', await p.evaluate(() => { const h = document.getElementById('attentionV53'); return !h || (h.checkVisibility() && !h.querySelector('article')); }) && await p.evaluate(() => !document.getElementById('activitySellerTabsV157') && !document.querySelector('#activityToolsV34 button')));
    await shot(p, 'rows-390', true);
    const sel = `.offer-row-v164[data-offer="${offers[2]}"]`, card = `${LIST} .detailed-offer[data-offer-id="${offers[2]}"]`;
    await p.click(sel);
    check('нажатие раскрывает прежнюю полную карточку', await until(p, s => !!document.querySelector(s)?.checkVisibility(), card) && await p.getAttribute(sel, 'aria-expanded') === 'true');
    await until(p, s => !!document.querySelector(s + ' [data-action="offer-edit"]'), card);
    const acts = await p.evaluate(s => [...document.querySelectorAll(s + ' button,' + s + ' summary')].map(b => (b.innerText || b.getAttribute('aria-label') || '').trim()).join(' | '), card);
    for (const [name, re] of [['наличие', /наличи/i], ['условия', /услови|характеристик/i], ['история', /истори/i], ['заметка', /замет/i], ['переписка', /переписк|чат|связаться/i], ['правка', /Изменить предложение/]]) check('в карточке доступно: ' + name, re.test(acts) || re.test(await p.evaluate(s => document.querySelector(s).textContent, card)), acts);
    await shot(p, 'row-open-390', true);
    await p.click(sel);
    check('второе нажатие сворачивает', await until(p, s => !document.querySelector(s), card));
    check('фокус остаётся на строке', await p.evaluate(id => document.activeElement?.dataset.offer === id, offers[2]));
    calm(); S.runAs(A, `update public.requests set status = 'closed' where id = (select request_id from public.offers where id = ${q(offers[0])})`);
    await mine(p);
    check('«Архив» — последней строкой, с числом', await see(p, /Архив 1 →$/, LIST), await text(p, LIST));
    await p.click('[data-action="offer-archive"]');
    check('в архиве — своё предложение и возврат', await see(p, /← Предложения в работе .*Велосипед для города/, LIST), await text(p, LIST));
    await p.click('[data-action="offer-archive"]');
    check('возврат к предложениям в работе', await see(p, /Твой шаг · 2/, LIST));
    await p.click('#activityDeskV164');
    check('«Кабинет» — кнопкой в заголовке', await until(p, () => !!document.querySelector('.overlay.show .desk-v164')));
    await p.evaluate(() => { closeModal(); setActivityV34('requests'); });
    check('на других вкладках кнопки «Кабинет» нет, «Нужно сделать» на месте', await until(p, () => !document.getElementById('activityDeskV164').checkVisibility()));
    check('без ошибок страницы', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();

    console.log('Предложение отправлено');
    admin(`update public.profiles set display_name = 'Покупатель 4821', name_asked_at = now() where id = ${q(N.id)}`);
    const W = wish('Палатка на четверых', 'Спорт', Z), s2 = await enter(browser, N), e = s2.page, CARD = '#inbox .offer-sent-v157', subs = () => admin(`select coalesce(string_agg(category || '/' || city || '/' || enabled, ','), '') from public.seller_subscriptions where seller_id = ${q(N.id)}`);
    const send = async (page, id, price) => {
      calm(); await page.evaluate(id => { document.querySelector('#inbox .offer-sent-v157')?.remove(); openOffer(id); }, id); await page.waitForSelector('.overlay.show form [name=price]');
      await page.fill('.overlay.show form [name=price]', String(price)); await page.fill('.overlay.show form [name=description]', 'Новая, в чехле, отдам завтра');
      await page.locator('.overlay.show form [type=submit]').last().click(); await page.waitForSelector(CARD);
    };
    await send(e, W, 15000);
    check('карточка спрашивает имя: «Покупатель видит тебя как «Покупатель 4821»»', await see(e, /Покупатель видит тебя как «Покупатель 4821»/, CARD), await text(e, CARD));
    check('переключатель «Сообщать о новых желаниях» — выключен, раздел назван', await e.evaluate(() => { const i = document.querySelector('#inbox [data-action-change="offer-sent-sub"]'); return !!i && !i.checked && /Спорт/.test(i.closest('label').innerText); }) && subs() === '', subs());
    check('прежние кнопки на месте', /Открыть переписку.*Найти ещё покупателей/.test(await text(e, CARD)));
    await shot(e, 'sent-390');
    const loads = []; e.on('request', r => { if (/rest\/v1\/(messages|offers)\b/.test(r.url())) loads.push(r.url()); });
    await e.fill('#offerSentName', 'Тимур'); await e.click(CARD + ' form [type=submit]');
    check('имя сохранено на месте', await see(e, /Покупатель видит тебя как Тимур/, CARD) && admin(`select display_name from public.profiles where id = ${q(N.id)}`) === 'Тимур', await text(e, CARD));
    await e.click(CARD + ' [role=switch]');
    check('включил — подписка появилась', await see(e, /напишем о новых желаниях/, '#toast') && subs() === 'Спорт/Тюмень/true', subs());
    check('чаты при этом не перезагружались', !loads.length, loads);
    const W3 = wish('Лыжи беговые', 'Спорт', Z); admin('select gimmi_outbox.drain()');
    check('новое желание раздела приходит уведомлением', Number(admin(`select count(*) from public.notifications where recipient_id = ${q(N.id)} and request_id = ${q(W3)}`)) === 1, admin(`select title || ':' || coalesce(request_id::text, '') from public.notifications where recipient_id = ${q(N.id)}`));
    await e.click(CARD + ' [role=switch]');
    check('передумал — выключена', await see(e, /Не будем сообщать/, '#toast') && subs() === 'Спорт/Тюмень/false', subs());
    await e.click(CARD + ' [role=switch]'); await see(e, /напишем о новых желаниях/, '#toast');
    await e.evaluate(() => refreshAll()); await send(e, W3, 9000);
    check('имя и подписка есть — карточка прежняя', await e.evaluate(() => !document.querySelector('#inbox .offer-sent-v157 :is(form,input)')) && /Открыть переписку/.test(await text(e, CARD)), await text(e, CARD));
    check('без ошибок страницы', !s2.pageErrors.length, s2.pageErrors);
    await s2.ctx.close();
    const W4 = wish('Ракетка', 'Спорт', Z), s3 = await enter(browser, S.addUser('om_q' + n)), Q = s3.page;
    await send(Q, W4, 3000); admin('select gimmi_outbox.drain()');
    check('не включал — подписки нет', admin(`select count(*) from public.seller_subscriptions s join public.offers o on o.seller_id = s.seller_id where o.request_id = ${q(W4)}`) === '0');
    await s3.ctx.close();

    console.log('Вид');
    admin(`update public.profiles set display_name = 'Покупатель 4821' where id = ${q(N.id)}; delete from public.seller_subscriptions where seller_id = ${q(N.id)}`);
    for (const [width, height, colorScheme] of [[320, 640, 'light'], [390, 844, 'dark'], [1280, 900, 'light']]) {
      const context = { viewport: { width, height }, colorScheme, ...(width < 700 && { isMobile: true, hasTouch: true }) };
      const x = await enter(browser, B, context); await mine(x.page); await S.settle(x.page, 2500);
      const cut = await x.page.evaluate(() => [...document.querySelectorAll('.offer-row-v164 :is(small,b)')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => e.innerText).concat(document.documentElement.scrollWidth > innerWidth + 1 ? ['страница'] : []));
      await shot(x.page, `rows-${width}-${colorScheme}`, true);
      const y = await enter(browser, N, context);
      await y.page.evaluate(id => { navigate('inbox'); gimmiCore.hooks.run('offer:sent', { requestId: id, offerId: offers.find(o => o.request_id === id)?.id, price: 15000 }); }, W);
      await y.page.waitForSelector(CARD + ' form');
      if (await y.page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) cut.push('карточка отправки');
      await shot(y.page, `sent-${width}-${colorScheme}`);
      check(`${width} · ${colorScheme}: обрезков нет, ошибок нет`, !cut.length && !x.pageErrors.length && !y.pageErrors.length, [cut, x.pageErrors, y.pageErrors]);
      await x.ctx.close(); await y.ctx.close();
    }
  } catch (e) { check('прогон без сбоев', false, String(e.stack || e)); }
  await browser.close(); server.close();
  console.log(`\n«Мои предложения» и «Предложение отправлено»: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
