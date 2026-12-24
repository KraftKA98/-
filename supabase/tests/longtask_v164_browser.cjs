// ГИММИ 164.3.64 (аудит, п. 064): лишние полные пересчёты страницы при открытии карточки и переходе в каталог.
// 1) Без клавиатуры (курсор не в текстовом поле) размер видимой области не пишется в стиль <html>: любая запись туда
//    пересчитывает стили всех ~1000 элементов страницы. С клавиатурой — пишется, после ухода из поля снимается.
// 2) Фокус переходит в окно карточки (в микрозадаче после отрисовки) — до любого следующего действия человека.
// 3) Переход «Главная → Каталог» не замеряет карточки «до/после» для плавной перестройки (страница только что
//    открылась, переезжать нечему); на открытом каталоге перестройка по-прежнему анимируется.
// Длинные задачи при ×4 печатаются для сведения — на машинах CI их длительность плавает, порог не проверяется.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8988), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('lt1b' + n), viewer = S.addUser('lt1v' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status)
      select ${q(buyer.id)},'Желание '||g||' ${n}','Описание','Бытовая техника','Екатеринбург',1000*g,now()+interval '10 days','open' from generate_series(1,12) g;
    set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 500))); if (!ok) failed++; };
  // Записи в стиль <html> переменных размера видимой области.
  const spy = p => p.evaluate(() => {
    window.__rootWrites = [];
    const st = document.documentElement.style;
    for (const m of ['setProperty', 'removeProperty']) {
      const orig = st[m].bind(st);
      st[m] = (k, ...a) => { if (/^--viewport-/.test(k)) window.__rootWrites.push(m + ' ' + k); return orig(k, ...a); };
    }
  });
  try {
    const st = await S.openBrowser(browser, { origin, startAs: viewer, context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    const p = await st.open();
    await p.waitForFunction(t => typeof requests !== 'undefined' && requests.some(r => r.title === t), `Желание 3 ${n}`, { timeout: 20000 });
    check('после загрузки размер видимой области в стиле <html> не записан', await p.evaluate(() => !document.documentElement.style.getPropertyValue('--viewport-height-v54')));

    // --- Переход «Главная → Каталог»
    await p.evaluate(() => navigate('home'));
    await p.waitForFunction(() => document.querySelector('#home.page.active'), null, { timeout: 10000 });
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    // 164.3.65: модуль ленты подгружен заранее, на главной, — каталог рисуется один раз и сразу лентой
    const early = await p.waitForFunction(() => !!window.catalogFeedV152, null, { timeout: 15000 }).then(() => true, () => false);
    check('на главной модуль ленты каталога подгружается заранее', early && await p.evaluate(() => mode === 'home'));
    // Главная при уходе запоминает место прокрутки (её раскладка уже посчитана) — считаем только карточки каталога.
    const reads = await p.evaluate(() => {
      let count = 0;
      const orig = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = function () { if (this.matches?.('#catalogRequests > .wish-card[data-wish-id]')) count++; return orig.call(this); };
      try { navigate('catalog'); } finally { Element.prototype.getBoundingClientRect = orig; }
      return count;
    });
    check('переход в каталог не замеряет карточки для перестройки', reads === 0, { reads });
    const kinds = await p.evaluate(() => { const all = [...document.querySelectorAll('#catalogRequests > .wish-card')]; return { all: all.length, feed: all.filter(c => c.classList.contains('wcard-v152')).length }; });
    check('каталог сразу нарисован лентой, без второй отрисовки', kinds.all > 0 && kinds.feed === kinds.all, kinds);
    await p.locator('#catalogRequests > .wish-card[data-wish-id]').locator('visible=true').first().waitFor({ timeout: 20000 });
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    // На открытом каталоге перестройка анимируется: убираем первую карточку — остальные переезжают
    const moved = await p.evaluate(() => {
      const first = document.querySelector('#catalogRequests > .wish-card[data-wish-id]');
      const id = first?.dataset.wishId;
      const i = requests.findIndex(r => String(r.id) === String(id));
      const saved = requests[i];
      if (i >= 0) requests.splice(i, 1);
      renderCatalog();
      const animated = [...document.querySelectorAll('#catalogRequests > .wish-card[data-wish-id]')].filter(c => c.getAnimations().length).length;
      if (i >= 0) requests.splice(i, 0, saved);
      return animated;
    });
    check('на открытом каталоге карточки по-прежнему переезжают плавно', moved > 0, { moved });
    await p.evaluate(() => renderCatalog());

    // --- Открытие карточки нажатием
    const id = await p.evaluate(t => requests.find(r => r.title === t).id, `Желание 3 ${n}`);
    const card = p.locator(`.g-wish[data-wish-id="${id}"]`).locator('visible=true').first();
    await card.waitFor({ timeout: 20000 });
    await spy(p);
    const c = await st.ctx.newCDPSession(p);
    await c.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await p.evaluate(() => { window.__lt = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push(Math.round(e.duration)))).observe({ type: 'longtask' }); });
    await card.tap({ position: { x: 24, y: 24 } });
    await p.waitForSelector('.overlay.show .modal', { timeout: 15000 });
    const focused = await p.evaluate(() => document.getElementById('modal').contains(document.activeElement));
    check('фокус в окне карточки', focused);
    await S.settle(p, 10000, 1200); // окно догрузило данные; отложенные пересчёты тоже успели
    const lt = await p.evaluate(() => window.__lt);
    await c.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    console.log(`  открытие карточки при ×4: длинные задачи ${JSON.stringify(lt)} мс, всего ${lt.reduce((a, x) => a + x, 0)} мс (для сведения)`);
    const writes = await p.evaluate(() => window.__rootWrites.slice());
    check('без клавиатуры в стиль <html> ничего не пишется', writes.length === 0, writes);

    // --- С клавиатурой: курсор в текстовом поле окна — размер видимой области записан, после ухода из поля — снят
    const field = p.locator('#modal textarea, #modal input[type=text], #modal input:not([type])').locator('visible=true').first();
    if (await field.count()) {
      await field.focus();
      await p.waitForFunction(() => !!document.documentElement.style.getPropertyValue('--viewport-height-v54'), null, { timeout: 3000 }).catch(() => {});
      check('с курсором в поле размер видимой области записан', await p.evaluate(() => !!document.documentElement.style.getPropertyValue('--viewport-height-v54')));
      await p.evaluate(() => document.activeElement.blur());
      await p.waitForFunction(() => !document.documentElement.style.getPropertyValue('--viewport-height-v54'), null, { timeout: 4000 }).catch(() => {});
      check('после ухода из поля размер снят', await p.evaluate(() => !document.documentElement.style.getPropertyValue('--viewport-height-v54')));
    } else check('в окне карточки есть текстовое поле', false);
    await p.evaluate(() => closeModal());

    // --- Новый аудит, п. 437: клавиатура открыта (экран стал ниже, как на Android) — поле целиком видно над кнопкой,
    // прилипшей к низу окна («Далее: условия», «Отправить предложение»). Это Chromium с касаниями, не настоящий телефон.
    // Доля поля, в точках которой сверху лежит само поле; заодно — сколько в окне прилипших к низу полос.
    const shown = () => { const f = document.activeElement, r = f.getBoundingClientRect(); let hit = 0, all = 0;
      for (let y = r.top + 2; y < r.bottom - 1; y += 4) for (let x = r.left + 8; x < r.right - 8; x += 24) { all++; const e = document.elementFromPoint(x, y); if (e === f || f.contains(e)) hit++; }
      return { name: f.name, seen: all ? Math.round(100 * hit / all) : 0, bar: [...document.querySelectorAll('#modal *')].filter(e => getComputedStyle(e).position === 'sticky' && getComputedStyle(e).bottom !== 'auto' && e.getClientRects().length).length }; };
    const typeAt = async (sel, low) => {
      await p.setViewportSize({ width: 390, height: 844 });
      const f = p.locator(sel).first(); await f.scrollIntoViewIfNeeded(); await f.tap();
      await p.setViewportSize({ width: 390, height: low });
      await p.waitForFunction(() => { const f = document.activeElement, r = f.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.bottom - 3); return e === f; }, null, { timeout: 3000 }).catch(() => {});
      return { h: low, ...(await p.evaluate(shown)) };
    };
    const low = [];
    await p.evaluate(() => openRequest());
    await p.waitForSelector('#modal form [name=title]');
    for (const h of [400, 450]) low.push(await typeAt('#modal form [name=title]', h), await typeAt('#modal form [name=description]', h));
    await p.evaluate(() => showWizardStepV59(document.querySelector('#modal form'), 2, true));
    for (const h of [400, 450]) low.push(await typeAt('#modal form [name=budget]', h));
    check('новое желание на низком экране: название, пожелания и бюджет видны целиком над кнопкой', low.length === 6 && low.every(x => x.seen === 100 && x.bar > 0), low);
    // Длинное поле, которое целиком не помещается: на виду строка с курсором.
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(() => { showWizardStepV59(document.querySelector('#modal form'), 1, true); const t = document.querySelector('#modal form [name=description]'); t.style.height = '520px'; t.value = Array.from({ length: 14 }, (_, i) => 'строка ' + (i + 1)).join('\n'); t.blur(); });
    await p.locator('#modal form [name=description]').focus();
    await p.evaluate(() => { const t = document.activeElement; t.setSelectionRange(t.value.length, t.value.length); });
    await p.setViewportSize({ width: 390, height: 400 });
    // Середина последней строки текста: сверху должно лежать само поле, а не кнопка.
    const caret = () => { const t = document.activeElement, r = t.getBoundingClientRect(), c = getComputedStyle(t), lines = t.value.split('\n').length, y = r.top + parseFloat(c.paddingTop) + (lines - 0.5) * parseFloat(c.lineHeight) - t.scrollTop;
      return { y: Math.round(y), vh: innerHeight, lines, own: document.elementFromPoint(r.left + 40, y) === t, tall: r.height > innerHeight }; };
    const caretSeen = () => { const t = document.activeElement, r = t.getBoundingClientRect(), c = getComputedStyle(t); return document.elementFromPoint(r.left + 40, r.top + parseFloat(c.paddingTop) + (t.value.split('\n').length - 0.5) * parseFloat(c.lineHeight) - t.scrollTop) === t; };
    await p.waitForFunction(caretSeen, null, { timeout: 3000 }).catch(() => {});
    const line = await p.evaluate(caret);
    check('длинное поле: строка с курсором на виду, а не под кнопкой', line.tall && line.own && line.y > 0 && line.y < line.vh, line);
    await p.keyboard.type('\nпятнадцатая\nшестнадцатая\nсемнадцатая');
    await p.waitForFunction(caretSeen, null, { timeout: 3000 }).catch(() => {});
    const typed = await p.evaluate(caret);
    check('длинное поле: новая строка при вводе тоже остаётся над кнопкой', typed.lines === 17 && typed.own, typed);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(() => { document.querySelectorAll('#modal form input:not([type=checkbox]):not([type=hidden]), #modal form textarea').forEach(x => { x.value = ''; }); closeModal(); });
    await p.waitForFunction(() => !document.getElementById('overlay').classList.contains('show'), null, { timeout: 5000 }).catch(() => {});
    await p.evaluate(t => openOffer(requests.find(r => r.title === t).id), `Желание 1 ${n}`);
    await p.waitForSelector('#modal form [name=price]');
    const price = [];
    for (const h of [400, 450]) price.push(await typeAt('#modal form [name=price]', h));
    check('предложение продавца на низком экране: цена видна целиком над «Отправить предложение»', price.every(x => x.seen === 100 && x.bar > 0), price);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(() => closeModal());
    check('без ошибок страницы', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();

    // --- Экономия трафика: заранее ничего не грузим, каталог открывается по-прежнему
    const st2 = await S.openBrowser(browser, { origin, startAs: viewer, context: { viewport: { width: 390, height: 844 } } });
    await st2.ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'connection', { configurable: true, get: () => ({ saveData: true, effectiveType: '4g', addEventListener() {}, removeEventListener() {} }) }));
    const p2 = await st2.open();
    await p2.waitForFunction(t => typeof requests !== 'undefined' && requests.some(r => r.title === t), `Желание 3 ${n}`, { timeout: 20000 });
    await S.settle(p2, 10000, 1500);
    check('при экономии трафика модуль ленты заранее не грузится', await p2.evaluate(() => mode === 'home' && !window.catalogFeedV152));
    await p2.evaluate(() => navigate('catalog'));
    check('при экономии трафика лента приходит по переходу', await p2.waitForFunction(() => document.querySelector('#catalogRequests > .wcard-v152'), null, { timeout: 15000 }).then(() => true, () => false));
    await st2.ctx.close();
  } catch (e) { check('сценарий без исключений', false, String(e.message || e)); }
  finally { await browser.close(); server.close?.(); }
  console.log(failed ? `longtask_v164: не пройдено ${failed}` : 'longtask_v164: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
