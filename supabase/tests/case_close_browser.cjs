// ГИММИ (новый аудит, пп. 577 и 578) на закрытом стенде, Chromium:
//  · «Спор по сделке»: «Мы договорились» у обеих сторон, «Отозвать спор» — только у открывшего; спор закрывается,
//    когда нажали оба; закрытый сторонами спор можно открыть снова и отозвать — без ошибок на странице;
//  · профиль продавца: подпись «1 отзыв — сделка отменена после отправки» и пометка у самого отзыва.
// Запуск: STAND_DB=gimi_ci node supabase/tests/case_close_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 8762), ORIGIN = `http://localhost:${PORT}/`;
const SHOTS = process.argv[2] || process.env.SHOTS || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows');
const until = (page, fn, arg, timeout = 12000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const panel = page => page.evaluate(() => document.querySelector('.overlay.show #growthPanel')?.innerText.replace(/\s+/g, ' ') || '');
const buttons = page => page.evaluate(() => [...document.querySelectorAll('.overlay.show [data-case-close] button')].map(b => b.textContent.trim()).join('|'));
const openCase = async (page, deal) => { await page.evaluate(id => { openDealProtection(id); }, deal); return until(page, () => !!document.querySelector('.overlay.show [data-case-close]')); };

/* Сделка «товар получен»: желание покупателя, предложение продавца, выбор — тем же путём, что на сайте. */
function deal(buyer, seller, title) {
  calm();
  const w = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q(title)}, '', 'Электроника', 'Екатеринбург', 5000) returning id`);
  calm();
  const o = S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(w)}, ${q(seller.id)}, 4500, 'Новый, в упаковке') returning id`);
  calm();
  S.runAs(buyer, `select public.gimi_select_offer_v58(${q(o)}, 4500, 'Новый, в упаковке')`);
  const d = admin(`select id from public.deals where offer_id = ${q(o)}`);
  admin(`update hochu_workspace_private.flow set stage = 'received', revision = revision + 1 where deal_id = ${q(d)};
    insert into hochu_workspace_private.events (deal_id, actor_id, stage) values (${q(d)}, ${q(seller.id)}, 'shipped'), (${q(d)}, ${q(buyer.id)}, 'received')`);
  return d;
}

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('cc_b' + n), seller = S.addUser('cc_s' + n);
    admin(`update auth.users set created_at = now() - interval '90 days' where id in (${q(buyer.id)}, ${q(seller.id)})`);
    const d1 = deal(buyer, seller, 'Наушники беспроводные');
    S.rpc(seller, 'hochu_growth_v26', { p_action: 'case_open', p_data: { deal_id: d1, reason: 'Покупатель не подтверждает получение товара' } });

    /* ── 578. Покупатель (телефон) и продавец (компьютер) в споре, который открыл продавец ── */
    const bs = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }), bp = await bs.open('');
    const ss = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller, desktop: true }), sp = await ss.open('');
    for (const p of [bp, sp]) { p.setDefaultTimeout(10000); await p.waitForFunction(() => !!user && !!profile); }

    check('покупатель: кнопки спора появились', await openCase(bp, d1));
    let t = await panel(bp);
    check('покупатель: «Мы договорились» есть, «Отозвать спор» нет (спор открыл продавец)', await buttons(bp) === 'Мы договорились', await buttons(bp));
    check('покупатель: сказано, что завершить сделку и поставить оценку можно', /Спор открыл продавец\. Завершить сделку и поставить оценку ты можешь как обычно/.test(t), t.slice(0, 500));
    await shot(bp, 'case-buyer-phone');

    check('продавец: кнопки спора появились', await openCase(sp, d1));
    check('продавец: «Мы договорились» и «Отозвать спор»', await buttons(sp) === 'Мы договорились|Отозвать спор', await buttons(sp));
    await shot(sp, 'case-seller-desktop');

    /* Покупатель нажал первым: спор открыт, кнопка меняется на отмену отметки. */
    await bp.click('.overlay.show [data-action="case-agree"]');
    check('покупатель: после нажатия — «Отменить „Мы договорились“» и «ждём вторую сторону»',
      await until(bp, () => /Отменить «Мы договорились»/.test(document.querySelector('.overlay.show [data-case-close]')?.innerText || '') && /Ждём вторую сторону/.test(document.querySelector('.overlay.show [data-case-close]').innerText)), await panel(bp));
    check('спор ещё открыт', admin(`select status from hochu_growth_private.cases where deal_id = ${q(d1)}`) === 'open');

    /* Продавец видит, что вторая сторона согласна, и нажимает сам — спор закрыт. */
    await openCase(sp, d1);
    check('продавец: видит, что вторая сторона уже нажала', /Вторая сторона уже нажала «Мы договорились»/.test(await panel(sp)), await panel(sp));
    await sp.click('.overlay.show [data-action="case-agree"]');
    check('продавец: спор закрыт, показано, что стороны договорились, и кнопка «Открыть спор снова»',
      await until(sp, () => { const x = document.querySelector('.overlay.show #growthPanel')?.innerText || ''; return /Стороны договорились сами/.test(x) && /Открыть спор снова/.test(x); }), await panel(sp));
    check('в базе: спор закрыт по согласию', admin(`select status || ':' || decision from hochu_growth_private.cases where deal_id = ${q(d1)}`) === 'resolved:agreement');
    await shot(sp, 'case-closed-desktop');

    /* Договорённость не выполнена: продавец открывает спор снова, потом отзывает его. */
    await sp.click('.overlay.show [data-action="case-reopen"]');
    await sp.waitForSelector('dialog.ask-v158 textarea');
    await sp.fill('dialog.ask-v158 textarea', 'Покупатель так и не подтвердил получение');
    await sp.click('dialog.ask-v158 button[value="ok"]');
    check('продавец: спор открыт снова, есть «Отозвать спор»', await until(sp, () => [...document.querySelectorAll('.overlay.show [data-case-close] button')].some(b => b.textContent.trim() === 'Отозвать спор')), await panel(sp));
    await sp.click('.overlay.show [data-action="case-withdraw"]');
    await sp.waitForSelector('dialog.ask-v158 textarea');
    await shot(sp, 'case-withdraw-ask-desktop');
    await sp.fill('dialog.ask-v158 textarea', 'Разобрались по телефону');
    await sp.click('dialog.ask-v158 button[value="ok"]');
    check('продавец: спор отозван', await until(sp, () => /Спор отозван тем, кто его открыл/.test(document.querySelector('.overlay.show #growthPanel')?.innerText || '')), await panel(sp));
    check('продавец: заголовок — «Спор отозван», а не «Претензия рассмотрена»', await until(sp, () => document.querySelector('.overlay.show #growthPanel article.card b')?.textContent === 'Спор отозван'), await panel(sp));
    await shot(sp, 'case-withdrawn-desktop');
    check('в базе: спор отозван, запись в истории есть',
      admin(`select c.status || ':' || c.decision || ':' || c.reopened || ':' || (select count(*) from hochu_growth_private.case_messages m where m.case_id = c.id and m.body = 'Отзываю спор. Разобрались по телефону') from hochu_growth_private.cases c where c.deal_id = ${q(d1)}`) === 'resolved:withdrawn:1:1');
    check('578: ошибок на страницах нет', !bs.errors.length && !bs.pageErrors.length && !ss.errors.length && !ss.pageErrors.length, [...bs.errors, ...bs.pageErrors, ...ss.errors, ...ss.pageErrors]);

    /* Снимки открытого спора: 390 и 1280, светлая и тёмная тема. */
    const d2 = deal(buyer, seller, 'Чехол для телефона');
    S.rpc(buyer, 'hochu_growth_v26', { p_action: 'case_open', p_data: { deal_id: d2, reason: 'Чехол пришёл с трещиной на корпусе' } });
    for (const width of [390, 1280]) for (const scheme of ['light', 'dark']) {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer, desktop: width > 600, context: width > 600 ? { viewport: { width, height: 900 }, colorScheme: scheme } : { colorScheme: scheme } });
      const page = await st.open('');
      await page.waitForFunction(() => !!user && !!profile);
      check(`${width} · ${scheme}: кнопки спора на месте и не выходят за окно`, await openCase(page, d2) && await page.evaluate(() => {
        const box = document.querySelector('.overlay.show [data-case-close]'), m = document.querySelector('.overlay.show #modal').getBoundingClientRect();
        return [...box.querySelectorAll('button')].every(b => { const r = b.getBoundingClientRect(); return r.width > 40 && r.height >= 36 && r.left >= m.left - 1 && r.right <= m.right + 1; });
      }));
      await page.evaluate(() => document.querySelector('.overlay.show [data-case-close]').scrollIntoView({ block: 'center' }));
      await shot(page, `case-open-${width}-${scheme}`);
      check(`${width} · ${scheme}: ошибок нет`, !st.errors.length && !st.pageErrors.length, [...st.errors, ...st.pageErrors]);
      await st.ctx.close();
    }

    /* ── 577. Продавец отменил сделку после отправки: отзыв входит в оценку, под рейтингом — подпись ── */
    const d3 = deal(buyer, seller, 'Ноутбук игровой');
    admin(`update hochu_workspace_private.flow set stage = 'shipped' where deal_id = ${q(d3)}; delete from hochu_workspace_private.events where deal_id = ${q(d3)} and stage = 'received'`);
    S.rpc(seller, 'hochu_workspace_v25', { p_action: 'deal_step', p_data: { deal_id: d3, step: 'cancel', revision: Number(admin(`select revision from hochu_workspace_private.flow where deal_id = ${q(d3)}`)), reason: 'Передумал продавать' } });
    calm();
    S.rpc(buyer, 'hochu_review_seller_v8', { p_deal_id: d3, p_rating: 1, p_comment: 'Деньги взял, отправил и отменил сделку' });
    await bp.evaluate(id => { closeModal(); showSeller(id); }, seller.id);
    check('профиль продавца: подпись под рейтингом', await until(bp, () => /1 отзыв — сделка отменена после отправки/.test(document.querySelector('.overlay.show [data-late-reviews]')?.textContent || '')), await bp.evaluate(() => document.querySelector('.overlay.show #modal')?.innerText.slice(0, 600)));
    t = await bp.evaluate(() => document.querySelector('.overlay.show .trust-review')?.innerText.replace(/\s+/g, ' ') || '');
    check('профиль продавца: у отзыва — «Сделка отменена после отправки · входит в оценку»', /Сделка отменена после отправки/.test(t) && /отзыв входит в оценку/.test(t) && !/не входит/.test(t), t);
    check('профиль продавца: рейтинг 1.0 по одной оценке', await bp.evaluate(() => /1\.0|1,0/.test(document.querySelector('.overlay.show .trust-kpis strong')?.textContent || '')), await bp.evaluate(() => document.querySelector('.overlay.show .trust-kpis')?.innerText));
    await bp.evaluate(() => document.querySelector('.overlay.show .trust-kpis').scrollIntoView({ block: 'center' }));
    await shot(bp, 'late-review-phone');
    check('577: ошибок на странице нет', !bs.errors.length && !bs.pageErrors.length, [...bs.errors, ...bs.pageErrors]);
    await bs.ctx.close(); await ss.ctx.close();
  } catch (e) { failed++; console.log('FAIL  исключение — ' + (e.stack || e.message).slice(0, 900)); }
  finally { await browser.close(); server.close(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
