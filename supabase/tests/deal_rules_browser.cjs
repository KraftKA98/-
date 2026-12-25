// ГИММИ (новый аудит, правила сделки) на закрытом стенде, Chromium:
//  · п. 450: сделка сорвалась — «Есть ещё N предложений», «Выбрать другого продавца», ответы продавцов о цене, новая сделка;
//  · п. 456: согласованная скидка — одна сумма в сделке, условиях и передаче, рядом прежняя; список расхождений у модератора.
// Запуск: STAND_DB=<стенд> node supabase/tests/deal_rules_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 8766), ORIGIN = `http://localhost:${PORT}/`;
const SHOTS = process.argv[2] || process.env.SHOTS || '';
const ONLY = process.env.ONLY || ''; // одна часть при отладке: ONLY=456
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
const until = (page, fn, arg, timeout = 12000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const text = (page, sel = '.overlay.show #modal') => page.evaluate(s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ') || '', sel);
const see = (page, re, sel = '.overlay.show #modal') => until(page, ([s, r]) => new RegExp(r).test(document.querySelector(s)?.innerText.replace(/\s+/g, ' ') || ''), [sel, re.source]);
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const wish = (b, title, category = 'Электроника') => { calm(); return S.runAs(b, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(b.id)}, ${q(title)}, '', ${q(category)}, 'Екатеринбург', 60000) returning id`); };
const offer = (s, w, price, d = 'Новый, в упаковке') => { calm(); return S.runAs(s, `insert into public.offers (request_id, seller_id, price, description) values (${q(w)}, ${q(s.id)}, ${price}, ${q(d)}) returning id`); };
const pick = (b, o) => { calm(); S.runAs(b, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(o)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(o)}))->'version'))`); return admin(`select id from public.deals where offer_id = ${q(o)}`); };
const step = (who, d, name, extra = {}) => { calm(); return S.rpc(who, 'hochu_workspace_v25', { p_action: 'deal_step', p_data: { deal_id: d, step: name, revision: Number(admin(`select revision from hochu_workspace_private.flow where deal_id = ${q(d)}`)), ...extra } }); };
const deal = (b, s, title, to = 'selected', price = 4680) => { const w = wish(b, title), o = offer(s, w, price), d = pick(b, o); if (to !== 'selected') { step(b, d, 'agree'); step(s, d, 'agree'); } if (to === 'shipped') step(s, d, 'shipped'); return { w, o, d }; };
const drain = () => admin('select gimmi_outbox.drain()');
const openDeal = async (page, d) => { await page.evaluate(id => { closeModal(); openDealFlow(id); }, d); return until(page, () => !!document.querySelector('.overlay.show #dealFlowPanel .deal-next-v36')); };
const enter = async (browser, who, desktop = false, extra = {}) => { const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop, ...extra }), page = await st.open(''); page.setDefaultTimeout(12000); await page.waitForFunction(() => !!user && !!profile); return { ...st, page }; };
const part = name => (ONLY && !name.includes(ONLY) ? false : (console.log(name), true));
const clean = (...list) => list.flatMap(st => [...st.errors, ...st.pageErrors]);
/* Снимки одного окна: телефон и компьютер, светлая и тёмная тема; кнопки не выходят за окно. */
async function looks(browser, who, name, show) {
  for (const width of [390, 1280]) for (const scheme of ['light', 'dark']) {
    const st = await enter(browser, who, width > 600, { context: width > 600 ? { viewport: { width, height: 900 }, colorScheme: scheme } : { colorScheme: scheme } });
    const ready = await show(st.page);
    const fits = await st.page.evaluate(() => { const m = document.querySelector('.overlay.show #modal').getBoundingClientRect(); return [...document.querySelectorAll('.overlay.show #modal .btn')].filter(b => b.offsetParent).every(b => { const r = b.getBoundingClientRect(); return r.left >= m.left - 1 && r.right <= m.right + 1; }); });
    check(`${name}: ${width} · ${scheme} — открыто, кнопки в границах, ошибок нет`, ready && fits && !clean(st).length, [ready, fits, clean(st)]);
    await shot(st.page, `${name}-${width}-${scheme}`);
    await st.ctx.close();
  }
}

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, A = S.addUser('dr_a' + n), B = S.addUser('dr_b' + n), C = S.addUser('dr_c' + n), E = S.addUser('dr_e' + n), M = S.addUser('dr_m' + n);
    admin(`insert into public.hochu_admins (user_id) values (${q(M.id)}) on conflict do nothing`);
    admin(`update auth.users set created_at = now() - interval '90 days' where id in (${[A, B, C, E, M].map(x => q(x.id)).join(',')})`);

    if (part('п. 450. Сделка сорвалась — другой продавец')) {
      const w = wish(A, 'Ищу кофемашину'), o1 = offer(B, w, 45000), o2 = offer(C, w, 47000), o3 = offer(E, w, 49000), d1 = pick(A, o1); drain();
      const bs = await enter(browser, A), bp = bs.page;
      await openDeal(bp, d1);
      check('пока сделка идёт, другого продавца не предлагаем', !(await text(bp)).includes('Выбрать другого продавца'));
      step(B, d1, 'cancel', { reason: 'Кофемашину уже продали' });
      if (SHOTS) await looks(browser, A, '450-deal', async p => await openDeal(p, d1) && see(p, /Есть ещё 2 предложения/));
      await bp.evaluate(() => refreshAll()); await openDeal(bp, d1);
      check('окно отменённой сделки: «Есть ещё 2 предложения» и кнопка', await see(bp, /Есть ещё 2 предложения\..*Выбрать другого продавца/), await text(bp));
      await bp.evaluate(id => { closeModal(); showRequest(id); }, w);
      check('на желании — то же', await see(bp, /Сделка отменена Есть ещё 2 предложения/, '.overlay.show #requestOffers .chosen-top-v157'), await text(bp, '.overlay.show #requestOffers'));
      await shot(bp, '450-wish-390');
      await bp.click('.overlay.show [data-action="deal-again"]');
      check('желание открыто снова, предложения на месте, выбирать можно', await until(bp, () => /Активна/.test(document.querySelector('.overlay.show #modal')?.innerText || '') && !document.querySelector('.overlay.show .chosen-top-v157') && !!document.querySelector('.overlay.show #requestOffers [data-offer]')) && admin(`select status from public.requests where id = ${q(w)}`) === 'open', await text(bp));
      await shot(bp, '450-open-390');
      drain();
      /* Продавцы отвечают из уведомления. */
      const cs = await enter(browser, C), cp = cs.page;
      await cp.evaluate(() => openNotifications());
      check('продавцу: вопрос с двумя ответами', await until(cp, () => /Покупатель снова выбирает/.test(document.querySelector('.overlay.show')?.innerText || '') && document.querySelectorAll('.overlay.show [data-action="price-answer"]').length === 2), await text(cp, '.overlay.show'));
      await shot(cp, '450-ask-390');
      await cp.click('.overlay.show [data-action="price-answer"][data-ok="1"]');
      check('«Да» записано, вопрос больше не висит', await until(cp, () => !document.querySelector('.overlay.show [data-action="price-answer"]')) && admin(`select answer from gimmi_market.price_asks where offer_id = ${q(o2)}`) === 't');
      const es = await enter(browser, E, true), ep = es.page;
      await ep.evaluate(() => openNotifications());
      await ep.click('.overlay.show [data-action="price-answer"][data-ok=""]');
      check('«Уже нет» записано', await until(ep, () => !document.querySelector('.overlay.show [data-action="price-answer"]')) && admin(`select answer from gimmi_market.price_asks where offer_id = ${q(o3)}`) === 'f');
      /* Покупатель видит ответы и выбирает второго. */
      await bp.evaluate(async id => { closeModal(); await refreshAll(); tradeOfferMetaV55.clear(); showRequest(id); await hydrateTradeOffersV55(offers.filter(o => o.request_id === id)); }, w);
      await S.showOffer(bp, o3);
      check('покупателю: «уже не в силе», кнопка выбора закрыта', await until(bp, id => { const c = document.querySelector(`.overlay.show .detailed-offer[data-offer-id="${id}"]`); return /уже не в силе/.test(c?.innerText || '') && !!c.querySelector('[data-auction-select]')?.disabled; }, o3), await text(bp));
      await shot(bp, '450-answers-390');
      await S.showOffer(bp, o2);
      check('покупателю: «Продавец подтвердил цену»', await until(bp, id => /Продавец подтвердил цену/.test(document.querySelector(`.overlay.show .detailed-offer[data-offer-id="${id}"]`)?.innerText || ''), o2));
      const d2 = pick(A, o2);
      await bp.evaluate(async id => { closeModal(); await refreshAll(); showRequest(id); }, w);
      check('после нового выбора: «Ты выбрал продавца», прежняя сделка в истории', await see(bp, /Ты выбрал продавца/, '.overlay.show #requestOffers .chosen-top-v157') && admin(`select string_agg(status, ',' order by selected_at) from public.deals where request_id = ${q(w)}`) === 'cancelled,selected');
      check('в окне желания — действующая сделка', await bp.evaluate(([id, d]) => gimmiCore.dealOf(id)?.id === d, [w, d2]));
      await openDeal(bp, d1);
      check('в сорванной сделке второго выбора уже нет', await see(bp, /Продавец уже выбран/), await text(bp));
      check('450: ошибок на страницах нет', !clean(bs, cs, es).length, clean(bs, cs, es));
      await bs.ctx.close(); await cs.ctx.close(); await es.ctx.close();
    }

    if (part('п. 456. Согласованная цена в сделке')) {
      const w = wish(A, 'Ищу ноутбук для учёбы'), o = offer(B, w, 52990), g = (who, action, data) => { calm(); return S.rpc(who, 'hochu_growth_v26', { p_action: action, p_data: data }); };
      g(B, 'discount_create', { offer_id: o, price: 45000 });
      const k = admin(`select id from hochu_growth_private.quotes where offer_id = ${q(o)}`); g(A, 'quote_accept', { quote_id: k }); g(B, 'quote_accept', { quote_id: k }); g(A, 'quote_select', { quote_id: k });
      const d = admin(`select id from public.deals where offer_id = ${q(o)}`), both = /Согласовано 45 000 ₽, было 52 990 ₽/;
      const st = await enter(browser, A), page = st.page;
      await openDeal(page, d);
      check('сделка: «Согласовано 45 000 ₽, было 52 990 ₽»', await see(page, both, '.overlay.show [data-growth-deal-extras]'), await text(page));
      check('передача: то же', await see(page, both, '.overlay.show [data-handover-v55]'), await text(page, '.overlay.show [data-handover-v55]'));
      check('условия: то же, предупреждений о сумме нет', await see(page, both, '.overlay.show [data-deal-terms-v122]') && !/не сходится/.test(await text(page)), await text(page, '.overlay.show [data-deal-terms-v122]'));
      if (SHOTS) await looks(browser, A, '456-price', async p => { await openDeal(p, d); const ok = await see(p, both, '.overlay.show [data-deal-terms-v122]'); await p.evaluate(() => document.querySelector('.overlay.show [data-handover-v55]').scrollIntoView({ block: 'center' })); return ok; });
      force(`update public.deals set offer_price = 52990 where id = ${q(d)}`);
      const ms = await enter(browser, M, true), mp = ms.page;
      await mp.evaluate(() => openCaseQueue());
      check('модератор: список расхождений с двумя суммами', await until(mp, () => { const x = document.querySelector('.overlay.show [data-price-gaps]'); if (x) x.open = true; return /в сделке 52 990 ₽, в чеке 45 000 ₽/.test((x?.innerText || '').replace(/\s+/g, ' ')); }), await text(mp));
      await shot(mp, '456-gaps-1280');
      check('456: ошибок на страницах нет', !clean(st, ms).length, clean(st, ms));
      await st.ctx.close(); await ms.ctx.close();
    }
  } catch (e) { failed++; console.log('FAIL  сценарий прерван — ' + (e.stack || e)); }
  finally { await browser.close(); server.close?.(); }
  console.log(`\ndeal_rules_browser: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
