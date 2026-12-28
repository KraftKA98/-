// ГИММИ 160 (AUDIT-155, концепция «Рамка»): карточка желания — уголки рамки вместо обводки, этап — числом собранных уголков,
// на странице желания — путь из четырёх шагов над блоком статуса в большой рамке.
// Проверяем: у карточек в «Моих делах» и в каталоге фон из восьми полос-уголков, обводка прозрачная, раскладка прежняя;
// у желания без предложений собран один уголок, с предложениями — два, с выбранным продавцом — три; на странице желания
// путь стоит сразу над блоком статуса (телефон 390 и 320, компьютер 1440), текущий шаг — aria-current, золотая точка —
// когда шаг твой; при отключённых анимациях уголки меняются без перехода. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8983), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('fr6b' + n), s1 = S.addUser('fr6s' + n), s2 = S.addUser('fr6t' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values
      (${q(buyer.id)},'Коляска 3 в 1 ${n}','Люлька и прогулка','Коляски и автокресла','Екатеринбург',45000,now()+interval '20 days','open'),
      (${q(buyer.id)},'Велосипед городской ${n}','Семь скоростей','Велосипеды','Екатеринбург',30000,now()+interval '10 days','open'),
      (${q(buyer.id)},'Починить стиральную машину ${n}','Не сливает воду','Ремонт техники','Екатеринбург',5000,now()+interval '5 days','open');
    insert into public.offers (request_id,seller_id,price,description) select id, ${q(s1.id)}, 27500, 'Новый, привезём завтра' from public.requests where buyer_id=${q(buyer.id)} and title like 'Велосипед%';
    insert into public.offers (request_id,seller_id,price,description) select id, ${q(s2.id)}, 24000, 'Один сезон, самовывоз' from public.requests where buyer_id=${q(buyer.id)} and title like 'Велосипед%';
    insert into public.offers (request_id,seller_id,price,description) select id, ${q(s1.id)}, 3800, 'Выезд сегодня' from public.requests where buyer_id=${q(buyer.id)} and title like 'Починить%';
    insert into public.deals (request_id,offer_id,buyer_id,seller_id,status,selected_at) select request_id,id,${q(buyer.id)},${q(s1.id)},'selected',now() from public.offers where request_id in (select id from public.requests where buyer_id=${q(buyer.id)} and title like 'Починить%');
    set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
  const DARK = 'rgb(47, 74, 58)', SAGE = 'rgb(134, 165, 140)', PALE = 'rgb(220, 228, 218)' /* --g-line; до 164.3.86 — свой почти такой же цвет */;
  // Цвета четырёх уголков карточки: сверху слева, сверху справа, снизу справа, снизу слева
  const corners = (p, sel) => p.evaluate(s => [...document.querySelectorAll(s)].map(c => { const st = getComputedStyle(c);
    return { title: (c.querySelector('h3')?.textContent || '').trim().split(' ')[0], k: ['tl', 'tr', 'br', 'bl'].map(x => st.getPropertyValue('--g-fr-' + x).trim()), layers: (st.backgroundImage.match(/linear-gradient/g) || []).length,
      border: st.borderTopColor, radius: st.borderTopLeftRadius, stage: c.dataset.stageV160 || null, who: c.dataset.whoV160 || null, tr: st.transitionProperty }; }), sel);
  const wishes = p => p.evaluate(() => Object.fromEntries(requests.filter(r => r.buyer_id === user.id).map(r => [r.title.split(' ')[0], r.id])));
  const openWish = async (p, id) => {
    await p.evaluate(i => showRequest(i), id);
    await p.waitForFunction(() => !!document.querySelector('.overlay.show .g-steps li[aria-current="step"]'), null, { timeout: 15000 }).catch(() => {});
  };
  const pathInfo = p => p.evaluate(() => {
    const ol = document.querySelector('.overlay.show .g-steps'), box = document.querySelector('.overlay.show aside.next-step-v58'); if (!ol || !box) return null;
    const a = ol.getBoundingClientRect(), b = box.getBoundingClientRect(), st = getComputedStyle(box), tr = st.transitionDuration.split(',').map(parseFloat);
    const cut = [...ol.querySelectorAll('li')].some(li => li.scrollWidth > li.clientWidth + 1) || [...ol.querySelectorAll('li > span')].some(x => x.getClientRects().length !== 1); /* подпись — одной строкой, без переноса по буквам */
    const dot = getComputedStyle(ol.querySelector('li[aria-current="step"] > span'), '::before').backgroundColor;
    return { items: ol.children.length, current: [...ol.children].findIndex(li => li.getAttribute('aria-current') === 'step') + 1, done: ol.querySelectorAll('li.is-done').length,
      above: a.bottom <= b.top + 1 && b.top - a.bottom < 40, frame: box.classList.contains('g-frame'), stage: box.dataset.stageV160, label: ol.getAttribute('aria-label'), cut, dot,
      overflow: document.documentElement.scrollWidth > innerWidth + 1, assemble: st.transitionProperty.includes('--g-fr-tl') && Math.max(...tr) >= 0.2, still: Math.max(...tr) <= 0.001, layers: (st.backgroundImage.match(/linear-gradient/g) || []).length };
  });
  try {
    /* 1. Телефон 390: «Мои дела», каталог, страница желания */
    {
      const st = await S.openBrowser(browser, { origin, startAs: buyer, context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
      const p = await st.open();
      await p.waitForFunction(() => typeof requests !== 'undefined' && requests.length >= 3 && typeof user !== 'undefined' && !!user, null, { timeout: 20000 }).catch(() => {});
      await p.evaluate(() => { navigate('activity'); setActivityV34('requests'); });
      await p.waitForSelector('#activityContent .offer-rows-v164'); await p.evaluate(() => { document.getElementById('activityContent').innerHTML = requests.filter(r => r.buyer_id === user.id).map(requestCard).join(''); gimmiCard.paint(); }); /* «Мои дела» — строками (аудит 116, п. 689); полная карточка — запасной вид, если строки не загрузились */
      await p.waitForFunction(() => document.querySelectorAll('#activity .g-wish[data-stage-v160]').length >= 3, null, { timeout: 20000 }).catch(() => {});
      await p.waitForFunction(() => [...document.querySelectorAll('#activity .g-wish')].every(c => getComputedStyle(c).getPropertyValue('--g-fr-tr').trim() !== 'rgba(0, 0, 0, 0)'), null, { timeout: 5000 }).catch(() => {});
      const act = await corners(p, '#activity .g-wish');
      const by = Object.fromEntries(act.map(x => [x.title, x]));
      check('«Мои дела»: у карточек восемь полос-уголков, обводка прозрачная, скругление 14 px (ступень --g-radius-md)', act.length >= 3 && act.every(x => x.layers === 8 && x.border === 'rgba(0, 0, 0, 0)' && x.radius === '14px'), act);
      check('без предложений — собран один уголок (сверху слева), остальные бледные', by['Коляска'] && by['Коляска'].stage === '1' && by['Коляска'].k.join() === [DARK, PALE, PALE, PALE].join(), by['Коляска']);
      check('есть предложения — два уголка, шаг покупателя', by['Велосипед'] && by['Велосипед'].stage === '2' && by['Велосипед'].who === 'you' && by['Велосипед'].k.join() === [DARK, PALE, SAGE, PALE].join(), by['Велосипед']);
      check('выбран продавец — три уголка', by['Починить'] && by['Починить'].stage === '3' && by['Починить'].k.join() === [DARK, DARK, SAGE, PALE].join(), by['Починить']);
      check('карточки ленты без переходов цвета уголков (лента не перерисовывает фон по кадрам)', act.every(x => !/--g-fr/.test(x.tr)), act.map(x => x.tr));
      await p.evaluate(() => navigate('catalog'));
      await p.waitForFunction(() => document.querySelectorAll('#catalogRequests > .wcard-v152').length >= 3, null, { timeout: 20000 }).catch(() => {});
      const cat = await corners(p, '#catalogRequests > .wcard-v152');
      check('каталог: карточки-строки в рамке, скругление 14 px (ступень --g-radius-md)', cat.length >= 3 && cat.every(x => x.layers === 8 && x.border === 'rgba(0, 0, 0, 0)' && x.radius === '14px'), cat);
      // Высоту карточки-строки (не выше 200 px у чужого желания) проверяет wish_v159: рамка раскладку не меняет.
      const ids = await wishes(p);
      await openWish(p, ids['Велосипед']);
      const bike = await pathInfo(p);
      check('страница желания: путь из четырёх шагов сразу над блоком статуса', bike && bike.items === 4 && bike.above && bike.label === 'Путь желания', bike);
      check('есть предложения: текущий шаг 2, собрано 2, блок статуса в рамке этапа 2', bike && bike.current === 2 && bike.done === 2 && bike.frame && bike.stage === '2' && bike.layers === 8, bike);
      check('твой шаг — золотая точка у текущего шага', bike && bike.dot === 'rgb(201, 162, 90)', bike);
      check('большая рамка «собирается» плавно (переход 0,25 с)', bike && bike.assemble, bike);
      check('подписи шагов не обрезаны, нет прокрутки вбок', bike && !bike.cut && !bike.overflow, bike);
      await p.evaluate(() => closeModal());
      await openWish(p, ids['Коляска']);
      const pram = await pathInfo(p);
      check('без предложений: текущий шаг 1, точки нет (шаг продавцов)', pram && pram.current === 1 && pram.done === 1 && pram.dot !== 'rgb(201, 162, 90)', pram);
      await p.evaluate(() => closeModal());
      await openWish(p, ids['Починить']);
      const fix = await pathInfo(p);
      check('выбран продавец: текущий шаг 3 «Продавец»', fix && fix.current === 3 && fix.done === 3 && fix.stage === '3', fix);
      check('390: нет ошибок на странице', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }
    /* 2. Телефон 320 и отключённые анимации */
    {
      const st = await S.openBrowser(browser, { origin, startAs: buyer, context: { viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' } });
      const p = await st.open();
      await p.waitForFunction(() => typeof requests !== 'undefined' && requests.length >= 3 && typeof user !== 'undefined' && !!user, null, { timeout: 20000 }).catch(() => {});
      const ids = await wishes(p);
      await openWish(p, ids['Велосипед']);
      const small = await pathInfo(p);
      check('320: путь над статусом, подписи не обрезаны, нет прокрутки вбок', small && small.above && !small.cut && !small.overflow, small);
      check('анимации отключены: большая рамка без перехода', small && small.still, small);
      check('320: нет ошибок на странице', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }
    /* 3. Компьютер 1440: путь в правой колонке над блоком статуса */
    {
      const st = await S.openBrowser(browser, { origin, startAs: buyer, desktop: true, context: { viewport: { width: 1440, height: 900 } } });
      const p = await st.open();
      await p.waitForFunction(() => typeof requests !== 'undefined' && requests.length >= 3 && typeof user !== 'undefined' && !!user, null, { timeout: 20000 }).catch(() => {});
      const ids = await wishes(p);
      await openWish(p, ids['Велосипед']);
      const wide = await pathInfo(p);
      check('1440: путь над блоком статуса, подписи не обрезаны', wide && wide.items === 4 && wide.above && !wide.cut && wide.current === 2, wide);
      check('1440: нет ошибок на странице', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }
  } catch (e) { check('без исключений', false, String(e && e.stack || e)); }
  await browser.close(); server.close();
  console.log(failed ? `FAIL ${failed}` : 'PASS');
  process.exit(failed ? 1 : 0);
})();
