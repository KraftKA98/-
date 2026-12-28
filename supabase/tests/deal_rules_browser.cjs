// ГИММИ (новый аудит, правила сделки) на закрытом стенде, Chromium:
//  · п. 450: сделка сорвалась — «Есть ещё N предложений», «Выбрать другого продавца», ответы продавцов о цене, новая сделка;
//  · п. 451: «Получил» без отметки продавца, вопрос «Получилось?», возврат в течение часа;
//  · п. 452: карточка «Спор открыт» у обеих сторон, «Вопрос решён, завершить», «Идёт спор» в делах;
//  · п. 457: сделку отменил продавец — претензия до назначенного дня, потом причина; окно отмены без неверных слов;
//  · п. 477: продавец закрыл общение — причина и выход в сделке, строка вместо поля ввода в чате, вопрос тому, кто блокирует;
//  · п. 458: окно удаления называет незаконченное; второй стороне — уведомление, запись в архиве и открытое желание;
//  · п. 456: согласованная скидка — одна сумма в сделке, условиях и передаче, рядом прежняя; список расхождений у модератора.
// Запуск: STAND_DB=<стенд> node supabase/tests/deal_rules_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const D = require('./deal_screen_lib.cjs'); // новый аудит, пп. 460, 481, 482: строки экрана сделки, «Проведи, чтобы завершить», причины отмены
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
      check('желание открыто снова, предложения на месте, выбирать можно', await until(bp, () => /Выбери предложение/.test(document.querySelector('.overlay.show #modal')?.innerText || '') && !document.querySelector('.overlay.show .chosen-top-v157') && !!document.querySelector('.overlay.show #requestOffers [data-offer]')) && admin(`select status from public.requests where id = ${q(w)}`) === 'open', await text(bp));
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

    const stageOf = d => admin(`select f.stage || ':' || x.status from public.deals x join hochu_workspace_private.flow f on f.deal_id = x.id where x.id = ${q(d)}`);
    const yes = () => {}; // новый аудит, п. 481: окна браузера больше нет — завершение подтверждается жестом (D.slide)
    const rated = page => see(page, /Сделка завершена\. Как всё прошло\?/, D.FINISH);
    if (part('п. 451. Покупатель завершает сам')) {
      const x = deal(A, B, 'Ищу лампу', 'agreed'), st = await enter(browser, A), page = st.page; yes(page);
      await openDeal(page, x.d);
      check('условия согласованы: «Получил» доступно сразу, с пояснением', await see(page, /Продавец ещё не отметил передачу.*Получил — завершить сделку/, '.overlay.show .deal-next-v36'), await text(page));
      await page.click('.overlay.show .deal-next-v36 [data-step="received"]'); await D.slide(page, 0.5);
      check('круг отпустили на середине — сделка не завершена (пп. 481, 543)', await until(page, () => document.querySelector('dialog.g-deal-finish .g-slide-knob')?.style.transform === 'translateX(0px)') && stageOf(x.d) === 'agreed:selected', stageOf(x.d));
      await D.slide(page);
      check('сделка завершена, то же окно просит оценку', await rated(page) && stageOf(x.d) === 'completed:completed', [stageOf(x.d), await text(page, D.FINISH)]);
      await D.later(page); await openDeal(page, x.d);
      check('в истории — передачу отметил покупатель; есть возврат', await see(page, /Вернуть в работу/) && await page.evaluate(() => /Передачу отметил покупатель/.test(document.querySelector('.overlay.show .deal-history-v36').textContent)), await text(page));
      await shot(page, '451-done-390');
      await page.click('.overlay.show [data-action="deal-back"]');
      check('возврат: прежний этап, снова «Получил»', await see(page, /Получил — завершить сделку/, '.overlay.show .deal-next-v36') && stageOf(x.d) === 'agreed:selected', stageOf(x.d));
      const sel = await enter(browser, B); await sel.page.evaluate(() => openNotifications());
      check('продавцу: «Покупатель подтвердил получение» и что делать, если это не так', await until(sel.page, () => /Покупатель подтвердил получение.*Спор по сделке/s.test(document.querySelector('.overlay.show')?.textContent || '')), await text(sel.page, '.overlay.show'));
      force(`update public.deals set selected_at = now() - interval '4 days' where id = ${q(x.d)}; update hochu_workspace_private.flow set updated_at = now() - interval '4 days' where deal_id = ${q(x.d)}`);
      admin(`update gimi_journey_private.launch set started_at = now() - interval '90 days'; select gimi_journey_private.remind()`);
      if (SHOTS) await looks(browser, A, '451-ask', async p => await openDeal(p, x.d) && see(p, /Получилось\?.*Ещё жду/, '.overlay.show .deal-next-v36'));
      await page.evaluate(async () => { closeModal(); await refreshAll(); openNotifications(); });
      check('уведомление «Получилось?» ведёт в сделку', await until(page, () => [...document.querySelectorAll('.overlay.show button')].some(b => /Открыть сделку/.test(b.innerText))) && await see(page, /Получилось\?/, '.overlay.show'), await text(page, '.overlay.show'));
      await page.evaluate(() => [...document.querySelectorAll('.overlay.show button')].find(b => /Открыть сделку/.test(b.innerText)).click());
      check('в сделке три ответа', await see(page, /Получилось\?.*Да, получил.*Ещё жду.*Не состоялось/, '.overlay.show .deal-next-v36'), await text(page));
      await page.click('.overlay.show [data-action="deal-wait"]');
      check('«Ещё жду» убирает вопрос', await see(page, /Получил — завершить сделку/, '.overlay.show .deal-next-v36') && !/Получилось\?/.test(await text(page, '.overlay.show .deal-next-v36')) && stageOf(x.d) === 'agreed:selected', await text(page));
      force(`update gimi_journey_private.reminders set answered_at = now() - interval '4 days' where deal_id = ${q(x.d)}`);
      await openDeal(page, x.d); await page.click('.overlay.show [data-action="deal-no"]');
      check('«Не состоялось» открывает отмену с причиной', await see(page, /Почему отменяешь\? Причину увидит продавец/));
      check('451: ошибок на страницах нет', !clean(st, sel).length, clean(st, sel));
      await st.ctx.close(); await sel.ctx.close();
    }

    if (part('п. 452. Карточка «Спор открыт»')) {
      const x = deal(A, B, 'Ищу усилитель', 'shipped');
      calm(); S.rpc(A, 'hochu_growth_v26', { p_action: 'case_open', p_data: { deal_id: x.d, reason: 'Усилитель пришёл с трещиной на корпусе' } });
      const st = await enter(browser, A), page = st.page, sel = await enter(browser, B); yes(page); yes(sel.page);
      const top = p => p.evaluate(() => { const b = document.querySelector('.overlay.show .deal-next-v36'); return b && b.getBoundingClientRect().top < innerHeight / 2 && !document.querySelector('.overlay.show .deal-next-v36 ~ .panel153'); });
      await openDeal(page, x.d);
      check('покупателю: спор вместо обычной карточки, на первом экране', await see(page, /Спор открыт.*Усилитель пришёл с трещиной.*Спор открыт тобой.*Ждём ответ второй стороны.*Ответить в споре.*Вопрос решён, завершить.*Чат/, '.overlay.show .deal-next-v36') && await top(page), await text(page));
      check('«Получил» и «Отменить» не предлагаются', !/Получил — завершить|Отменить сделку/.test(await page.evaluate(() => document.querySelector('.overlay.show #dealFlowPanel').textContent)));
      check('карточка одна: второго блока состояния над спором нет', await page.evaluate(() => !document.querySelector('.overlay.show .deal-state-v121')), await text(page));
      if (SHOTS) await looks(browser, A, '452-case', async p => await openDeal(p, x.d) && see(p, /Спор открыт/, '.overlay.show .deal-next-v36'));
      await openDeal(sel.page, x.d);
      check('продавцу — такая же карточка: нужен его ответ', await see(sel.page, /Спор открыт.*Спор открыл покупатель.*Нужен твой ответ.*Ответить в споре/, '.overlay.show .deal-next-v36') && !/Вопрос решён/.test(await text(sel.page)), await text(sel.page));
      await shot(sel.page, '452-seller-390');
      await sel.page.click('.overlay.show [data-action="deal-case"]');
      check('«Ответить в споре» открывает спор', await see(sel.page, /Спор по сделке.*Усилитель пришёл с трещиной/), await text(sel.page));
      for (const p of [page, sel.page]) {
        await p.evaluate(() => { closeModal(); attentionCacheV138 = null; return gimmiTasks.open(); });
        check('в «Моих делах» — строка спора одна, получение не зовёт', await see(p, /спор/i, '#attentionV53') && await p.evaluate(() => [...document.querySelectorAll('#attentionV53 article')].filter(x => /Ищу усилитель/.test(x.innerText)).length === 1), await text(p, '#attentionV53'));
      }
      await shot(page, '452-tasks-390');
      /* Аудит 116, п. 659: окно спора не пишет «завершить нельзя» тому, кто завершить может. */
      const z = deal(A, B, 'Ищу колонку', 'shipped');
      calm(); S.rpc(A, 'hochu_growth_v26', { p_action: 'case_open', p_data: { deal_id: z.d, reason: 'Колонка хрипит на громкости' } });
      await page.evaluate(() => refreshAll()); await openDeal(page, z.d); await page.click('.overlay.show [data-action="deal-case"]');
      check('659: покупателю в окне спора — «Заверши сделку — спор закроется вместе с ней» и кнопка', await see(page, /Вопрос решён\? Заверши сделку — спор закроется вместе с ней\. Отменить сделку можно после закрытия спора\..*Вопрос решён, завершить.*Мы договорились/) && !/завершить или отменить сделку нельзя/.test(await text(page)), await text(page));
      await shot(page, '659-buyer-390');
      await openDeal(sel.page, z.d); await sel.page.click('.overlay.show [data-action="deal-case"]');
      check('659: продавцу — прежний текст, кнопки завершения нет', await see(sel.page, /Пока спор открыт, завершить или отменить сделку нельзя\..*Мы договорились/) && !(await sel.page.$('.overlay.show [data-action="case-settle"]')), await text(sel.page));
      await page.click('.overlay.show [data-action="case-settle"]'); await D.slide(page);
      check('659: из окна спора — прежнее окно завершения: сделка завершена, спор закрыт', await rated(page) && stageOf(z.d) === 'completed:completed' && admin(`select status from hochu_growth_private.cases where deal_id = ${q(z.d)}`) === 'resolved', stageOf(z.d));
      await D.later(page);
      check('659: под окном — завершённая сделка, а не старый спор', await until(page, () => document.querySelector('.overlay.show #dealFlowPanel')?.dataset.flowStage === 'completed'), await text(page));
      force(`update public.requests set created_at = now() - interval '2 days' where id = ${q(z.w)}`); // дальше по файлу у этого покупателя ещё желания: в сутки — не больше десяти
      await openDeal(page, x.d); await page.click('.overlay.show .deal-next-v36 [data-step="settle"]'); await D.slide(page);
      check('«Вопрос решён, завершить» закрывает спор и сделку', await rated(page) && stageOf(x.d) === 'completed:completed' && admin(`select status from hochu_growth_private.cases where deal_id = ${q(x.d)}`) === 'resolved', [stageOf(x.d), await text(page)]);
      const y = deal(A, B, 'Ищу проигрыватель', 'shipped');
      calm(); S.rpc(B, 'hochu_growth_v26', { p_action: 'case_open', p_data: { deal_id: y.d, reason: 'Покупатель не отвечает и не платит' } });
      await D.later(page); await page.evaluate(() => refreshAll()); await openDeal(page, y.d);
      check('спор продавца: покупателю — спор и обычное «Получил»', await see(page, /Спор открыт.*Спор открыл продавец.*Нужен твой ответ.*Получил — завершить сделку/, '.overlay.show .deal-next-v36'), await text(page));
      await page.click('.overlay.show [data-action="deal-case"]');
      check('659: спор открыл продавец — текст покупателю прежний', await see(page, /Спор открыл продавец\. Завершить сделку и поставить оценку ты можешь как обычно; отменить — после закрытия спора\..*Мы договорились/) && !(await page.$('.overlay.show [data-action="case-settle"]')), await text(page));
      await openDeal(page, y.d);
      await page.click('.overlay.show .deal-next-v36 [data-step="received"]'); await D.slide(page);
      check('завершает как обычно, спор остаётся у модератора', await until(page, () => true) && await rated(page) && stageOf(y.d) === 'completed:completed' && admin(`select status from hochu_growth_private.cases where deal_id = ${q(y.d)}`) === 'open', stageOf(y.d));
      check('452: ошибок на страницах нет', !clean(st, sel).length, clean(st, sel));
      await st.ctx.close(); await sel.ctx.close();
    }

    if (part('п. 457. Претензия после отмены')) {
      const x = deal(A, B, 'Ищу кофемолку', 'agreed'), sel = await enter(browser, B); yes(sel.page);
      await openDeal(sel.page, x.d);
      await D.rows(sel.page, 'trouble');
      await sel.page.click('.overlay.show [data-deal-row="trouble"] [data-action="deal-no"]');
      check('окно отмены: про возможный отзыв и претензию, без «оставить отзыв нельзя»', await see(sel.page, /ещё 14 дней сможет открыть претензию.*оставить отзыв о несостоявшейся сделке/) && !/оставить отзыв нельзя/.test(await text(sel.page)), await text(sel.page));
      await D.cancel(sel.page, 'Другое', 'Уже продали другому');
      check('продавец отменил', await see(sel.page, /Сделка отменена/) && stageOf(x.d) === 'cancelled:cancelled');
      const st = await enter(browser, A), page = st.page, day = admin(`select gimmi_market.day_text(now() + interval '14 days')`);
      await openDeal(page, x.d);
      check('покупателю: кто отменил и до какого дня открыть претензию', await see(page, new RegExp('Сделку отменил продавец\\. Если ты уже заплатил — открой претензию до ' + day), '.overlay.show .deal-next-v36'), await text(page));
      if (SHOTS) await looks(browser, A, '457-claim', async p => await openDeal(p, x.d) && see(p, /открой претензию до/, '.overlay.show .deal-next-v36'));
      await sel.page.evaluate(id => openDealProtection(id), x.d);
      check('продавцу в окне спора — почему открыть нельзя', await see(sel.page, /Сделка отменена тобой\. Открыть спор может только вторая сторона/), await text(sel.page));
      await page.click('.overlay.show .deal-next-v36 [data-action="deal-case"]'); await see(page, /Передать на разбор/);
      await page.fill('.overlay.show textarea[name=note]', 'Чек о переводе 4 680 рублей'); await page.click('.overlay.show form[data-on-submit^="addDealEvidence"] [type=submit]');
      check('чек принят', await see(page, /Чек о переводе 4 680 рублей/) && admin(`select count(*) from hochu_growth_private.evidence where deal_id = ${q(x.d)}`) === '1', await text(page));
      await page.fill('.overlay.show textarea[name=reason]', 'Оплата переведена, а сделку отменили'); await page.click('.overlay.show form[data-on-submit*="case_open"] [type=submit]');
      check('претензия открыта, про «завершить или отменить» не говорим', await see(page, /Претензия открыта/) && await see(page, /Мы договорились/) && !/завершить или отменить/.test(await text(page)), await text(page));
      await openDeal(page, x.d);
      check('в сделке — «Спор открыт»', await see(page, /Спор открыт.*Оплата переведена/, '.overlay.show .deal-next-v36'), await text(page));
      const y = deal(A, B, 'Ищу чайник', 'agreed'); step(B, y.d, 'cancel', { reason: 'Уже продали другому' });
      force(`update hochu_workspace_private.events set created_at = now() - interval '15 days' where deal_id = ${q(y.d)} and stage = 'cancelled'`);
      await openDeal(page, y.d);
      check('на 15-й день: причина и день вместо кнопки', await see(page, /Срок обращения истёк .* после отмены сделки на него было 14 дней/, '.overlay.show .deal-next-v36') && !await page.$('.overlay.show .deal-next-v36 [data-action="deal-case"]'), await text(page));
      await page.evaluate(id => openDealProtection(id), y.d);
      check('в окне спора — та же причина', await see(page, /Срок обращения истёк/), await text(page));
      check('457: ошибок на страницах нет', !clean(st, sel).length, clean(st, sel));
      await st.ctx.close(); await sel.ctx.close();
    }

    if (part('п. 477. Общение закрыто посреди сделки')) {
      const x = deal(A, B, 'Ищу плед', 'agreed'); calm(); S.runAs(A, `insert into public.messages (offer_id, sender_id, body) values (${q(x.o)}, ${q(A.id)}, 'Когда сможешь отправить?')`);
      const sel = await enter(browser, B), sp = sel.page; yes(sp);
      /* Продавец блокирует из переписки: вопрос о сделке с суммой, «Оставить». */
      await sp.evaluate(id => openChat(id), x.o); await until(sp, () => !!document.querySelector('#modal .chat-composer'));
      await sp.evaluate(id => toggleContactBlock(id, document.querySelector('#modal button')), A.id);
      check('тому, кто блокирует: вопрос о сделке с суммой', await see(sp, /У тебя с этим человеком сделка на 4 680 ₽\. Отменить её\?/, 'dialog.g-ask'), await text(sp, 'dialog.g-ask'));
      await shot(sp, '477-question-390');
      /* Вопрос — о каждой идущей сделке с этим человеком (в полном прогоне есть сделки прежних частей). */
      do { await sp.click('dialog.g-ask button[value="cancel"]'); } while (await until(sp, () => !!document.querySelector('dialog.g-ask[open]'), null, 2500));
      check('«Оставить» — сделка идёт', stageOf(x.d) === 'agreed:selected');
      const st = await enter(browser, A), page = st.page; yes(page);
      const bad = []; page.on('response', r => { if (r.status() >= 400) bad.push(r.url() + ' ' + r.status()); });
      await openDeal(page, x.d);
      check('покупателю: причина, отмена, помощь — первой карточкой', await see(page, /Общение закрыто.*Продавец закрыл общение\. Написать и согласовать дату уже нельзя\..*Отменить сделку.*Нужна помощь/, '.overlay.show .deal-next-v36') && await page.evaluate(() => { const k = document.querySelector('.overlay.show #dealFlowPanel').children, b = k[1].getBoundingClientRect(); return k[0].classList.contains('g-deal-thing') && k[1].classList.contains('deal-next-v36') && b.top < innerHeight / 2; }), await text(page));
      await S.settle(page, 2500, 300);
      check('ошибок загрузки нет, дату и «готовит заказ» не показываем', !/Не удалось|недоступн/.test(await text(page)) && await page.evaluate(() => ![...document.querySelectorAll('.overlay.show [data-action="deal-date"], .overlay.show [data-action="deal-date-ok"]')].some(b => b.offsetParent) && !document.querySelector('.overlay.show .deal-state-v121')) && !bad.length, [await text(page), bad]);
      if (SHOTS) await looks(browser, A, '477-deal', async p => await openDeal(p, x.d) && see(p, /Продавец закрыл общение/, '.overlay.show .deal-next-v36'));
      await page.click('.overlay.show [data-action="deal-help"]');
      check('«Нужна помощь» открывает обращение по сделке', await until(page, () => !!document.querySelector('#modal [data-help-form-v123] form')), await text(page));
      await page.evaluate(id => openChat(id), x.o);
      check('в чате: строка вместо поля ввода, сообщения на месте, ответить и назначить дату не предлагаем', await see(page, /Когда сможешь отправить\?.*Продавец закрыл общение\. Переписку можно читать, написать нельзя\./) && await page.evaluate(() => { const f = document.querySelector('#modal .chat-composer'); return !f.offsetParent && !document.querySelector('#modal .chat-chips-v157') && ![...document.querySelectorAll('#modal .message-actions-v54, #modal [data-on-click^="openDealScheduleV32("]')].some(b => b.offsetParent); }), await text(page));
      if (SHOTS) await looks(browser, A, '477-chat', async p => { await p.evaluate(id => openChat(id), x.o); return see(p, /Продавец закрыл общение/); });
      await openDeal(sp, x.d);
      check('тому, кто закрыл: можно снять блокировку', await see(sp, /Общение закрыто тобой.*Снять блокировку/, '.overlay.show .deal-next-v36'), await text(sp));
      await sp.click('.overlay.show [data-action="deal-unblock"]');
      check('блокировка снята — сделка продолжается', await see(sp, /Готов к передаче/, '.overlay.show .deal-next-v36'), await text(sp));
      await openDeal(page, x.d);
      check('у покупателя сделка снова обычная', await see(page, /Получил — завершить сделку/, '.overlay.show .deal-next-v36'), await text(page));
      calm(); S.rpc(B, 'hochu_workspace_v25', { p_action: 'block_set', p_data: { user_id: A.id, blocked: true } });
      await openDeal(page, x.d); await page.click('.overlay.show [data-action="deal-no"]');
      await D.cancel(page, 'Продавец не отвечает');
      check('отмена работает, можно выбрать другого', await see(page, /Сделка отменена.*(Открыть желание|Выбрать другого)/) && stageOf(x.d) === 'cancelled:cancelled', await text(page));
      calm(); S.rpc(B, 'hochu_workspace_v25', { p_action: 'block_set', p_data: { user_id: A.id, blocked: false } });
      check('477: ошибок на страницах нет', !clean(st, sel).length, clean(st, sel));
      await st.ctx.close(); await sel.ctx.close();
    }

    if (part('п. 456. Согласованная цена в сделке')) {
      const w = wish(A, 'Ищу ноутбук для учёбы'), o = offer(B, w, 52990), g = (who, action, data) => { calm(); return S.rpc(who, 'hochu_growth_v26', { p_action: action, p_data: data }); };
      g(B, 'discount_create', { offer_id: o, price: 45000 });
      const k = admin(`select id from hochu_growth_private.quotes where offer_id = ${q(o)}`); g(A, 'quote_accept', { quote_id: k }); g(B, 'quote_accept', { quote_id: k }); g(A, 'quote_select', { quote_id: k });
      const d = admin(`select id from public.deals where offer_id = ${q(o)}`), both = /Согласовано 45 000 ₽, было 52 990 ₽/;
      const st = await enter(browser, A), page = st.page;
      await openDeal(page, d);
      check('сделка: «Согласовано 45 000 ₽, было 52 990 ₽»', await see(page, both, '.overlay.show .g-deal-thing .g-deal-price'), await text(page)); await D.rows(page);
      check('передача: то же', await see(page, both, '.overlay.show [data-handover-v55]'), await text(page, '.overlay.show [data-handover-v55]'));
      check('условия: то же, предупреждений о сумме нет', await see(page, both, '.overlay.show [data-deal-terms-v122]') && !/не сходится/.test(await text(page)), await text(page, '.overlay.show [data-deal-terms-v122]'));
      if (SHOTS) await looks(browser, A, '456-price', async p => { await openDeal(p, d); await D.rows(p); const ok = await see(p, both, '.overlay.show [data-deal-terms-v122]'); await p.evaluate(() => document.querySelector('.overlay.show [data-handover-v55]').scrollIntoView({ block: 'center' })); return ok; });
      force(`update public.deals set offer_price = 52990 where id = ${q(d)}`);
      const ms = await enter(browser, M, true), mp = ms.page;
      await mp.evaluate(() => openCaseQueue());
      check('модератор: список расхождений с двумя суммами', await until(mp, () => { const x = document.querySelector('.overlay.show [data-price-gaps]'); if (x) x.open = true; return /в сделке 52 990 ₽, в чеке 45 000 ₽/.test((x?.innerText || '').replace(/\s+/g, ' ')); }), await text(mp));
      await shot(mp, '456-gaps-1280');
      check('456: ошибок на страницах нет', !clean(st, ms).length, clean(st, ms));
      await st.ctx.close(); await ms.ctx.close();
    }

    /* Последняя часть: второй участник здесь стирается. */
    if (part('п. 458. Участник удалил аккаунт')) {
      const x = deal(A, B, 'Ищу мольберт', 'agreed'), y = deal(A, B, 'Ищу телескоп', 'shipped');
      calm(); S.rpc(A, 'hochu_growth_v26', { p_action: 'case_open', p_data: { deal_id: y.d, reason: 'Перевёл предоплату, продавец не отвечает' } });
      const st = await enter(browser, B), page = st.page; yes(page);
      await page.evaluate(() => openAccountDeletionV31());
      check('перед удалением: сколько не закончено и кнопки', await see(page, /незаконченн\S+ сдел\S+ и \d+ открыт\S+ спор.*Ищу телескоп.*Открыть спор.*Ищу мольберт · 4 680 ₽.*Завершить.*Отменить/), await text(page));
      check('удалить можно и так: форма на месте', await page.evaluate(() => !!document.querySelector('#modal form [type=submit]:not([disabled])') && document.querySelectorAll('#modal [data-leaving]').length === 1));
      if (SHOTS) await looks(browser, B, '458-leaving', async p => { await p.evaluate(() => openAccountDeletionV31()); return see(p, /открыт\S+ спор/); });
      await page.click('#modal [data-leaving] [data-action="deal-no"]');
      check('«Отменить» открывает отмену сделки', await until(page, () => !!document.querySelector('.overlay.show #dealCancelForm')), await text(page));
      await page.evaluate(() => openAccountDeletionV31()); await see(page, /открыт\S+ спор/);
      await page.click('#modal [data-leaving] [data-action="deal-open"]');
      check('«Завершить» открывает сделку', await until(page, () => !!document.querySelector('.overlay.show #dealFlowPanel .deal-next-v36')), await text(page));
      await st.ctx.close();
      /* Удаление теми же шагами, что у серверной функции. */
      admin(`do $$ declare j uuid; begin
        j := (hochu_deletion_private.worker('begin', jsonb_build_object('user_id', ${q(B.id)}, 'token', repeat('a', 64)))->>'id')::uuid;
        perform hochu_deletion_private.worker('prepare', jsonb_build_object('id', j));
        delete from hochu_deletion_private.files where job_id = j;
        perform hochu_deletion_private.worker('purge', jsonb_build_object('id', j)); end $$`);
      const buy = await enter(browser, A), bp = buy.page; yes(bp);
      await bp.evaluate(() => openNotifications());
      await until(bp, () => !!document.querySelector('#noticePanelV36 details')); await bp.evaluate(() => document.querySelectorAll('#noticePanelV36 details').forEach(d => { d.open = true; }));
      check('покупателю: уведомление с причиной и что делать', await see(bp, /Продавец удалил аккаунт.*Ищу мольберт.*на 4 680 ₽ закрыта\. Если ты уже заплатил — напиши в поддержку\. Желание снова открыто/), await text(bp));
      await bp.click('.overlay.show [data-action="departed-archive"]');
      check('в архиве: что, сумма, дата и поддержка', await see(bp, /Мои покупки.*Ищу мольберт.*4 680 ₽.*Закрыта \d\d\.\d\d\.\d{4}.*Вторая сторона удалила аккаунт.*Написать в поддержку/) && /Спор передан в поддержку: обращение №\d+/.test(await text(bp)), await text(bp));
      if (SHOTS) await looks(browser, A, '458-archive', async p => { await p.evaluate(() => openDealArchive('buyer', 0)); return see(p, /Вторая сторона удалила/); });
      await bp.evaluate(() => [...document.querySelectorAll('#modal [data-action="departed-help"]')].find(b => /обращения/.test(b.textContent)).click());
      check('обращение по спору — в поддержке', await see(bp, /Спор по сделке: вторая сторона удалила аккаунт/), await text(bp));
      await bp.evaluate(id => showRequest(id), x.w);
      check('желание снова открыто', await until(bp, () => !!document.querySelector('#requestOffers')) && admin(`select status from public.requests where id = ${q(x.w)}`) === 'open', await text(bp));
      check('458: ошибок на страницах нет', !clean(st, buy).length, clean(st, buy));
      await buy.ctx.close();
    }
  } catch (e) { failed++; console.log('FAIL  сценарий прерван — ' + (e.stack || e)); }
  finally { await browser.close(); server.close?.(); }
  console.log(`\ndeal_rules_browser: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
