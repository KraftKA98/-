// ГИММИ (новый аудит, пп. 459, 471, 472, 590 и 581) на закрытом стенде, Chromium: совместная покупка и автоторг.
//  · организатор видит пометку слишком низкой цены и закрывает предложение 1 ₽ с причиной;
//  · участник открывает группу кнопкой «Открыть группу» из уведомления «Подтверди совместную покупку…», видит продавца
//    и счёт «Подтвердили 0, нужно не меньше 2, не ответили 4», подтверждает;
//  · после итога: участник — «Состоялась: 2 покупателя», способ получения, «Написать продавцу» (открывается личный чат);
//    продавец — имена подтвердивших и «Написать всем»; посторонний — «Покупка состоялась», вступить нельзя;
//  · продавец перед ценой ниже трети желаемой получает вопрос «Точно 5 ₽ за штуку?»;
//  · окно автоторга показывает, сколько раз сегодня можно изменить предел.
// Запуск: STAND_DB=<стенд> PORT=<порт> node supabase/tests/crowd_fair_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 12102), ORIGIN = `http://localhost:${PORT}/`;
const SHOTS = process.argv[2] || process.env.SHOTS || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 800))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const text = (page, sel) => page.evaluate(s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ') || '', sel);
const PANEL = '.overlay.show #crowdDealPanelV213';
const SOLD = '.overlay.show .crowd-step-v164'; // аудит 119, п. 830: итог продавца — сверху, не в свёрнутых условиях
const as = (who, sql) => { calm(); return S.runAs(who, sql); };
const openGroup = async (page, g) => { await page.evaluate(id => { openCrowdV43(id); }, g); return until(page, id => viewCurrentV50?.key === 'crowd:' + id && crowdV200.some(c => c.id === id) && !!document.querySelector('.overlay.show .crowd-detail-v52'), g); }; // на экране может быть ещё прежняя группа
const session = async (browser, who, desktop = false, context = {}) => {
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop, context }), page = await st.open('');
  page.setDefaultTimeout(12000);
  await page.waitForFunction(() => !!user && !!profile);
  return { st, page };
};
const clean = st => !st.errors.length && !st.pageErrors.length;

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, mk = name => S.addUser(name + n);
    const A = mk('cf_org'), B = mk('cf_b'), C = mk('cf_c'), D = mk('cf_d'), E = mk('cf_e'), SEL = mk('cf_s'), J = mk('cf_j');
    admin(`update auth.users set created_at = now() - interval '90 days' where id in (${[A, B, C, D, E, SEL, J].map(u => q(u.id)).join(',')});
      update public.profiles set display_name = 'Склад «Тёплый дом»' where id = ${q(SEL.id)}; update public.profiles set display_name = 'Марина К.' where id = ${q(B.id)}; update public.profiles set display_name = 'Олег' where id = ${q(C.id)}`);
    const group = (title, wanted) => admin(`insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at, wanted_price)
      values (${q(A.id)}, ${q(title)}, 'Техника', 'Екатеринбург', 'Берём вместе, доставка в один адрес', 10, now() + interval '5 days', ${wanted}) returning id`).split('\n')[0];
    const G = group('Обогреватели конвекторные', 3000);
    for (const u of [A, B, C, D]) as(u, `select public.hochu_crowd_membership_v200(${q(G)}::uuid, true)`);
    const jb = as(J, `select public.hochu_crowd_bid_v200(${q(G)}::uuid, 2, 1, 'Отдам даром')`);
    const sb = as(SEL, `select public.hochu_crowd_bid_v200(${q(G)}::uuid, 2, 2500, 'Новые, гарантия год')`);
    admin('select gimmi_outbox.drain(500)');

    /* ── 590. Организатор (телефон): пометка низкой цены, «Закрыть это предложение» ── */
    const org = await session(browser, A);
    check('организатор: группа открылась', await openGroup(org.page, G));
    check('у цены 1 ₽ — пометка «намного ниже желаемой», у предложений — имя продавца и «Закрыть это предложение»',
      await until(org.page, () => !!document.querySelector('.overlay.show [data-crowd-low]') && document.querySelectorAll('.overlay.show [data-action="crowd-close-bid"]').length === 2 && /Продавец: Склад «Тёплый дом»/.test(document.querySelector('.overlay.show .crowd-terms-v52').textContent)), await text(org.page, '.overlay.show .crowd-terms-v52'));
    await org.page.evaluate(() => { const d = document.querySelector('.overlay.show .crowd-terms-v52'); d.open = true; document.querySelector('.overlay.show [data-crowd-low]').scrollIntoView({ block: 'center' }); });
    await shot(org.page, 'crowd-org-low-phone');
    await org.page.click(`.overlay.show [data-action="crowd-close-bid"][data-id="${jb}"]`);
    await org.page.waitForSelector('dialog.g-ask input');
    check('вопрос перед закрытием называет сумму', /Закрыть предложение 1 ₽ за штуку\?/.test(await text(org.page, 'dialog.g-ask h3')));
    await org.page.fill('dialog.g-ask input', 'Цена похожа на шутку');
    await org.page.click('dialog.g-ask button[value="ok"]');
    check('предложение закрыто: в группе осталось одно, закрытое видно организатору с причиной',
      await until(org.page, () => /Закрытые организатором предложения/.test(document.querySelector('.overlay.show [data-crowd-extra="closed"]')?.textContent || '') && /1 ₽ за штуку от 2 покупателей — Цена похожа на шутку/.test(document.querySelector('.overlay.show [data-crowd-extra="closed"]').textContent) && document.querySelectorAll('.overlay.show [data-action="crowd-close-bid"]').length === 1, null, 20000)
      && admin(`select closed_reason from public.hochu_crowd_bids_v200 where id = ${q(jb)}`) === 'Цена похожа на шутку', await text(org.page, '.overlay.show .crowd-terms-v52'));
    check('организатор: ошибок на странице нет', clean(org.st), [...org.st.errors, ...org.st.pageErrors]);
    await org.st.ctx.close();

    /* ── 471 и 459. Подтверждение открыто: уведомление, «Открыть группу», счёт по порогу ── */
    const deal = as(SEL, `select public.hochu_crowd_open_deal_v211(${q(sb)}::uuid)`);
    admin('select gimmi_outbox.drain(500)');
    const buyer = await session(browser, B);
    check('UX-010: пока идёт подтверждение, на главной — строка-задача со сроком', await until(buyer.page, () => mode === 'home' && /^Подтверди общую покупку «.+» до \d+ [а-я]+ в \d\d:\d\d$|^Подтверди общую покупку «.+» до \d+ [а-я]+, \d\d:\d\d$/.test([...document.querySelectorAll('#crowdTaskV164')].filter(x => x.checkVisibility()).map(x => x.textContent).join('')), null, 20000), await text(buyer.page, '#crowdTaskV164'));
    await buyer.page.evaluate(() => openNotifications());
    check('уведомление «Подтверди совместную покупку до …» — по часам устройства (FIX-011), с кнопкой «Открыть группу»',
      await until(buyer.page, () => [...document.querySelectorAll('.overlay.show .notif')].some(x => /^Подтверди совместную покупку до \d+ [а-я]+, \d\d:\d\d$/.test(x.querySelector('b').textContent) && x.querySelector('[data-action="crowd-notice"]')?.textContent === 'Открыть группу')), await text(buyer.page, '.overlay.show #modal'));
    check('оно считается делом, которое ждёт ответа («Нужно сделать»)', await buyer.page.evaluate(() => notifications.some(x => /^Подтверди совместную/.test(x.title) && noticeNeedsReplyV36(x))));
    check('та же кнопка у «Новой доступной цены»', await buyer.page.evaluate(() => [...document.querySelectorAll('.overlay.show .notif')].some(x => /овместная покупка: новая цена/.test(x.querySelector('b').textContent) && !!x.querySelector('[data-action="crowd-notice"]'))));
    await shot(buyer.page, 'crowd-notice-phone');
    await buyer.page.evaluate(() => [...document.querySelectorAll('.overlay.show .notif')].find(x => /Подтверди совместную/.test(x.querySelector('b').textContent)).querySelector('[data-action="crowd-notice"]').click());
    check('кнопка открыла группу; в панели — продавец и счёт «Подтвердили 0, нужно не меньше 2, не ответили 4»',
      await until(buyer.page, () => /Подтвердили 0, нужно не меньше 2, не ответили 4/.test(document.querySelector('.overlay.show .crowd-step-v164 [data-crowd-count]')?.textContent || '') && /Продавец: Склад «Тёплый дом» · оценок пока нет/.test(document.querySelector('.overlay.show [data-crowd-seller]').textContent), null, 20000), await text(buyer.page, PANEL));
    await shot(buyer.page, 'crowd-confirming-phone');
    await buyer.page.click('.overlay.show .crowd-foot-v164 [data-main-action-v51]');
    check('участник подтвердил: «Твой ответ: Подтверждено», счёт 1 из 2', await until(buyer.page, () => /Твой ответ: Подтверждено/.test(document.querySelector('.overlay.show .crowd-step-v164')?.textContent || '') && /Подтвердили 1, нужно не меньше 2, не ответили 3/.test(document.querySelector('.overlay.show .crowd-step-v164 [data-crowd-count]').textContent), null, 20000), await text(buyer.page, '.overlay.show .crowd-step-v164'));

    /* ── 459 и 472. Итог: второй согласен, третий отказался, четвёртый молчит → состоялась ── */
    as(C, `select public.hochu_crowd_respond_deal_v211(${q(deal)}::uuid, 'confirmed')`);
    as(D, `select public.hochu_crowd_respond_deal_v211(${q(deal)}::uuid, 'declined')`);
    admin(`update public.hochu_crowd_deals_v210 set created_at = now() - interval '49 hours', confirmation_deadline = now() - interval '1 hour' where id = ${q(deal)}; select public.hochu_crowd_expire_batch_v215(); select gimmi_outbox.drain(500)`);
    await buyer.page.evaluate(id => refreshCrowdDialogV200(id), G);
    check('участник: «Состоялась: 2 покупателя», способ получения и «Написать продавцу»; часов и «Шага продавцов» нет',
      await until(buyer.page, () => { const p = document.querySelector('.overlay.show #crowdDealPanelV213'), m = document.querySelector('.overlay.show #modal'); return !!p && /Состоялась: 2 покупателя/.test(p.textContent) && /Способ получения:/.test(p.textContent) && document.querySelectorAll('.overlay.show #modal [data-action="crowd-write"]').length === 1 && !p.querySelector('#crowdDealClockV213') && !/Шаг продавц/.test(m.textContent) && /Покупка состоялась/.test(m.textContent); }, null, 20000), await text(buyer.page, '.overlay.show #modal'));
    await openGroup(buyer.page, G);
    // окно перерисовывается, пока приходят данные: ждём и читаем одним действием
    const next = await buyer.page.waitForFunction(() => { const box = document.querySelector('.overlay.show [data-crowd-next]'), at = s => document.querySelector('.overlay.show #modal ' + s).getBoundingClientRect(); return box && document.querySelector('.overlay.show #modal [data-action="crowd-again"]') && { text: box.textContent, write: at('[data-action="crowd-write"]').bottom, again: at('[data-action="crowd-again"]').top, h: innerHeight }; }, null, { timeout: 20000 }).then(h => h.jsonValue(), () => null);
    check('UX-010: на первом экране — продавец, что дальше и «Написать продавцу»; «Собрать ещё одну» ниже', !!next && /^Покупка состоялась\. Продавец — Склад «Тёплый дом»\. Напиши ему и договорись об оплате и получении\.$/.test(next.text) && next.write < next.h && next.again > next.write, next);
    await shot(buyer.page, 'crowd-done-buyer-phone');
    await buyer.page.click('.overlay.show #modal [data-action="crowd-write"]');
    check('«Написать продавцу» открывает личный чат с продавцом', await until(buyer.page, () => (viewCurrentV50?.key || '').startsWith('direct-chat:') && !!document.querySelector('#directMessagesV237'), null, 20000)
      && admin(`select count(*) from public.hochu_direct_chats_v237 where ${q(B.id)} in (user_low, user_high) and ${q(SEL.id)} in (user_low, user_high)`) === '1', await buyer.page.evaluate(() => viewCurrentV50?.key));
    check('участник: ошибок на странице нет', clean(buyer.st), [...buyer.st.errors, ...buyer.st.pageErrors]);
    await buyer.st.ctx.close();

    /* ── 472. Продавец (компьютер): имена подтвердивших и «Написать всем» ── */
    const seller = await session(browser, SEL, true);
    await openGroup(seller.page, G);
    check('продавец видит два имени из профиля и кнопку «Написать всем»', await until(seller.page, () => { const p = document.querySelector('.overlay.show .crowd-step-v164'); return [...(p?.querySelectorAll('[data-crowd-buyers] li span') || [])].map(x => x.textContent).join('|') === 'Марина К.|Олег' && !!p.querySelector('[data-action="crowd-tell-all"]'); }, null, 20000), await text(seller.page, SOLD));
    check('в панели продавца нет почты и телефонов', !/@|\+7|8 ?\(?9/.test(await text(seller.page, SOLD)));
    await seller.page.evaluate(() => document.querySelector('.overlay.show #crowdDealPanelV213').scrollIntoView({ block: 'start' }));
    await shot(seller.page, 'crowd-done-seller-desktop');
    calm();
    await seller.page.click(`${SOLD} [data-action="crowd-tell-all"]`);
    await seller.page.waitForSelector('dialog.g-ask textarea');
    await seller.page.fill('dialog.g-ask textarea', 'Здравствуйте! Товар готов, напишите удобное время получения.');
    await seller.page.click('dialog.g-ask button[value="ok"]');
    check('«Написать всем»: сообщение ушло каждому в личный чат', await until(seller.page, () => /Отправлено: 2 покупателя/.test(document.body.innerText), null, 20000)
      && admin(`select count(*) from public.hochu_direct_messages_v237 where sender_id = ${q(SEL.id)}`) === '2', admin(`select count(*) from public.hochu_direct_messages_v237 where sender_id = ${q(SEL.id)}`));

    /* ── 590. Вопрос перед ценой ниже трети желаемой ── */
    const G2 = group('Увлажнители воздуха', 3000);
    await openGroup(seller.page, G2);
    await seller.page.evaluate(id => newCrowdBidV200(id), G2);
    await seller.page.waitForSelector('.overlay.show form [name=price]');
    check('в форме цены сказано, что её можно исправить', /отправь её ещё раз для того же числа покупателей/.test(await text(seller.page, '.overlay.show #modal')));
    await seller.page.fill('.overlay.show form [name=price]', '5');
    await seller.page.click('.overlay.show form button');
    const asked = await seller.page.waitForSelector('dialog.g-ask', { timeout: 8000 }).then(() => true, () => false);
    check('перед ценой 5 ₽ — вопрос «Точно 5 ₽ за штуку?»', asked && /Точно 5 ₽ за штуку\?/.test(await text(seller.page, 'dialog.g-ask h3')) && /около 3\s000 ₽/.test(await text(seller.page, 'dialog.g-ask p')), await text(seller.page, 'dialog.g-ask'));
    await shot(seller.page, 'crowd-ask-desktop');
    await seller.page.click('dialog.g-ask button[value="cancel"]');
    check('«Исправить цену»: предложение не отправлено', await until(seller.page, () => !document.querySelector('dialog.g-ask') && document.activeElement?.name === 'price') && admin(`select count(*) from public.hochu_crowd_bids_v200 where campaign_id = ${q(G2)}`) === '0');
    await seller.page.fill('.overlay.show form [name=price]', '2400');
    calm();
    await seller.page.click('.overlay.show form button');
    check('обычная цена отправляется без вопроса', await until(seller.page, () => !document.querySelector('dialog.g-ask') && !document.querySelector('.overlay.show form [name=price]'), null, 20000) && admin(`select unit_price from public.hochu_crowd_bids_v200 where campaign_id = ${q(G2)}`) === '2400.00');

    /* ── 581. Окно автоторга: сколько раз сегодня можно изменить предел ── */
    const W = as(B, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(B.id)}, 'Ищу диван угловой серый', 'Доставка до двери', 'Диваны и кресла', 'Екатеринбург', 50000) returning id`);
    const O = as(SEL, `insert into public.offers (request_id, seller_id, price, description) values (${q(W)}, ${q(SEL.id)}, 40000, 'Есть в наличии, привезу') returning id`);
    await seller.page.evaluate(() => closeModal());
    await seller.page.evaluate(() => refreshAll());
    await until(seller.page, id => offers.some(o => o.id === id), O);
    await seller.page.evaluate(id => openAutoTrade(id), O);
    check('автоторг: «Сегодня предел можно изменить ещё 3 раза» и пояснение про единый ответ', await until(seller.page, () => /Сегодня предел можно изменить ещё 3 раза\./.test(document.querySelector('.overlay.show [data-auto-left]')?.textContent || '') && /ответ всегда один/.test(document.querySelector('.overlay.show #modal').textContent), null, 20000), await text(seller.page, '.overlay.show #modal'));
    await seller.page.fill('#autoTradeForm [name=amount]', '36000');
    await seller.page.check('#autoTradeForm [name=enabled]');
    calm();
    await seller.page.click('#autoTradeForm button[type=submit]');
    check('после сохранения предела — «ещё 2 раза»', await until(seller.page, () => /Сегодня предел можно изменить ещё 2 раза\./.test(document.querySelector('.overlay.show [data-auto-left]')?.textContent || ''), null, 20000), await text(seller.page, '.overlay.show #modal'));
    await shot(seller.page, 'auto-limit-desktop');
    calm();
    await seller.page.evaluate(() => [...document.querySelectorAll('.overlay.show button')].find(b => /Подобрать взаимовыгодный вариант/.test(b.textContent)).click());
    check('подбор без второй стороны отвечает «Пока не сошлось — попробуй позже»', await until(seller.page, () => /Пока не сошлось — попробуй позже/.test(document.body.innerText), null, 20000));
    check('продавец: ошибок на странице нет', clean(seller.st), [...seller.st.errors, ...seller.st.pageErrors]);
    await seller.st.ctx.close();

    /* ── 472. Посторонний: «Покупка состоялась», вступить нельзя; снимки 390 и 1280, светлая и тёмная тема ── */
    for (const width of [390, 1280]) for (const scheme of ['light', 'dark']) {
      const out = await session(browser, E, width > 600, width > 600 ? { viewport: { width, height: 900 }, colorScheme: scheme } : { colorScheme: scheme });
      await openGroup(out.page, G);
      check(`${width} · ${scheme}: посторонний видит «Покупка состоялась» и «Собрать ещё одну», кнопки «Присоединиться» нет`,
        await until(out.page, () => /Покупка состоялась/.test(document.querySelector('.overlay.show .crowd-block-v121')?.textContent || '') && /Покупка уже состоялась — набор закрыт/.test(document.querySelector('.overlay.show .crowd-block-v121').textContent) && document.querySelector('.overlay.show .crowd-block-v121').nextElementSibling?.querySelector('[data-action="crowd-again"]')?.textContent === 'Собрать ещё одну' && !document.querySelector('.overlay.show button[data-on-click^="changeCrowdV200("]:not([disabled])')), await text(out.page, '.overlay.show #modal'));
      await shot(out.page, `crowd-done-outsider-${width}-${scheme}`);
      check(`${width} · ${scheme}: ошибок нет`, clean(out.st), [...out.st.errors, ...out.st.pageErrors]);
      await out.st.ctx.close();
      const mem = await session(browser, C, width > 600, width > 600 ? { viewport: { width, height: 900 }, colorScheme: scheme } : { colorScheme: scheme });
      await openGroup(mem.page, G);
      check(`${width} · ${scheme}: панель итога у участника не выходит за окно`, await until(mem.page, () => /Состоялась: 2 покупателя/.test(document.querySelector('.overlay.show #crowdDealPanelV213')?.textContent || ''), null, 20000) && await mem.page.evaluate(() => {
        const p = document.querySelector('.overlay.show #crowdDealPanelV213'), m = document.querySelector('.overlay.show #modal').getBoundingClientRect();
        p.closest('details').open = true;
        return [...p.querySelectorAll('button, p, .price')].every(x => { const r = x.getBoundingClientRect(); return r.left >= m.left - 1 && r.right <= m.right + 1; });
      }), await text(mem.page, PANEL));
      await mem.page.evaluate(() => document.querySelector('.overlay.show #crowdDealPanelV213').scrollIntoView({ block: 'start' }));
      await shot(mem.page, `crowd-done-member-${width}-${scheme}`);
      check(`${width} · ${scheme}: у участника ошибок нет`, clean(mem.st), [...mem.st.errors, ...mem.st.pageErrors]);
      await mem.st.ctx.close();
    }
  } catch (e) { failed++; console.log('FAIL  исключение — ' + (e.stack || e.message).slice(0, 900)); }
  finally { await browser.close(); server.close(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
