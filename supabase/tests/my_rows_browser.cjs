// ГИММИ (аудит 164.3.115, пп. 653, 663, 689, 686, 666, 646, 655; аудит 119, пп. 810, 814, 815, 822, 827, 828, 832, 834) на закрытом стенде, Chromium: «Мои дела» строками и свои предложения.
//   STAND_DB=<стенд> STAND_PORT=… PORT=… node supabase/tests/my_rows_browser.cjs [папка для снимков]     ONLY=653 — один раздел
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 8767), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '', ONLY = process.env.ONLY || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const LIST = '#activityContent', PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const text = (page, sel) => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' '), sel);
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 15000 }).then(() => true, () => false);
const see = (page, re, sel) => until(page, ([s, r]) => new RegExp(r).test((document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ')), [sel, re.source]);
const shot = async (page, name, fullPage) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage }); } };
const enter = async (browser, who, context = PHONE) => {
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context }), page = await st.open(''); page.setDefaultTimeout(15000);
  await page.waitForFunction(() => typeof user !== 'undefined' && !!user && typeof window.gimmiOffers === 'object' && refreshV164.own() && gimiStatesV121.loaded());
  return { ...st, page };
};
const wish = (who, title, more = {}) => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, ${q(more.description || 'Описание')}, ${q(more.category || 'Спорт')}, 'Тюмень', ${more.budget || 20000}) returning id`); };
const offer = (who, id, price = 9000, description = 'Хороший вариант, отдам завтра') => { calm(); return S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(id)}, ${q(who.id)}, ${price}, ${q(description)}) returning id`); };

/* Сделка: выбрана, при желании закрыта; days — сколько дней назад выбрали и закрыли. */
const TERMS = 'Новый, гарантия год, самовывоз';
const deal = (buyer, seller, title, { price = 9000, status = 'selected', picked = 0, closed = 0 } = {}) => {
  const w = wish(buyer, title), o = offer(seller, w, price, TERMS); calm();
  S.runAs(buyer, `select public.stand_select_offer(${q(o)}::uuid, ${price}, ${q(TERMS)})`);
  const d = admin(`select id from public.deals where request_id = ${q(w)}`), at = days => `now() - interval '${days} days'`;
  if (status !== 'selected') admin(`set session_replication_role = replica; update public.deals set status = ${q(status)}, selected_at = ${at(picked)}, completed_at = ${status === 'completed' ? at(closed) : 'null'} where id = ${q(d)};
    update hochu_workspace_private.flow set stage = ${q(status)}, updated_at = ${at(closed)} where deal_id = ${q(d)}; insert into hochu_workspace_private.events (deal_id, actor_id, stage, note, created_at) values (${q(d)}, ${q(buyer.id)}, ${q(status)}, '', ${at(closed)}); set session_replication_role = origin`);
  return d;
};
const mine = (page, tab) => page.evaluate(tab => { navigate('activity'); if (tab) setActivityV34(tab); }, tab);
const noNps = (...who) => admin(`insert into gimmi_v156_private.nps (user_id, role) values ${who.map(u => `(${q(u.id)}, 'buyer')`).join(', ')}`);

const parts = {
  async 653(browser, n) {
    const A = S.addUser('mr_a' + n), [B, C, D] = ['b', 'c', 'd'].map(x => S.addUser('mr_' + x + n));
    const one = wish(A, 'Велосипед складной'), three = wish(A, 'Лыжи беговые'), solo = offer(B, one), list = [B, C, D].map((x, i) => offer(x, three, 5000 + i * 1000));
    const { page: p, pageErrors, ctx } = await enter(browser, A), STEP = '#modal aside.next-step-v58', HEAD = '#modal .g-room-bar h2';
    const refuse = async id => { await p.evaluate(id => openOfferFeedbackV55(id), id); await p.click('.overlay.show form [type=submit]'); };
    await p.evaluate(id => showRequest(id), one);
    check('до отказа — «Выбери предложение» и «+1 новое»', await see(p, /Выбери предложение/, STEP) && await see(p, /^Предложения · 1$/, HEAD) && await see(p, /\+1 новое/, '.g-room-hint'), await text(p, STEP));
    await refuse(solo);
    check('отклонил единственное — «Ждём новых предложений · Шаг продавцов»', await see(p, /^Ждём новых предложений Шаг продавцов/, STEP) && !/Выбери|Смотреть/.test(await text(p, STEP)), await text(p, STEP));
    check('внизу — «Поделиться желанием»', await see(p, /Поделиться желанием/, '[data-share-bottom-v141]'));
    check('у предложения — «Ты отклонил» и «Вернуть», без «Недоступно» и «+1 новое»', await see(p, /Ты отклонил Вернуть$/, '.g-room-rows') && await see(p, /^Ты отклонил все предложения$/, '.g-room-hint'), [await text(p, '.g-room-rows'), await text(p, '.g-room-hint')]);
    await shot(p, '653-one');
    await p.evaluate(id => showRequest(id), three);
    await see(p, /^Предложения · 3$/, HEAD);
    await refuse(list[0]);
    check('отклонил одно из трёх — в заголовке «2»', await see(p, /Выбери предложение/, STEP) && await see(p, /^Предложения · 2$/, HEAD), await text(p, STEP));
    check('и в счётчике списка', await see(p, /^отклонено 1/, '.g-room-hint'), await text(p, '.g-room-hint'));
    await p.click('.g-room-row.is-off');
    check('в листе — «Вернуть», а «Выбрать» нет', await until(p, () => !!document.querySelector('.g-room-off .g-room-back') && !document.querySelector('.g-room-pick')));
    /* Лист выезжает снизу. Нажатие до остановки Playwright повторяет с прокруткой к кнопке и сам уводит ленту на соседнее предложение; человек так не может. */
    await p.waitForFunction(() => document.querySelector('.g-room-sheet').getAnimations().every(a => a.playState === 'finished'));
    await p.click('.g-room-off .g-room-back');
    check('вернул — снова три, «Выбрать» на месте', await see(p, /^Предложения · 3$/, HEAD) && !/отклонено/.test(await text(p, '.g-room-hint')) && await until(p, () => !!document.querySelector('.g-room-pick')), await text(p, STEP));
    check('на сервере отказа по нему больше нет', admin(`select count(*) from hochu_trade_private.feedback where offer_id = ${q(list[0])} and active`) === '0');
    /* Новый вход: отметки об отказе приходят сами, желание не зовёт выбирать до открытия окна. */
    await p.reload(); await p.waitForFunction(() => typeof user !== 'undefined' && !!user && refreshV164.own());
    check('после перезагрузки статус тот же, окно не открывали', await until(p, id => gimiStatesV121.wish(requests.find(r => r.id === id))?.label === 'Ждём новых предложений', one), await p.evaluate(id => gimiStatesV121.wish(requests.find(r => r.id === id)), one));
    check('покупатель: без ошибок страницы', !pageErrors.length, pageErrors);
    await ctx.close();
    const s = await enter(browser, B), w = s.page;
    await w.evaluate(() => { navigate('activity'); setActivityV34('offers'); });
    check('у продавца — группа «Отклонены» внизу, с причиной', await see(w, /Ждём покупателя · 1 .*Отклонены · 1 Велосипед складной Покупатель отклонил: не подошла цена/, LIST), await text(w, LIST));
    await shot(w, '653-seller', true);
    check('продавец: без ошибок страницы', !s.pageErrors.length, s.pageErrors);
    await s.ctx.close();
  },

  /* Аудит 119: торги в «Моих делах» — теми же словами, что на странице желания. */
  async 810(browser, n) {
    const A = S.addUser('au_a' + n), B = S.addUser('au_b' + n), trade = id => S.rpc(A, 'hochu_auction_start_v244', { p_request_id: id, p_hours: 24, p_min_step: 500 });
    const tv = wish(A, 'Телевизор большой', { budget: 50000 }), printer = wish(A, 'Принтер лазерный'), plain = wish(A, 'Самокат');
    trade(tv); trade(printer); offer(B, tv, 45000); offer(B, plain);
    admin(`set session_replication_role = replica; update hochu_auction_private.auctions set starts_at = now() - interval '25 hours', ends_at = now() - interval '1 hour' where request_id = ${q(printer)}`);
    const { page: p, pageErrors, ctx } = await enter(browser, A);
    await p.evaluate(() => { window.seen810 = []; const list = document.getElementById('activityContent'); new MutationObserver(() => window.seen810.push(list.innerText.replace(/\s+/g, ' '))).observe(list, { childList: true, subtree: true }); });
    await mine(p);
    const WANT = /^Твой шаг · 2 (?=.*Принтер лазерный Торги завершены · создать такое же)(?=.*Самокат Выбери предложение).*Ждём продавцов · 1 Телевизор большой Идут торги лучшая цена 45 000 ₽ · до завтра, [\d:]+/;
    check('п. 810: «Идут торги» — ждём, «Торги завершены · создать такое же» — твой шаг, число — без торгов', await see(p, WANT, LIST), await text(p, LIST));
    check('п. 810: сразу верно — «Выбери предложение» у торгов не мелькало', await p.evaluate(() => !window.seen810.some(x => /Телевизор большой Выбери|Принтер лазерный Ждём/.test(x))), await p.evaluate(() => window.seen810));
    await shot(p, '810');
    for (const [id, re] of [[tv, /Идут торги/], [printer, /Торги завершены.*Создать такое же/]]) {
      await p.evaluate(id => showRequest(id), id);
      check('п. 810: страница желания говорит то же — ' + re.source, await see(p, re, '#modal aside.next-step-v58'), await text(p, '#modal aside.next-step-v58'));
      await p.evaluate(() => closeModal());
    }
    check('п. 810: без ошибок страницы', !pageErrors.length, pageErrors);
    await ctx.close();
  },

  async 828(browser, n) {
    const A = S.addUser('ap_a' + n), [B, C] = ['b', 'c'].map(x => S.addUser('ap_' + x + n)), w = wish(A, 'Ноутбук рабочий', { budget: 50000 });
    S.rpc(A, 'hochu_auction_start_v244', { p_request_id: w, p_hours: 24, p_min_step: 500 });
    const mineOne = offer(B, w, 45000); offer(C, w, 42000); offer(B, wish(A, 'Гантели'));
    const { page: p, pageErrors, ctx } = await enter(browser, B); await mine(p, 'offers');
    check('п. 828: перебили — «Твой шаг», цена и срок', await see(p, /^Твой шаг · 1 Ноутбук рабочий Цену перебили: 42 000 ₽ · до завтра, [\d:]+ 45 000 ₽ Ждём покупателя · 1 Гантели/, LIST), await text(p, LIST));
    await shot(p, '828-low');
    await p.evaluate(id => showRequest(id), w);
    const lower = S.wishActionCandidates('aside.next-step-v58 [data-state-action-v121^="lower:"]').join(', ');
    check('п. 828: на странице желания — те же слова и «Снизить цену»', await until(p, lower => {
      const state = document.querySelector('#modal aside.next-step-v58')?.innerText || '';
      const actions = [...document.querySelectorAll(lower)].filter(b => !b.hidden && !!b.offsetParent);
      return /Цену перебили/.test(state) && actions.length === 1 && actions[0].innerText.trim() === 'Снизить цену';
    }, lower), [await text(p, '#modal aside.next-step-v58'), await p.locator(S.wishAction('aside.next-step-v58 [data-state-action-v121^="lower:"]')).allTextContents()]);
    await p.evaluate(() => closeModal());
    S.rpc(B, 'hochu_auction_lower_v244', { p_offer_id: mineOne, p_price: 41000, p_expected_price: 45000 });
    await p.focus(`#activityContent [data-offer="${mineOne}"]`);
    check('п. 828: снизил — строка сама ушла в «Ждём покупателя»', await p.waitForFunction(() => /^Ждём покупателя · 2 .*Ноутбук рабочий Твоя цена лучшая · торги до завтра, [\d:]+ 41 000 ₽/.test(document.getElementById('activityContent').innerText.replace(/\s+/g, ' ')), null, { timeout: 35000 }).then(() => true, () => false), await text(p, LIST));
    check('п. 828: фокус остался на той же строке', await p.evaluate(id => document.activeElement.dataset.offer === id, mineOne));
    await shot(p, '828-best');
    admin(`set session_replication_role = replica; update hochu_auction_private.auctions set starts_at = now() - interval '25 hours', ends_at = now() - interval '1 hour' where request_id = ${q(w)}`);
    await p.reload(); await p.waitForFunction(() => typeof user !== 'undefined' && !!user && refreshV164.own()); await mine(p, 'offers');
    check('п. 828: торги кончились — «покупатель выбирает»', await see(p, /^Ждём покупателя · 2 .*Ноутбук рабочий Торги завершены · покупатель выбирает/, LIST), await text(p, LIST));
    check('п. 828: без ошибок страницы', !pageErrors.length, pageErrors);
    await ctx.close();
  },

  /* Аудит 119, п. 815: скрытое модератором желание остаётся в работе, пока его можно исправить. */
  async 815(browser, n) {
    const A = S.addUser('fx_a' + n), M = S.addUser('fx_m' + n, { moderator: true }), w = wish(A, 'Кресло-качалка');
    const judge = hide => admin(`select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: M.id, role: 'authenticated' }))}, false); select gimmi_moderation.apply('request', ${q(w)}, ${hide}, ${hide ? "'forbidden', 'Животное как подарок размещать нельзя'" : 'null, null'})`);
    judge(true);
    const { page: p, pageErrors, ctx } = await enter(browser, A);
    const again = async () => { await p.reload(); await p.waitForFunction(() => typeof user !== 'undefined' && !!user && refreshV164.own() && gimiStatesV121.loaded()); await mine(p); };
    await mine(p);
    check('п. 815: «Желания 1», «Твой шаг», «Нужно исправить»', await see(p, /^Твой шаг · 1 Кресло-качалка Нужно исправить Отклонено модератором/, LIST) && await until(p, () => document.querySelector('#tabRequests .tab-count-v56')?.textContent === '1'), await text(p, LIST));
    check('п. 815: и в «Нужно сделать»', await see(p, /^Нужно сделать 1$/, '#attentionV53') && await text(p, '#tasksNavV164') === '1', await text(p, '#attentionV53'));
    await p.click('#attentionV53 [data-action="tasks-unfold"]');
    check('п. 815: дело называет желание', await see(p, /Желание скрыто — исправь или возрази Кресло-качалка Открыть/, '#attentionV53'), await text(p, '#attentionV53'));
    await shot(p, '815-fix');
    await p.click('#attentionV53 [data-action="task-answer"]');
    check('п. 815: открывает желание с «Исправить» и возражением', await see(p, /Исправить и отправить снова.*Не согласен с решением/, '#modal'), await text(p, '#modal'));
    await p.click('#modal .safety-appeal-box-v151 > summary'); await p.fill('#modal .safety-appeal-v151 textarea', 'Это кресло, а не животное, посмотри ещё раз');
    await p.click('#modal .safety-appeal-v151 [type=submit]');
    await until(p, id => gimmiSafetyV151.waits(id) === 'review', w); await p.evaluate(() => closeModal());
    check('п. 815: возразил — «Ждём модератора», дела нет', await see(p, /^Ждём модератора · 1 Кресло-качалка Обжалование на рассмотрении/, LIST) && await until(p, () => document.getElementById('attentionV53')?.hidden), [await text(p, LIST), await text(p, '#attentionV53')]);
    await shot(p, '815-review');
    judge(false); await again();
    check('п. 815: вернули — «Ждём продавцов»', await see(p, /^Ждём продавцов · 1 Кресло-качалка Ждём предложений/, LIST), await text(p, LIST));
    judge(true); admin(`set session_replication_role = replica; update gimmi_v151_safety.queue set updated_at = now() - interval '31 days' where request_id = ${q(w)}`); await again();
    check('п. 815: 30 дней без ответа — в архив, дела нет', await see(p, /Нет желаний в работе/, LIST) && await until(p, () => document.getElementById('attentionV53')?.hidden !== false), await text(p, LIST));
    await p.evaluate(() => setArchiveV34(true));
    check('п. 815: в архиве — прежняя подпись', await see(p, /Кресло-качалка Скрыто модератором Отклонено модератором/, LIST), await text(p, LIST));
    check('п. 815: без ошибок страницы', !pageErrors.length, pageErrors);
    await ctx.close();
  },

  /* Аудит 119, п. 814: покупатель удалил желание — у продавца нет дела «Новое сообщение», а прежнее, без предмета, гаснет нажатием. */
  async 814(browser, n) {
    const A = S.addUser('gn_a' + n), B = S.addUser('gn_b' + n), w = wish(A, 'Кофеварка капельная'), o = offer(B, w);
    calm(); S.runAs(A, `insert into public.messages (offer_id, sender_id, body) values (${q(o)}, ${q(A.id)}, 'Ещё есть?') returning id`);
    S.runAs(A, `select public.gimmi_wish_delete(${q(w)}::uuid, true)`); admin('select gimmi_outbox.drain()');
    for (const context of [PHONE, { viewport: { width: 1366, height: 800 } }]) {
      const size = context === PHONE ? '390' : '1366', { page: p, pageErrors, ctx } = await enter(browser, B, context); await mine(p);
      await until(p, () => gimmiTasks.count() === 0 && document.getElementById('attentionV53'));
      check(`п. 814, ${size}: в «Нужно сделать» ничего нет`, await until(p, () => document.getElementById('attentionV53')?.hidden && document.getElementById('tasksNavV164').hidden), await text(p, '#attentionV53'));
      await p.evaluate(() => openNotifications());
      check(`п. 814, ${size}: в колокольчике — «Уже неактуально» без кнопки, «Желание удалено» на месте`, await see(p, /Новое сообщение.*Уже неактуально/, '#noticePanelV36') && /Желание удалено/.test(await text(p, '#noticePanelV36')) && !/Ждёт твоего ответа/.test(await text(p, '#noticePanelV36')), await text(p, '#noticePanelV36'));
      await shot(p, '814-' + size);
      await p.evaluate(() => closeModal());
      /* запись, оставшаяся от прежней базы */
      admin(`set session_replication_role = replica; insert into public.notifications (recipient_id, title, body, subject) values (${q(B.id)}, 'Новое сообщение', 'Ответ ждёт в чате', 'Утюг дорожный')`);
      await p.evaluate(() => loadNotifications().then(() => gimmiTasks.recount()));
      await p.click('#attentionV53 [data-action="tasks-unfold"]');
      await p.click('#attentionV53 [data-action="task-open"]');
      check(`п. 814, ${size}: нажал на прежнее дело — «Желание удалено», дело погашено`, await until(p, () => /Желание удалено/.test(document.getElementById('toast')?.textContent) && gimmiTasks.count() === 0) && admin(`select count(*) from public.notifications where recipient_id = ${q(B.id)} and subject = 'Утюг дорожный' and read_at is null`) === '0', await text(p, '#toast'));
      check(`п. 814, ${size}: без ошибок страницы`, !pageErrors.length, pageErrors);
      await ctx.close();
      admin(`delete from public.notifications where recipient_id = ${q(B.id)} and subject = 'Утюг дорожный'`);
    }
  },

  /* Аудит 119, п. 832: модератор скрыл желание — предложение уходит в «Архив» с названием, связаться нельзя; вернул — снова в работе. */
  async 832(browser, n) {
    const A = S.addUser('mh_a' + n), B = S.addUser('mh_b' + n), M = S.addUser('mh_m' + n, { moderator: true }), w = wish(A, 'Кресло-качалка плетёное'), o = offer(B, w);
    const judge = hide => admin(`select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: M.id, role: 'authenticated' }))}, false); select gimmi_moderation.apply('request', ${q(w)}, ${hide}, ${hide ? "'forbidden', 'Тайная причина'" : 'null, null'}); select gimmi_outbox.drain()`);
    const told = () => admin(`select string_agg(title || ' / ' || body, ' | ' order by created_at) from public.notifications where recipient_id = ${q(B.id)}`);
    const { page: p, pageErrors, ctx } = await enter(browser, B);
    await mine(p, 'offers');
    await see(p, /^Ждём покупателя · 1 Кресло-качалка плетёное/, LIST);
    judge(true);
    check('п. 832: продавцу — одно сообщение, без причины', told() === 'Желание скрыто модератором / Желание «Кресло-качалка плетёное» скрыто модератором. Твоё предложение не действует, отвечать не нужно.', told());
    await p.evaluate(() => gimiStatesV121.refresh());
    check('п. 832: список открыт — предложение ушло из работы само', await see(p, /^Нет предложений в работе Архив 1/, LIST), await text(p, LIST));
    await p.reload(); await p.waitForFunction(() => typeof user !== 'undefined' && !!user && refreshV164.own() && gimiStatesV121.loaded());
    await p.evaluate(() => openNotifications());
    check('п. 832: в колокольчике — «Открыть предложение»', await until(p, () => /отвечать не нужно.*Открыть предложение/s.test(document.getElementById('noticePanelV36')?.textContent)), await text(p, '#noticePanelV36'));
    await p.evaluate(() => document.querySelector('#noticePanelV36 [data-action="notice-go"]').click());
    check('п. 832: открывает «Архив» с названием и меткой', await see(p, /Предложения в работе Кресло-качалка плетёное Желание скрыто 9 000 ₽$/, LIST), await text(p, LIST));
    await p.click(LIST + ' .offer-row-v164');
    const card = LIST + ' .detailed-offer';
    check('п. 832: в карточке — почему, без «Написать» и «Связаться»', await see(p, /Кресло-качалка плетёное Модератор скрыл это желание. Твоё предложение не действует, отвечать не нужно/, card) && !/Связаться|Написать|Переписка|Изменить/.test(await text(p, card)) && await p.evaluate(s => !document.querySelector(s + ' [data-contact-v122]'), card), await text(p, card));
    await shot(p, '832-hidden');
    judge(false);
    check('п. 832: вернули — второе сообщение', /\| Желание вернули — предложение снова действует \/ Желание «Кресло-качалка плетёное» снова открыто\. [^|]*$/.test(told()), told());
    await p.evaluate(() => setArchiveV34(false));
    await p.evaluate(() => refreshAll());
    check('п. 832: и снова «Ждём покупателя»', await see(p, /^Ждём покупателя · 1 Кресло-качалка плетёное/, LIST), await text(p, LIST));
    check('п. 832: без ошибок страницы', !pageErrors.length, pageErrors);
    await ctx.close();
  },

  /* Аудит 119, п. 834: 45 сделок, 20 ждут продавца — все 20 наверху первой страницы, дальше — «Показать ещё». */
  async 834(browser, n) {
    const A = S.addUser('dt_a' + n), B = S.addUser('dt_b' + n);
    noNps(A, B);
    admin(`set session_replication_role = replica;
      with w as (insert into public.requests (buyer_id, title, category, city, budget, status, expires_at) select ${q(A.id)}, 'Заказ ' || lpad(n::text, 2, '0'), 'Стройка и ремонт', 'Тюмень', 9000, 'closed', now() + interval '20 days' from generate_series(1, 45) n returning id, title),
           o as (insert into public.offers (request_id, seller_id, price, description) select id, ${q(B.id)}, 9000, 'Есть' from w returning id, request_id),
           d as (insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at) select o.request_id, o.id, ${q(A.id)}, ${q(B.id)}, 'selected', now() - (right(w.title, 2)::int || ' days')::interval from o join w on w.id = o.request_id returning id, request_id),
           r as (insert into hochu_growth_private.receipts (deal_id, title, city, price, category, request_description, offer_description) select d.id, w.title, 'Тюмень', 9000, 'Стройка и ремонт', '', 'Есть' from d join w on w.id = d.request_id)
      insert into hochu_workspace_private.flow (deal_id, stage, buyer_agreed, seller_agreed) select d.id, case when right(w.title, 2)::int > 25 then 'agreed' else 'shipped' end, true, true from d join w on w.id = d.request_id`);
    for (const context of [PHONE, { viewport: { width: 1366, height: 800 }, colorScheme: 'dark' }]) {
      const size = context === PHONE ? '390' : '1366', { page: p, pageErrors, ctx } = await enter(browser, B, context), heads = () => p.evaluate(() => [...document.querySelectorAll('#activityContent h3')].map(x => x.textContent));
      await mine(p, 'deals');
      check(`п. 834, ${size}: «Твой шаг · 20» и «Ждём покупателя · 25», как в «Нужно сделать»`, await see(p, /^Твой шаг · 20 Заказ 45 /, LIST) && (await heads()).join() === 'Твой шаг · 20,Ждём покупателя · 25' && await until(p, () => /^20\+?$/.test(document.getElementById('tasksNavV164').textContent)), [await heads(), await text(p, '#tasksNavV164')]);
      check(`п. 834, ${size}: «Показать ещё 15» вместо «Назад / Дальше»`, await see(p, /Показать ещё 15$/, LIST) && !/Дальше|Всего:/.test(await text(p, LIST)), (await text(p, LIST)).slice(-120));
      await shot(p, '834-' + size, size === '390');
      await p.evaluate(() => document.querySelector('[data-action="deals-more"]').focus());
      await p.keyboard.press('Enter');
      check(`п. 834, ${size}: нажал — все 45, числа те же, фокус на первой новой`, await until(p, () => document.querySelectorAll('#activityContent .offer-row-v164').length === 45 && !document.querySelector('[data-action="deals-more"]')) && (await heads()).join() === 'Твой шаг · 20,Ждём покупателя · 25' && await until(p, () => document.activeElement === document.querySelectorAll('#activityContent .offer-row-v164')[30]), await heads());
      await p.evaluate(() => refreshAll());
      check(`п. 834, ${size}: после обновления показанное остаётся`, await until(p, () => document.querySelectorAll('#activityContent .offer-row-v164').length === 45));
      check(`п. 834, ${size}: без ошибок страницы`, !pageErrors.length, pageErrors);
      /* прежняя база: порядка и числа нет — делим то, что загружено */
      await p.evaluate(() => { const base = growthRpc; growthRpc = async (...args) => { const v = structuredClone(await base(...args)); delete v.turns; for (const x of v.items || []) delete x.turn; return v; }; });
      await p.evaluate(() => setActivityV34('deals'));
      check(`п. 834, ${size}: прежняя база — счёт по показанному`, await until(p, () => [...document.querySelectorAll('#activityContent h3')].map(x => x.textContent).join() === 'Твой шаг · 20,Ждём покупателя · 10'), await heads());
      await ctx.close();
    }
  },

  /* Аудит 119, п. 827: ответ продавца на отзыв доходит до автора отзыва. */
  async 827(browser, n) {
    const A = S.addUser('rv_a' + n), B = S.addUser('rv_b' + n); noNps(A, B);
    const d = deal(A, B, 'Чайник стеклянный', { status: 'completed', picked: 5, closed: 3 });
    const review = admin(`set session_replication_role = replica; insert into public.seller_reviews (deal_id, buyer_id, seller_id, rating, comment) values (${q(d)}, ${q(A.id)}, ${q(B.id)}, 3, 'Долго ждал посылку') returning id`).split('\n')[0];
    S.rpc(B, 'gimmi_review_reply', { p_review: review, p_body: 'Извини за задержку, верну 500 рублей' }); admin('select gimmi_outbox.drain()');
    const { page: p, pageErrors, ctx } = await enter(browser, A);
    await p.evaluate(() => openNotifications());
    check('п. 827: в колокольчике — «Продавец ответил на твой отзыв» без текста ответа', await see(p, /Продавец ответил на твой отзыв/, '#noticePanelV36') && await until(p, () => /Открыть отзыв/.test(document.getElementById('noticePanelV36').textContent)) && !/500 рублей/.test(await text(p, '#noticePanelV36')), await text(p, '#noticePanelV36'));
    await p.evaluate(() => [...document.querySelectorAll('#noticePanelV36 [data-action="notice-go"]')].find(b => /Открыть отзыв/.test(b.textContent)).click());
    check('п. 827: открылся этот отзыв с ответом', await see(p, /Твой отзыв.*★★★☆☆.*Долго ждал посылку.*Ответ продавца.*Извини за задержку, верну 500 рублей/, '#modal'), await text(p, '#modal'));
    check('п. 827: уведомление прочитано', await until(p, id => notifications.some(x => x.ref === id && x.read_at), review));
    await shot(p, '827');
    check('п. 827: без ошибок страницы', !pageErrors.length, pageErrors);
    await ctx.close();
  },

  /* Аудит 119, п. 822: желаний в работе нет, а сделка есть — «Мои дела» открываются на ней. */
  async 822(browser, n) {
    const A = S.addUser('dl_a' + n), B = S.addUser('dl_b' + n); noNps(A, B); deal(A, B, 'Электронная книга');
    const tab = p => p.evaluate(() => document.querySelector('.activity-tabs-v34 .active')?.innerText.replace(/\s+/g, ' ')), errors = [];
    for (const [name, context] of [['390', PHONE], ['1366', { viewport: { width: 1366, height: 800 } }]]) {
      const { page: p, pageErrors, ctx } = await enter(browser, A, context); await mine(p);
      check(`п. 822, ${name}: открыта вкладка «Сделки 1» со сделкой`, await see(p, /Электронная книга/, LIST) && await until(p, () => /^Сделки\s*1$/.test(document.querySelector('.activity-tabs-v34 .active')?.innerText)), [await tab(p), await text(p, LIST)]);
      await shot(p, '822-' + name);
      await p.click(name === '390' ? '#tabRequests' : '#workNav [data-work="requests"]'); await p.evaluate(() => { navigate('home'); navigate('activity'); });
      check(`п. 822, ${name}: выбрал «Желания» сам — не переключаем`, await see(p, /Нет желаний в работе/, LIST) && /^Желания/.test(await tab(p)), await tab(p));
      errors.push(...pageErrors); await ctx.close();
    }
    const s = await enter(browser, B); await mine(s.page);
    check('п. 822: продавец — по-прежнему на «Предложениях», число сделок видно и ему', await until(s.page, () => /^Предложения/.test(document.querySelector('.activity-tabs-v34 .active')?.innerText) && /1$/.test(document.getElementById('tabDeals').innerText)), await tab(s.page));
    check('п. 822: без ошибок страницы', !errors.length && !s.pageErrors.length, [errors, s.pageErrors]);
    await s.ctx.close();
  },

  async 663(browser, n) {
    const A = S.addUser('mt_a' + n), B = S.addUser('mt_b' + n), N = S.addUser('mt_n' + n), w = wish(A, 'Санки детские'); offer(B, w);
    const tab = p => p.evaluate(() => document.querySelector('.activity-tabs-v34 .active')?.id);
    const s = await enter(browser, B), p = s.page; await mine(p);
    check('продавец без желаний попадает на «Предложения»', await see(p, /Санки детские/, LIST) && await tab(p) === 'tabOffers', [await tab(p), await text(p, LIST)]);
    await p.evaluate(() => { setActivityV34('requests'); navigate('home'); navigate('activity'); });
    check('выбрал «Желания» сам — выбор помнится', await see(p, /Нет желаний в работе/, LIST) && await tab(p) === 'tabRequests', await tab(p));
    await p.reload(); await p.waitForFunction(() => typeof user !== 'undefined' && !!user && refreshV164.own()); await mine(p);
    check('и после перезагрузки', await see(p, /Нет желаний в работе/, LIST) && await tab(p) === 'tabRequests', await tab(p));
    await s.ctx.close();
    const b = await enter(browser, A); await mine(b.page);
    check('покупатель — на «Желаниях»', await see(b.page, /Санки детские/, LIST) && await tab(b.page) === 'tabRequests', await tab(b.page));
    await b.ctx.close();
    const f = await enter(browser, N); await mine(f.page);
    check('новичок — на «Желаниях», есть «Создать желание»', await tab(f.page) === 'tabRequests' && await see(f.page, /Создать желание|Загадать/, '#activity'), await text(f.page, '#activity'));
    check('без ошибок страницы', ![s, b, f].flatMap(x => x.pageErrors).length, [s, b, f].flatMap(x => x.pageErrors));
    await b.ctx.close(); await f.ctx.close();
  },

  async 689(browser, n) {
    const A = S.addUser('mw_a' + n), B = S.addUser('mw_b' + n); noNps(A, B);
    admin(`update public.profiles set display_name = 'Велолавка' where id = ${q(B.id)}`);
    const titles = Array.from({ length: 25 }, (_, i) => `Вещь номер ${i + 1}`), D = deal(A, B, 'Электронная книга', { price: 7800 });
    /* 25 желаний за один день правила не дают: кладём «позавчерашние» прямо в базу. */
    const ids = titles.map(t => admin(`set session_replication_role = replica; insert into public.requests (buyer_id, title, description, category, city, budget, status, created_at, expires_at) values (${q(A.id)}, ${q(t)}, 'Описание', 'Спорт', 'Тюмень', 4000, 'open', now() - interval '2 days', now() + interval '20 days') returning id; set session_replication_role = origin`).split('\n')[0]);
    offer(B, ids[3]); offer(B, ids[7]);
    const DATE = new Date(Date.now() + 3 * 864e5);
    const { page: p, pageErrors, ctx } = await enter(browser, A); await mine(p);
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#activityContent .offer-row-v164')].map(x => ({ id: x.dataset.id, text: x.innerText.replace(/\s+/g, ' '), y: x.getBoundingClientRect().bottom + scrollY, state: x.querySelector('small')?.textContent, pic: x.querySelector('.offer-pic-v164')?.getBoundingClientRect().width, h: x.getBoundingClientRect().height })));
    await see(p, /Твой шаг · [23] .*Ждём продавцов · 2[34]/, LIST);
    const list = await rows();
    check('желания строками, у каждой — состояние словами и фото 48', list.length >= 25 && list.every(x => x.state && Math.round(x.pic) === 48 && x.h < 100), list.slice(0, 3));
    check('сверху — «Твой шаг», потом «Ждём продавцов»', await see(p, /^Твой шаг · [23] .*Выбери предложение.*Ждём продавцов · 2[34]/, LIST), (await text(p, LIST)).slice(0, 300));
    check('справа — «до 4 000 ₽» и число предложений', list.some(x => /до 4 000 ₽ 1 предложение$/.test(x.text)) && list.some(x => /до 4 000 ₽ нет ответов$/.test(x.text)), list.slice(0, 4));
    check('в первых 844 точках — не меньше трёх желаний', list.filter(x => x.y <= 844).length >= 3, list.slice(0, 4).map(x => x.y));
    check('сердца и «Поделиться» в строках нет', await p.evaluate(() => !document.querySelector('#activityContent :is(.wish-card,.favorite-button,.quick-actions-v45)')));
    await until(p, () => /\d/.test(document.getElementById('attentionV53')?.innerText || '')); // блок приходит отдельным файлом после ответа сервера
    check('«Нужно сделать» — одна строка с числом', await p.evaluate(() => { const h = document.getElementById('attentionV53'); return h?.children.length === 1 && h.offsetHeight < 80 && /^Нужно сделать\s*\d+$/.test(h.innerText.trim()); }), await text(p, '#attentionV53'));
    await shot(p, '689-wishes'); await shot(p, '689-wishes-full', true);
    await p.click('#attentionV53 [data-action="tasks-unfold"]');
    check('нажал — дела раскрылись', await until(p, () => document.querySelectorAll('#attentionV53 article').length > 0));
    await p.click('#attentionV53 [data-action="tasks-unfold"]');
    check('нажал ещё раз — свернулись', await until(p, () => !document.querySelector('#attentionV53 article')));
    const at = ids[7];
    await p.focus(`#activityContent [data-id="${at}"]`); await p.keyboard.press('Enter');
    check('Enter открывает желание', await see(p, /Вещь номер 8/, '#modal'));
    check('внутри желания — «Поделиться»', await until(p, () => /Поделиться/.test(document.querySelector('#modal')?.innerHTML || '')));
    await p.evaluate(() => closeModal());
    await mine(p, 'deals');
    check('сделки строками: состояние, вторая сторона, цена', await see(p, /Твой шаг · 1 Электронная книга .* Велолавка.* 7 800 ₽/, LIST), await text(p, LIST));
    await p.evaluate(([d, at]) => { gimiStatesV121.row(d).agreed_at = at; document.dispatchEvent(new Event('gimmi:states')); }, [D, DATE.toISOString()]);
    check('назначена встреча — дата в строке', await see(p, /Велолавка · встреча \d+ [а-я]+/, LIST), await text(p, LIST));
    await shot(p, '689-deals');
    await p.focus(`#activityContent [data-id="${D}"]`); await p.keyboard.press('Enter');
    check('Enter открывает сделку', await until(p, () => !!document.querySelector('#dealFlowPanel[data-deal]')));
    check('капсула сделки в «Моих делах» осталась', await p.evaluate(() => { closeModal(); return true; }) && await until(p, () => !!document.querySelector('.g-cap')?.checkVisibility()));
    check('без ошибок страницы', !pageErrors.length, pageErrors);
    await ctx.close();
  },

  async 686(browser, n) {
    const A = S.addUser('np_a' + n), B = S.addUser('np_b' + n), D = deal(A, B, 'Кресло для чтения', { status: 'completed', picked: 4, closed: 1 }); wish(A, 'Лампа настольная');
    const { page: p, pageErrors, ctx } = await enter(browser, A);
    const ready = await p.evaluate(() => gimmiV156.loadFlags().then(() => gimmiV156.market()).then(m => m.nps()));
    check('вопрос готов, но на главной его нет', ready === true && await p.locator('.v156-nps').count() === 0, ready);
    await p.evaluate(() => navigate('inbox')); check('в «Чатах» — тоже', await until(p, () => mode === 'inbox') && await p.locator('.v156-nps').count() === 0);
    await mine(p);
    check('в «Моих делах» — строка «Порекомендуешь ГИММИ другу?» с «Оценить»', await see(p, /^Порекомендуешь ГИММИ другу\? Оценить ×$/, '.v156-nps'), await text(p, '.v156-nps'));
    const place = () => p.evaluate(() => { const box = document.querySelector('.v156-nps'), b = box.getBoundingClientRect(), tabs = document.querySelector('.activity-tabs-v34'), t = (tabs.checkVisibility() ? tabs : document.getElementById('activityContent')).getBoundingClientRect(), a = document.getElementById('attentionV53'); return { fixed: getComputedStyle(box).position, above: b.bottom <= t.top + 1, under: !a || a.getBoundingClientRect().bottom <= b.top + 1, wide: document.documentElement.scrollWidth <= innerWidth }; });
    let at = await place();
    check('390: в потоке страницы, под «Нужно сделать» и над вкладками — ничего не накрывает', at.fixed === 'static' && at.above && at.under && at.wide, at);
    await shot(p, '686-line');
    await p.setViewportSize({ width: 1440, height: 900 }); at = await place();
    check('1440: то же (вкладок рядом с боковым меню нет — строка над списком)', at.fixed === 'static' && at.above && at.under && at.wide, at);
    await p.setViewportSize({ width: 390, height: 844 });
    check('шкалы нет, пока не нажал «Оценить»', await p.locator('[data-nps-score]').count() === 0);
    await p.evaluate(id => openArchivedDeal(id), D);
    check('на экране завершённой сделки — та же строка', await until(p, () => !!document.querySelector('#dealFlowPanel .v156-nps')));
    await p.click('#dealFlowPanel [data-nps-open]');
    check('«Оценить» раскрывает шкалу 0–10', await p.locator('[data-nps-score]').count() === 11 && await p.locator('[data-nps-send]').isDisabled());
    await shot(p, '686-deal');
    await p.evaluate(() => closeModal());
    check('закрыл сделку — строка вернулась в «Мои дела»', await until(p, () => !!document.querySelector('#activity > .v156-nps')));
    await p.click('.v156-nps [data-nps-later]');
    check('«×» убирает и записывает «не сейчас»', await until(p, () => !document.querySelector('.v156-nps')) && admin(`select count(*) from gimmi_v156_private.nps where user_id = ${q(A.id)} and score is null`) === '1');
    check('до следующего срока не спрашивает', await p.evaluate(() => gimmiV156.loadFlags().then(() => gimmiV156.market()).then(m => m.nps())) === false && await p.locator('.v156-nps').count() === 0);
    check('без ошибок страницы', !pageErrors.length, pageErrors);
    await ctx.close();
  },

  async 666(browser, n) {
    const A = S.addUser('mo_a' + n), B = S.addUser('mo_b' + n), w = wish(A, 'Гантели разборные'), o = offer(B, w, 4500, 'Условия предложения:\nГарантия: Продавца\nГарантия, месяцев: 6\n\nПочти новые, отдам вместе с ковриком');
    const { page: p, pageErrors, ctx } = await enter(browser, B); await mine(p, 'offers');
    await p.click(`#activityContent [data-offer="${o}"]`);
    const CARD = `.detailed-offer[data-offer-id="${o}"]`, all = root => p.evaluate(s => { const c = document.querySelector(s); c.querySelectorAll('details').forEach(d => { d.open = true; }); return c.innerText.replace(/\s+/g, ' '); }, root);
    check('«Твоё предложение» и «Твоя цена»', await see(p, /Твоё предложение .*Твоя цена 4 500 ₽/, CARD), await text(p, CARD));
    check('пропущенное — строками с «Добавить»', await see(p, /Срок не указан Добавить Доставка не указана Добавить Не указано, за что цена Добавить/, CARD), await text(p, CARD));
    check('страница и оценка — под «Так тебя видит покупатель»', await p.evaluate(s => { const c = document.querySelector(s), d = c.querySelector('.offer-seen-v164'); return !!d && !d.open && d.contains(c.querySelector('[data-offer-rating]')) && d.contains(c.querySelector('[data-on-click^="showSeller("]')); }, CARD));
    await shot(p, '666-mine', true);
    const own = await all(CARD);
    check('свой взгляд — без «продавца» и «у продавца»', !/продавца/i.test(own), own);
    for (const [field, name] of [['offer_handover', 'срок'], ['offer_delivery', 'доставка'], ['edit_unit', 'единица цены']]) {
      await p.click(`${CARD} [data-field="${field}"]`);
      check('«Добавить» открывает нужное поле: ' + name, await until(p, f => document.activeElement?.name === f && document.activeElement.checkVisibility(), field), await p.evaluate(() => document.activeElement?.name));
      if (field !== 'edit_unit') await p.evaluate(() => closeModal());
    }
    await p.selectOption('[name=edit_unit]', 'piece'); await p.evaluate(() => { const f = document.querySelector('#modal form[data-action-submit="offer-edit-save"]'); f.querySelector('details').open = true; f.elements.offer_handover.value = 'завтра'; f.elements.offer_delivery.value = 'Самовывоз'; });
    await p.click('#modal form[data-action-submit="offer-edit-save"] button[type=submit]');
    check('дополнил — в предложении срок, доставка и единица цены', await until(p, () => !document.querySelector('.overlay.show')) && /Получение товара: Самовывоз[\s\S]*Срок передачи: завтра[\s\S]*Единица цены: за штуку/.test(admin(`select description from public.offers where id = ${q(o)}`)), admin(`select description from public.offers where id = ${q(o)}`));
    check('цена прежняя, строк «Добавить» больше нет', admin(`select price::int from public.offers where id = ${q(o)}`) === '4500' && await until(p, s => !!document.querySelector(s) && !document.querySelector(s + ' [data-field]'), CARD), await text(p, CARD));
    await p.evaluate(id => showRequest(id), w);
    check('в окне желания — тот же вид', await see(p, /Твоё предложение/, '#modal ' + CARD) && !/продавца/i.test(await all('#modal ' + CARD)), await text(p, '#modal ' + CARD));
    check('без ошибок страницы', !pageErrors.length, pageErrors);
    await ctx.close();
    const b = await enter(browser, A);
    const seen = await b.page.evaluate(([w, o]) => { showRequest(w); const t = document.createElement('div'); t.innerHTML = detailedOfferCard(offers.find(x => x.id === o)); return t.textContent; }, [w, o]);
    check('взгляд покупателя прежний', /Предложение продавца/.test(seen) && !/Твоё предложение|Добавить|Так тебя видит/.test(seen), seen.slice(0, 200));
    await b.ctx.close();
  },

  async 646(browser, n) {
    const A = S.addUser('mq_a' + n), B = S.addUser('mq_b' + n), C = S.addUser('mq_c' + n), D = S.addUser('mq_d' + n);
    const w = wish(A, 'Городской велосипед', { category: 'Велосипеды', description: 'Бренд / марка: Stels, Forward или Merida\nРазмер: рама 19–20″\nСостояние: Не имеет значения\nПолучение: Любой вариант\n\nНужны крылья' });
    const bare = offer(B, w, 24500, 'Продаю велосипед, состояние хорошее, торг.');
    const half = offer(C, w, 27000, 'Условия предложения:\nСостояние товара: Б/у\nПолучение товара: Самовывоз\n\nБренд / марка: Merida\nДва сезона');
    const full = offer(D, w, 30000, 'Условия предложения:\nСостояние товара: Новое\nПолучение товара: Самовывоз\nСрок передачи: завтра\n\nБренд / марка: Stels\nРама 19,5');
    const { page: p, pageErrors, ctx } = await enter(browser, A), FIELD = '.overlay.show #modal .chat-composer [name=body]';
    const draft = async id => { await p.evaluate(id => { void clarifyOffer(id); }, id); await until(p, id => document.getElementById('chatMessages')?.dataset.offerId === id && !!document.querySelector('.overlay.show #modal .chat-composer [name=body]')?.value, id);
      const r = await p.evaluate(s => { const i = document.querySelector(s); return { text: i?.value || '', fits: !!i && i.scrollHeight <= i.offsetHeight + 1 }; }, FIELD); return r; };
    const next = () => p.evaluate(s => { const i = document.querySelector(s); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); closeModal(); }, FIELD);
    let r = await draft(bare);
    check('без условий: марка, размер рамы, срок и доставка — на «ты»', r.text === 'Привет! Подскажи, пожалуйста: какая марка, какой размер рамы, когда сможешь передать и сколько стоит доставка?', r.text);
    check('на 390 текст виден в поле целиком', r.fits, r);
    check('ничего не отправлено само', admin(`select count(*) from public.messages where offer_id = ${q(bare)}`) === '0');
    await shot(p, '646'); await next(); r = await draft(half);
    check('часть условий: только недостающее', r.text === 'Привет! Подскажи, пожалуйста: какой размер рамы и когда сможешь передать?', r.text);
    await next(); r = await draft(full);
    check('всё указано: без лишних вопросов', r.text === 'Привет! Расскажи, пожалуйста, подробнее о своём предложении.', r.text);
    check('у одной вещи нет вопроса про штуку и час, нигде нет «вы»', !/штук|час|Здравствуйте|те[, ]/.test(r.text), r.text);
    const words = await p.evaluate(() => [...document.querySelectorAll('#quickQuestionsV41 button')].map(b => b.textContent).join(' '));
    check('готовые вопросы рядом остались', /Есть ли товар в наличии\?/.test(words), words);
    check('без ошибок страницы', !pageErrors.length, pageErrors);
    await ctx.close();
  },

  async 655(browser, n) {
    const A = S.addUser('ar_a' + n), B = S.addUser('ar_b' + n); noNps(A, B);
    /* Выбрали в одном месяце, закрыли в другом — и у завершённой, и у отменённой. */
    deal(A, B, 'Велосипед складной', { status: 'completed', picked: 70, closed: 35 }); deal(A, B, 'Палатка на двоих', { status: 'cancelled', picked: 100, closed: 5 });
    deal(A, B, 'Рюкзак походный', { status: 'completed', picked: 65, closed: 64 }); deal(A, B, 'Лодка надувная');
    const pages = [];
    for (const [who, role, title] of [[A, 'buyer', 'Мои покупки'], [B, 'seller', 'Мои продажи']]) {
      const { page: p, pageErrors, ctx } = await enter(browser, who); pages.push(pageErrors);
      for (const status of ['archive', 'all']) {
        await p.evaluate(([role, status]) => { growthArchive = { ...growthArchive, status, search: '' }; void openDealArchive(role); }, [role, status]);
        await until(p, k => document.querySelectorAll('#archiveListV164 .deal-row-v164').length === k, status === 'all' ? 4 : 3);
        const list = await p.evaluate(() => { let head = ''; const out = [], heads = []; for (const x of document.querySelectorAll('#archiveListV164 > *')) { if (x.matches('.deal-month-v164')) heads.push(head = x.textContent); else if (x.dataset.id) out.push([head, x.querySelector('.deal-sum-v164 .small').textContent, x.querySelector('.deal-text-v164 b').textContent]); } return { out, heads }; });
        const short = { янв: 'Январь', февр: 'Февраль', мар: 'Март', апр: 'Апрель', мая: 'Май', июн: 'Июнь', июл: 'Июль', авг: 'Август', сент: 'Сентябрь', окт: 'Октябрь', нояб: 'Ноябрь', дек: 'Декабрь' };
        const fits = list.out.every(([h, d]) => { const m = d.replace(/^\d+\s*/, '').replace('.', ''); const k = Object.keys(short).find(x => m.startsWith(x)); return k && h.startsWith(short[k]); });
        check(`${title}, ${status}: месяц даты равен заголовку, месяцы не повторяются`, list.out.length === (status === 'all' ? 4 : 3) && fits && new Set(list.heads).size === list.heads.length, list);
        if (status === 'archive') check(`${title}: сверху — закрытая последней (отменённая)`, list.out[0]?.[2] === 'Палатка на двоих', list.out);
      }
      check(`окно называется «${title}»`, await see(p, new RegExp(title), '#modal .modal-head, #modal'), (await text(p, '#modal')).slice(0, 100));
      await shot(p, '655-' + role);
      await p.evaluate(() => closeModal());
      if (role === 'buyer') {
        await mine(p); await p.click('#activityMoreV164 > summary'); await p.click('#activity [data-action="open-demand-v158"]');
        check('кнопка «Мои покупки» открывает раздел «Мои покупки», адрес #demand', await until(p, () => { const t = document.getElementById('demandTitleV151'); return t.checkVisibility() && t.textContent === 'Мои покупки' && location.hash === '#demand'; }), await p.evaluate(() => [location.href, mode]));
      }
      const found = [];
      for (const page of ['home', 'activity', 'profile', 'demand']) { await p.evaluate(x => navigate(x), page); await S.settle(p, 3000, 300); if (await p.evaluate(() => /Мой спрос/.test(document.body.textContent + document.title))) found.push(page); }
      check(`${title}: «Мой спрос» на экранах не встречается`, !found.length, found);
      await ctx.close();
    }
    check('без ошибок страницы', !pages.flat().length, pages.flat());
  }
};

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  for (const [name, run] of Object.entries(parts)) {
    if (ONLY && ONLY !== name) continue;
    console.log('п. ' + name);
    try { await run(browser, Date.now() % 1e6); } catch (e) { check('п. ' + name + ': прогон без сбоев', false, String(e.stack || e)); }
  }
  await browser.close(); server.close();
  console.log(`\n«Мои дела» строками: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
