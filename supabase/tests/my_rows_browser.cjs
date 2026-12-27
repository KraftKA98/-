// ГИММИ (аудит 164.3.115, пп. 653, 663, 689, 686, 666, 646, 655) на закрытом стенде, Chromium: «Мои дела» строками и свои предложения.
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
  S.runAs(buyer, `select public.gimi_select_offer_v58(${q(o)}::uuid, ${price}, ${q(TERMS)})`);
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
    const { page: p, pageErrors, ctx } = await enter(browser, A), STEP = '#modal aside.next-step-v58';
    const refuse = async id => { await p.evaluate(id => openOfferFeedbackV55(id), id); await p.click('.overlay.show form [type=submit]'); };
    await p.evaluate(id => showRequest(id), one);
    check('до отказа — «Выбери предложение» и «+1 новое»', await see(p, /Выбери предложение .*Смотреть предложения · 1/, STEP) && await see(p, /1 предложение .*\+1 новое/, '.g-room-hint'), await text(p, STEP));
    await refuse(solo);
    check('отклонил единственное — «Ждём новых предложений · Шаг продавцов»', await see(p, /^Ждём новых предложений Шаг продавцов/, STEP) && !/Выбери|Смотреть/.test(await text(p, STEP)), await text(p, STEP));
    check('внизу — «Поделиться желанием»', await see(p, /Поделиться желанием/, '[data-share-bottom-v141]'));
    check('у предложения — «Ты отклонил» и «Вернуть», без «Недоступно» и «+1 новое»', await see(p, /Ты отклонил Вернуть$/, '.g-room-rows') && await see(p, /^Ты отклонил все предложения$/, '.g-room-hint'), [await text(p, '.g-room-rows'), await text(p, '.g-room-hint')]);
    await shot(p, '653-one');
    await p.evaluate(id => showRequest(id), three);
    await see(p, /Смотреть предложения · 3/, STEP);
    await refuse(list[0]);
    check('отклонил одно из трёх — на кнопке «2»', await see(p, /Выбери предложение .*Смотреть предложения · 2/, STEP), await text(p, STEP));
    check('и в счётчике списка', await see(p, /^2 предложения · отклонено 1/, '.g-room-hint'), await text(p, '.g-room-hint'));
    await p.click('.g-room-row.is-off');
    check('в листе — «Вернуть», а «Выбрать» нет', await until(p, () => !!document.querySelector('.g-room-off .g-room-back') && !document.querySelector('.g-room-pick')));
    await p.click('.g-room-off .g-room-back');
    check('вернул — снова три, «Выбрать» на месте', await see(p, /Смотреть предложения · 3/, STEP) && await see(p, /^3 предложения/, '.g-room-hint') && await until(p, () => !!document.querySelector('.g-room-pick')), await text(p, STEP));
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

  async 686(browser, n) {
    const A = S.addUser('np_a' + n), B = S.addUser('np_b' + n), D = deal(A, B, 'Кресло для чтения', { status: 'completed', picked: 4, closed: 1 }); wish(A, 'Лампа настольная');
    const { page: p, pageErrors, ctx } = await enter(browser, A);
    const ready = await p.evaluate(() => gimmiV156.loadFlags().then(() => gimmiV156.market()).then(m => m.nps()));
    check('вопрос готов, но на главной его нет', ready === true && await p.locator('.v156-nps').count() === 0, ready);
    await p.evaluate(() => navigate('inbox')); check('в «Чатах» — тоже', await until(p, () => mode === 'inbox') && await p.locator('.v156-nps').count() === 0);
    await mine(p);
    check('в «Моих делах» — строка «Порекомендуешь ГИММИ другу?» с «Оценить»', await see(p, /^Порекомендуешь ГИММИ другу\? Оценить ×$/, '.v156-nps'), await text(p, '.v156-nps'));
    const place = () => p.evaluate(() => { const box = document.querySelector('.v156-nps'), b = box.getBoundingClientRect(), t = document.querySelector('.activity-tabs-v34').getBoundingClientRect(), a = document.getElementById('attentionV53'); return { fixed: getComputedStyle(box).position, above: b.bottom <= t.top + 1, under: !a || a.getBoundingClientRect().bottom <= b.top + 1, wide: document.documentElement.scrollWidth <= innerWidth }; });
    let at = await place();
    check('390: в потоке страницы, под «Нужно сделать» и над вкладками — ничего не накрывает', at.fixed === 'static' && at.above && at.under && at.wide, at);
    await shot(p, '686-line');
    await p.setViewportSize({ width: 1440, height: 900 }); at = await place();
    check('1440: то же', at.fixed === 'static' && at.above && at.under && at.wide, at);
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
        await mine(p); await p.click('#activity [data-action="open-demand-v158"]');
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
