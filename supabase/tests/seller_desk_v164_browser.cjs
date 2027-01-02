// ГИММИ 164 (новый аудит, группа «Кабинет продавца»): пп. 496–499, 504, 506, 592, 612, 614. Только локальный стенд, Chromium.
// Запуск: STAND_DB=gimi_ci STAND_PORT=8793 node supabase/tests/seller_desk_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.STAND_PORT || process.env.PORT || 8793), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shot = async (page, name) => { if (process.env.SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const one = sql => admin(sql).trim().split('\n').filter(Boolean).pop() || '';
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const ready = page => page.waitForFunction(() => !!user && typeof profile !== 'undefined' && !!profile);
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null, part = n => !only || only.has(n);

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch(), n = Date.now() % 1e6;
  try {
    const buyer = S.addUser('sd_b' + n), seller = S.addUser('sd_s' + n);

    /* ── 497: «Сохранить» срабатывает с первого раза после ввода города ── */
    if (part('497')) for (const touch of [true, false]) {
      const tag = touch ? 'касание' : 'мышь';
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller, desktop: !touch, context: touch ? phone : { viewport: { width: 1280, height: 800 } } }), page = await st.open('');
      await ready(page);
      await page.evaluate(() => loadCitiesV157());
      const press = async box => { const x = box.x + box.width / 2, y = box.y + box.height / 2; if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y, { delay: 80 }); };
      const place = () => page.locator('#modal form button:not([type=button]):visible').first().boundingBox();
      for (const [name, open] of [
        ['подписка', () => openSubscriptionEditor()],
        ['профиль', () => openEditProfile()],
        ['желание', () => openRequestEditor()]
      ]) {
        await page.evaluate(open);
        if (name === 'желание') { // город — на втором шаге формы
          await page.fill('#modal [name=title]', 'Велосипед горный');
          await page.selectOption('#modal [name=categoryParent]', { label: 'Телефоны и аксессуары' }).catch(() => page.selectOption('#modal [name=categoryParent]', { index: 1 }));
          await page.locator('#modal button', { hasText: 'Далее: условия' }).click();
        }
        const city = page.locator('#modal form [name=city]').first();
        await city.waitFor();
        await city.click(); await city.fill('');
        // Начало названия: список раскрыт — форма под ним не двигается.
        await city.pressSequentially('Екатер', { delay: 15 });
        await until(page, () => !!document.querySelector('#modal .directory-options:not([hidden]) .directory-option'));
        const open1 = await page.evaluate(() => { const l = document.querySelector('#modal .directory-options:not([hidden])'), m = document.getElementById('modal'), b = l.getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + 20); return { pos: getComputedStyle(l).position, inside: b.left >= 0 && b.right <= innerWidth, hit: l.contains(hit), scroll: m.scrollTop }; });
        check(`497, ${tag}, ${name}: список лежит поверх формы и не обрезан`, open1.pos === 'absolute' && open1.inside && open1.hit, open1);
        check(`497, ${tag}, ${name}: раскрытый список не сдвигает кнопку в форме`, await page.evaluate(() => { const l = document.querySelector('#modal .directory-options:not([hidden])'), h = document.querySelector('#modal form').offsetHeight; l.hidden = true; const h2 = document.querySelector('#modal form').offsetHeight; l.hidden = false; return h === h2; }));
        // Точное название: список закрыт, в поле галочка.
        await city.pressSequentially('инбург', { delay: 15 });
        check(`497, ${tag}, ${name}: точное название закрывает список и ставит галочку`, await until(page, () => { const w = document.querySelector('#modal form [name=city]').closest('.directory-picker'); return w.querySelector('.directory-options').hidden && 'settled' in w.dataset; }, null, 3000));
        await page.evaluate(() => { window.__sent = 0; document.querySelector('#modal form').noValidate = true; document.querySelector('#modal form').addEventListener('submit', e => { e.preventDefault(); e.stopImmediatePropagation(); window.__sent++; }, { capture: true }); });
        await page.locator('#modal form button:not([type=button]):visible').first().scrollIntoViewIfNeeded();
        await press(await place());
        check(`497, ${tag}, ${name}: одно нажатие отправляет форму`, await until(page, () => window.__sent === 1, null, 1500), await page.evaluate(() => window.__sent));
        // И с раскрытым списком (город не из справочника целиком): нажатие на кнопку тоже не теряется.
        await city.click(); await city.fill('Екатер');
        await until(page, () => !!document.querySelector('#modal .directory-options:not([hidden]) .directory-option'));
        const free = await page.evaluate(() => { const b = [...document.querySelectorAll('#modal form button:not([type=button])')].find(b => b.offsetParent), r = b.getBoundingClientRect(); for (let y = r.top + 4; y < r.bottom - 2; y += 4) { const e = document.elementFromPoint(r.left + r.width / 2, y); if (e === b || b.contains(e)) return { x: r.left + r.width / 2, y, width: 0, height: 0 }; } return null; });
        if (free) { await press(free); check(`497, ${tag}, ${name}: нажатие при открытом списке не теряется`, await until(page, () => window.__sent === 2, null, 1500), await page.evaluate(() => window.__sent)); }
        await page.evaluate(() => closeModal());
      }
      // Марка: код у полей общий. Точное название закрывает список, а пока есть варианты длиннее — список остаётся, но форму не двигает.
      await page.evaluate(() => { openRequestEditor(); const f = document.querySelector('#modal form'), box = document.createElement('div'); box.innerHTML = '<input class="field" id="brandProbe" data-directory="brand" data-category="Телефоны и аксессуары">'; f.prepend(box); });
      await until(page, () => !!document.querySelector('#brandProbe')?.dataset.directoryReady);
      const brand = page.locator('#brandProbe'); await brand.click();
      check(`497, ${tag}: марка — полный список поверх формы`, await until(page, () => { const l = document.querySelector('#brandProbe').closest('.directory-picker').querySelector('.directory-options'); return !l.hidden && getComputedStyle(l).position === 'absolute' && l.querySelectorAll('.directory-option').length > 5; }));
      await brand.fill('Samsung');
      check(`497, ${tag}: точная марка закрывает список и ставит галочку`, await until(page, () => { const w = document.querySelector('#brandProbe').closest('.directory-picker'); return w.querySelector('.directory-options').hidden && 'settled' in w.dataset; }, null, 3000));
      await brand.fill('Sams');
      check(`497, ${tag}: поправил название — галочка ушла, список снова открыт`, await until(page, () => { const w = document.querySelector('#brandProbe').closest('.directory-picker'); return !w.querySelector('.directory-options').hidden && !('settled' in w.dataset); }, null, 3000));
      await shot(page, `497-${touch ? 390 : 1280}`);
      await page.evaluate(() => closeModal());
      check(`497, ${tag}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors);
      await st.close?.();
    }

    /* ── 498: «Спрос» — первыми желания без твоей цены ── */
    const wish = (title, category, city, budget, age = 1, who = buyer) => one(`set session_replication_role=replica; insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,created_at)
      values (${q(who.id)},${q(title)},'',${q(category)},${q(city)},${budget},now()+interval '30 days','open',now()-interval '${age} hours') returning id`);
    const offerOf = (id, who, price) => one(`set session_replication_role=replica; insert into public.offers (request_id,seller_id,price,description) values (${q(id)},${q(who.id)},${price},'Готов сделать') returning id`);
    const subscribe = (who, category, city) => admin(`insert into public.seller_subscriptions (seller_id,category,city) values (${q(who.id)},${q(category)},${q(city)})`);
    const clean = () => admin(`set session_replication_role=replica; delete from public.offers where seller_id in (select id from public.profiles where id in (${q(seller.id)})); update public.requests set status='closed' where status='open'; delete from public.seller_subscriptions where seller_id=${q(seller.id)}`);
    const swipe = async (page, sel, dx) => { // настоящее касание: pointer-события с pointerType=touch
      // сайт до 1,3 с держит место страницы после закрытия окна и отпускает, когда человек прокручивает сам (ux-v87.js)
      await page.evaluate(s => { document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true })); document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }); }, sel);
      // палец ставим, когда строка на месте и ничем не закрыта (окно уже уехало, прокрутка закончилась)
      await until(page, s => { const c = document.querySelector(s), b = c.getBoundingClientRect(), k = [b.top, b.height, scrollY].join(), same = window.__still === k; window.__still = k; if (b.top < 0 || b.bottom > innerHeight) { c.scrollIntoView({ block: 'center', behavior: 'instant' }); return false; } return same && c.contains(document.elementFromPoint(b.left + b.width / 2, b.top + 14)); }, sel);
      const box = await page.locator(sel).first().boundingBox(), y = box.y + 14, x = box.x + box.width / 2;
      const cdp = await page.context().newCDPSession(page), send = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: at, y }] });
      await send('touchStart', x); for (let i = 1; i <= 8; i++) await send('touchMove', x + dx * i / 8); await send('touchEnd', x + dx); await cdp.detach();
    };
    if (part('498')) {
      clean();
      subscribe(seller, 'Мебель', ''); subscribe(seller, 'Компьютеры', 'Пермь');
      const old1 = wish('Стол с моей ценой', 'Мебель', 'Пермь', 9000, 1), old2 = wish('Шкаф с моей ценой', 'Мебель', 'Пермь', 19000, 2);
      const fresh = [['Кресло новое', 'Мебель', 'Казань', 12000, 200], ['Ноутбук для учёбы', 'Ноутбуки', 'Пермь', 45000, 300], ['Комод светлый', 'Шкафы и комоды', 'Омск', 7000, 400]].map(a => wish(...a));
      offerOf(old1, seller, 8000); offerOf(old2, seller, 18000);
      for (const [w, h] of [[390, 844], [320, 640], [1280, 800]]) {
        const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller, desktop: w > 700, context: w > 700 ? { viewport: { width: w, height: h } } : { ...phone, viewport: { width: w, height: h } } }), page = await st.open('');
        await ready(page); await page.evaluate(() => refreshAll()); await page.evaluate(() => openSellerMatches());
        await until(page, () => document.querySelectorAll('#matchingRequests .demand-v164 [data-action="demand-offer"]').length === 3 && /Ты будешь первым/.test(document.getElementById('matchingRequests').textContent));
        const view = await page.evaluate(() => { scrollTo(0, 0); const cards = [...document.querySelectorAll('#matchingRequests>.demand-v164 .g-wish')]; return { titles: cards.map(c => c.querySelector('.match-title-v159').textContent), bottom: Math.round(cards.at(-1).getBoundingClientRect().bottom), nav: Math.round(document.querySelector('.bottom-nav,.bottomnav,nav.nav')?.getBoundingClientRect().top || innerHeight), wide: document.documentElement.scrollWidth <= innerWidth + 1, tools: document.querySelector('#matches .match-controls').hidden, done: document.querySelector('#demandDoneV164')?.open, sum: document.querySelector('#demandDoneV164 summary')?.textContent, why: document.querySelectorAll('#matches .match-tags').length, page: document.documentElement.scrollHeight }; });
        check(`498, ${w}: сверху только желания без моей цены`, view.titles.length === 3 && !view.titles.some(t => /с моей ценой/.test(t)), view);
        if (w === 390) check('498, 390: три новых желания видны без прокрутки', view.bottom <= Math.min(844, view.nav), view);
        check(`498, ${w}: отвеченные — под свёрнутой строкой, поиска нет, меток причины нет, экран не шире окна`, view.done === false && /Уже предложил · 2/.test(view.sum) && view.tools && !view.why && view.wide, view);
        await shot(page, `498-${w}`);
        if (w === 390) {
          await page.click('#demandDoneV164 summary');
          check('498: в «Уже предложил» — своя цена, состояние и чат', await page.evaluate(() => { const t = document.querySelector('#demandDoneV164').textContent; return /8\s000/.test(t) && /Ожидает решения/.test(t) && document.querySelectorAll('#demandDoneV164 [data-action="demand-chat"]').length === 2; }));
          // причина — внутри желания
          await page.locator('#matchingRequests .match-title-v159', { hasText: 'Ноутбук' }).click();
          check('498: причина подбора — внутри желания (подписка на весь раздел)', await until(page, () => /Подписка: Компьютеры · Пермь/.test(document.querySelector('#modal #demandWhyV164')?.textContent || '')), await page.evaluate(() => document.querySelector('#modal #demandWhyV164')?.textContent));
          await shot(page, '498-why'); await page.evaluate(() => closeModal());
          // прежние окна открываются из «Ещё»
          for (const [go, want] of [['queue', /Желания для тебя/], ['hidden', /Скрытое/], ['discovery', /подборк/i], ['auctions', /торги/i]]) {
            await page.evaluate(() => { document.getElementById('matchMoreV164').open = true; });
            await page.click(`#matchMoreV164 [data-go="${go}"]`);
            check(`498: «Ещё» → ${go}`, await until(page, src => new RegExp(src, 'i').test((document.querySelector('.overlay.show .modal') || document.querySelector('.page.active')).textContent), want.source));
            await S.settle(page, 4000, 300); // окно могло ещё догружаться
            await page.evaluate(() => { closeModal(); if (mode !== 'matches') return openSellerMatches(); });
            await until(page, () => document.querySelectorAll('#matchingRequests [data-action="demand-offer"]').length === 3);
          }
          // сдвиг влево — скрыть и вернуть
          await page.evaluate(() => scrollTo(0, 0));
          await swipe(page, '#matchingRequests .g-wish[data-id]', -190);
          check('498: сдвиг влево скрывает желание', await until(page, () => document.querySelectorAll('#matchingRequests [data-action="demand-offer"]').length === 2));
          await page.locator('button', { hasText: /^Вернуть$/ }).last().click();
          check('498: «Вернуть» возвращает строку', await until(page, () => document.querySelectorAll('#matchingRequests [data-action="demand-offer"]').length === 3));
          // короткий сдвиг ничего не делает, касание после него открывает желание как обычно
          await swipe(page, '#matchingRequests .g-wish[data-id]', -40);
          check('498: короткий сдвиг ничего не делает', await page.evaluate(() => document.querySelectorAll('#matchingRequests [data-action="demand-offer"]').length === 3 && !document.querySelector('.overlay.show')));
          await swipe(page, '#matchingRequests .g-wish[data-id]', 190);
          check('498: сдвиг вправо открывает цену', await until(page, () => !!document.querySelector('.overlay.show #modal [name=price]')));
          await page.evaluate(() => closeModal());
          // ответил — строка ушла вниз, своё предложение входит в число
          offerOf(fresh[0], seller, 11000);
          await page.evaluate(() => refreshAll());
          check('498: ответил — строка ушла в «Уже предложил»', await until(page, () => document.querySelectorAll('#matchingRequests [data-action="demand-offer"]').length === 2 && /Уже предложил · 3/.test(document.querySelector('#demandDoneV164 summary').textContent)));
          admin(`set session_replication_role=replica; delete from public.offers where request_id=${q(fresh[0])}`);
        }
        check(`498, ${w}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors);
        await st.close?.();
      }
    }

    /* ── 499: по подписке пусто — где желания есть сейчас ── */
    if (part('499')) {
      clean();
      subscribe(seller, 'Велосипеды', 'Пермь');
      wish('Велосипед горный', 'Велосипеды', 'Екатеринбург', 20000); wish('Велосипед детский', 'Велосипеды', 'Екатеринбург', 8000); wish('Велосипед складной', 'Велосипеды', 'Челябинск', 15000);
      wish('Ракетка', 'Теннис и ракетки', 'Пермь', 3000); wish('Мяч футбольный', 'Спорт', 'Пермь', 1000);
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller, context: phone }), page = await st.open('');
      await ready(page); await page.evaluate(() => refreshAll()); await page.evaluate(() => openSellerMatches());
      check('499: сказано прямо «Пермь: пока тихо»', await until(page, () => /Пермь: пока тихо/.test(document.getElementById('matchingRequests').textContent)));
      check('499: до трёх расширений', await until(page, () => { const n = document.querySelectorAll('.demand-wider-v164 li').length; return n >= 2 && n <= 3; }), await page.evaluate(() => document.getElementById('matchingRequests').textContent));
      const wide = await page.evaluate(() => ({ rows: [...document.querySelectorAll('.demand-wider-v164 li')].map(li => li.textContent.replace(/\s+/g, ' ').trim()), tools: document.querySelector('#matches .match-controls').hidden, box: document.getElementById('matchDemandBoxV164').hidden, empty: /Совпадений по запросу|Аналитика появится/.test(document.getElementById('matches').textContent), fresh: document.querySelectorAll('.demand-quiet-v164 .demand-v164 [data-action="demand-offer"]').length }));
      check('499: первым — ближайший город с верным числом', /Велосипеды · Екатеринбург ?2 желания/.test(wide.rows[0]), wide);
      check('499: вся страна — со своим числом', wide.rows.some(r => /Велосипеды · вся Россия ?3 желания/.test(r)), wide);
      check('499: поиска, сортировки и пустых рамок нет, два свежих желания показаны', wide.tools && wide.box && !wide.empty && wide.fresh === 2, wide);
      await shot(page, '499');
      for (let i = 0; i < wide.rows.length; i++) {
        const want = Number(/(\d+) желан/.exec(wide.rows[i])[1]);
        await page.locator('.demand-wider-v164 [data-action="demand-look"]').nth(i).click();
        check(`499: расширение ${i + 1} открывает каталог с тем же числом`, await until(page, n => mode === 'catalog' && [...document.querySelectorAll('#catalogRequests [data-wish-id]')].filter(x => x.offsetParent).length === n, want), await page.evaluate(() => document.querySelectorAll('#catalogRequests [data-wish-id]').length));
        await page.evaluate(() => { clearCatalogSearchV57(''); return openSellerMatches(); });
        await until(page, () => document.querySelectorAll('.demand-wider-v164 li').length >= 2);
      }
      await page.locator('.demand-wider-v164 [data-action="demand-add"]').first().click();
      check('499: «Добавить» создаёт подписку, список сразу заполнен', await until(page, () => document.querySelectorAll('#matchingRequests [data-action="demand-offer"]').length === 2 && /Ждут твоей цены · 2/.test(document.getElementById('matchHeadV164').textContent)) && one(`select count(*) from public.seller_subscriptions where seller_id=${q(seller.id)} and category='Велосипеды' and city='Екатеринбург'`) === '1');
      admin(`update public.requests set status='closed' where status='open'`);
      await page.evaluate(() => refreshAll());
      check('499: желаний нет нигде — предложены уведомления', await until(page, () => !!document.querySelector('#matchingRequests [data-action="demand-notify"]')), await page.evaluate(() => document.getElementById('matchingRequests').textContent));
      check('499: ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
      await st.close?.();
    }

    /* ── 496: гость видит спрос до регистрации ── */
    if (part('496')) {
      clean();
      wish('Диван угловой', 'Диваны и кресла', 'Пермь', 40000); wish('Шкаф-купе', 'Мебель', 'Пермь', 25500); wish('Уборка квартиры', 'Уборка', 'Пермь', 3200); wish('Кресло-качалка', 'Мебель', 'Омск', 9000);
      for (const w of (process.env.W || "390,320,1280").split(",").map(Number)) {
        const guest = S.addUser('g496' + w + Date.now() % 1e6, 'Гость');
        admin(`update public.profiles set city='' where id=${q(guest.id)}`);
        const st = await S.openBrowser(browser, { origin: ORIGIN, desktop: w > 700, context: w > 700 ? { viewport: { width: w, height: 800 } } : { ...phone, viewport: { width: w, height: w === 320 ? 640 : 844 } } }), page = await st.open('');
        await page.waitForFunction(() => typeof navigate === 'function' && typeof openOffer === 'function'); await page.evaluate(() => navigate('sellers'));
        await page.click('[data-s-start-v100]');
        check(`496, ${w}: «Выбрать категории» открывает разделы, а не вход`, await until(page, () => /2 желания|4 желания/.test(document.querySelector('[data-seller-start-v158]')?.textContent || '') && !document.querySelector('#modal form.auth-form-v65')), await page.evaluate(() => document.getElementById('modal').textContent.slice(0, 300)));
        await page.fill('[data-seller-start-v158] [name=city]', 'Пермь'); await page.locator('[data-seller-start-v158] [name=city]').blur();
        check(`496, ${w}: сводка считает по городу`, await until(page, () => /3 желания на 68\s700\s₽ ждут цены/.test(document.querySelector('[data-seller-start-sum]').textContent)), await page.evaluate(() => document.querySelector('[data-seller-start-sum]').textContent));
        const tiles = await page.evaluate(() => [...document.querySelectorAll('.seller-tile-v164')].map(x => ({ t: x.textContent.replace(/\s+/g, ' ').trim(), svg: x.querySelector('svg')?.innerHTML })));
        check(`496, ${w}: первыми разделы, где желаний больше; у каждого свой значок`, tiles.length === 24 && /Мебель ?2 желания/.test(tiles[0].t) && /Услуги ?1 желание/.test(tiles[1].t) && /пока нет/.test(tiles[2].t) && tiles.every(x => x.svg) && new Set(tiles.map(x => x.svg)).size >= 21, { n: tiles.length, first: tiles.slice(0, 3).map(x => x.t), icons: new Set(tiles.map(x => x.svg)).size });
        const bar = await page.evaluate(() => { const b = document.querySelector('.seller-bar-v164 [type=submit]').getBoundingClientRect(); return { bottom: Math.round(b.bottom), h: innerHeight, x: document.documentElement.scrollWidth <= innerWidth + 1 && document.getElementById('modal').scrollWidth <= document.getElementById('modal').clientWidth + 1 }; });
        check(`496, ${w}: «Показать желания» видна без прокрутки, экран не шире окна`, bar.bottom <= bar.h && bar.x, bar);
        await shot(page, `496-${w}`);
        await page.locator('.seller-tile-v164', { hasText: 'Мебель' }).click();
        check(`496, ${w}: сводка меняется с выбором`, await until(page, () => /2 желания на 65\s500\s₽ ждут цены/.test(document.querySelector('[data-seller-start-sum]').textContent)));
        await page.locator('.seller-tile-v164', { hasText: 'Услуги' }).click();
        check(`496, ${w}: два раздела вместе`, await until(page, () => /3 желания на 68\s700\s₽ ждут цены/.test(document.querySelector('[data-seller-start-sum]').textContent)));
        await page.click('[data-seller-start-v158] [type=submit]');
        check(`496, ${w}: список желаний — без входа`, await until(page, () => document.querySelectorAll('[data-seller-start-done-v158] li').length === 3 && !user));
        await shot(page, `496-list-${w}`);
        if (w === 390) { // подписка — только если гость нажал «Предложить» или «Получать»
          check('496: до «Предложить» выбор лежит только на телефоне', await page.evaluate(() => { const v = JSON.parse(localStorage.getItem('gimi-seller-pick-v164')); return v.go === false && v.city === 'Пермь' && v.cats.length === 2; }));
        }
        await page.locator('[data-action="seller-start-offer-v158"]').first().click();
        await page.waitForSelector('#modal form [name=price]'); // гость сначала заполняет предложение, вход — при отправке
        await page.fill('#modal form [name=price]', '2500'); await page.fill('#modal form textarea[name=description]', 'Сделаю аккуратно и в срок'); await page.click('#modal form button[type=submit]');
        check(`496, ${w}: вход просят на «Предложить» и говорят про подписки`, await until(page, () => /сохраним подписками: .*Пермь/.test(document.querySelector('#modal .auth-draft-v113')?.textContent || '')), await page.evaluate(() => document.getElementById('modal').textContent.slice(0, 400)));
        await page.fill('#modal input[name=email]', guest.email); await page.fill('#modal input[name=password]', 'secret-password'); await page.click('#modal button[type=submit][value=login]');
        check(`496, ${w}: после входа разделы и город стали подписками`, await until(page, () => subscriptions.length === 2) && one(`select string_agg(category||'/'||city, ',' order by category) from public.seller_subscriptions where seller_id=${q(guest.id)}`) === 'Мебель/Пермь,Услуги/Пермь', one(`select string_agg(category||'/'||city, ',') from public.seller_subscriptions where seller_id=${q(guest.id)}`));
        check(`496, ${w}: город второй раз не спрашиваем — он уже в профиле, выбор с телефона убран`, one(`select city from public.profiles where id=${q(guest.id)}`) === 'Пермь' && await page.evaluate(() => !localStorage.getItem('gimi-seller-pick-v164')));
        check(`496, ${w}: открыта форма предложения того же желания, анкеты нет`, await until(page, () => !!document.querySelector('.overlay.show #modal [name=price]')), await page.evaluate(() => document.getElementById('modal').textContent.slice(0, 200)));
        check(`496, ${w}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors);
        await st.close?.();
      }
    }

    /* ── 504: карточка магазина, девять плиток, все прежние инструменты на месте ── */
    const shopOf = (who, name, city = '') => one(`insert into hochu_growth_private.shops(owner_id,name,url,city) values (${q(who.id)},${q(name)},'https://shop.example/',${q(city)}) returning id`);
    const plan = (who, name = 'business') => admin(`insert into hochu_social_private.licenses(user_id,plan,valid_until,reason) values (${q(who.id)},${q(name)},now()+interval '30 days','Стенд: проверка кабинета') on conflict(user_id) do update set plan=excluded.plan,valid_until=excluded.valid_until`);
    const goods = (shop, list) => { for (const [sku, title, price, stock = 3, category = 'Велосипеды'] of list) admin(`insert into hochu_growth_private.products(shop_id,sku,title,category,brand,price,stock,url,active) values (${q(shop)},${q(sku)},${q(title)},${q(category)},'',${price},${stock},'https://shop.example/${sku}',true)`); };
    const modalText = page => page.evaluate(() => document.getElementById('modal').textContent.replace(/\s+/g, ' '));
    if (part('504')) {
      S.admin(`update gimmi_v156_private.flags set enabled=true,needs_edition=false where key='platform_paid_sale'`);
      const boss = S.addUser('boss' + Date.now() % 1e6), helper = S.addUser('help' + Date.now() % 1e6); plan(boss);
      const shop = shopOf(boss, 'Велосити', 'Пермь'); goods(shop, [['a1', 'Велосипед горный', 32000], ['a2', 'Шлем', 2800]]);
      admin(`insert into hochu_social_private.team(shop_id,user_id,role,status) values (${q(shop)},${q(helper.id)},'manager','active')`);
      const OLD_SHOP = ['editGrowthShop', 'openShopCatalog', 'openCatalogQuotes', 'issueShopKey', 'openCatalogImport', 'openStorefrontSettings', 'openShopTeam', 'openShopTasks', 'openAiSeller', 'openBusinessRules', 'openQualifiedLeads', 'openRecurringCustomers', 'openCampaigns'];
      for (const w of [390, 320, 1280]) {
        const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: boss, desktop: w > 700, context: w > 700 ? { viewport: { width: w, height: 800 } } : { ...phone, viewport: { width: w, height: w === 320 ? 640 : 844 } } }), page = await st.open('');
        await ready(page); await page.waitForFunction(() => paidSaleV164(), null, {timeout:15000}); await page.evaluate(() => openSellerCabinetV36());
        check(`504, ${w}: карточка магазина с товарами`, await until(page, () => /Велосити.*Владелец · 2 товара · витрина закрыта/.test(document.querySelector('[data-desk-shop]')?.textContent || '')), await modalText(page));
        const view = await page.evaluate(() => { const m = document.getElementById('modal'), t = [...m.querySelectorAll('.desk-tile-v164')]; return { names: t.map(x => x.lastChild.textContent), team: t[3].querySelector('i')?.textContent, all: Math.round(m.querySelector('.desk-all-v164 summary').getBoundingClientRect().bottom), h: innerHeight, open: m.querySelector('.desk-all-v164').open, soon: m.querySelector('.desk-soon-v164').textContent, wide: m.scrollWidth <= m.clientWidth + 1 && t.every(x => x.scrollWidth <= x.clientWidth + 1), tabs: (() => { const n = m.querySelector('.seller-tabs-v157'); return n.scrollWidth <= n.clientWidth + 1; })() }; });
        check(`504, ${w}: девять плиток, на «Команде» живое число, «Интеграции» — строкой «Скоро»`, view.names.join('|') === 'Подписки|Шаблоны|Статистика|Команда|Торги|Скидки|Карта спроса|Табличка на кассу|Проверка' && view.team === '1' && /Скоро/.test(view.soon) && !view.open && view.wide && view.tabs, view);
        if (w === 390) check('504, 390: магазин, плитки и «Все инструменты» — на одном экране', view.all <= view.h, view);
        await shot(page, `504-${w}`);
        if (w === 390) {
          /* Прежние пункты: их названия и действия берём из того же меню, откуда их брало старое окно. */
          const old = await page.evaluate(() => { const t = document.createElement('template'); t.innerHTML = fullProfileMenuV36((l, a) => `<i data-a="${a}">${l}</i>`); return [...t.content.querySelectorAll('.profile-group')].filter(g => ['🎯 Продажи', '🏪 Магазин', '📊 Аналитика', '📣 Продвижение', '⭐ Тарифы'].includes(g.querySelector('summary').dataset.profileGroup)).flatMap(g => [...g.querySelectorAll('i[data-a]')].map(x => [x.dataset.a, x.textContent])); });
          const have = await page.evaluate(() => [...document.querySelectorAll('.desk-all-v164 [data-on-click]')].map(b => b.dataset.onClick));
          check(`504: все ${old.length} прежних пунктов — в «Все инструменты»`, old.length >= 19 && old.every(([a]) => have.includes(a)), { old: old.length, lost: old.filter(([a]) => !have.includes(a)) });
          const dead = [];
          for (const [action, name] of old) {
            await S.settle(page, 4000, 300); // прежнее окно могло ещё догружаться и открыться поверх кабинета
            await page.evaluate(() => closeModal()); await until(page, () => !document.getElementById('overlay').classList.contains('show')); await page.evaluate(() => openSellerCabinetV36());
            const from = await page.evaluate(a => { document.querySelector('.desk-all-v164').open = true; const b = document.querySelector(`.desk-all-v164 [data-on-click="${CSS.escape(a)}"]`); b.closest('details').open = true; window.fromMode = mode; window.fromWindow = document.getElementById('modal').firstElementChild; b.click(); return true; }, action).catch(e => String(e));
            if (from !== true || !await until(page, () => mode !== window.fromMode || document.getElementById('modal').firstElementChild !== window.fromWindow, null, 12000)) dead.push(name + (from === true ? '' : ': ' + from));
          }
          check('504: каждый прежний пункт открывается по новому пути', !dead.length, dead);
          await page.evaluate(() => { closeModal(); return openSellerCabinetV36(); });
          await until(page, () => !!document.querySelector('[data-action="desk-shop"][data-id]')); await page.click('[data-action="desk-shop"][data-id]');
          await until(page, () => !!document.querySelector('.desk-store-v164'));
          const fns = await page.evaluate(() => [...document.querySelectorAll('.desk-store-v164 [data-fn]')].map(b => b.dataset.fn));
          check('504: в окне «Мой магазин» — всё о магазине из двух прежних окон', OLD_SHOP.every(f => fns.includes(f)) && /Тарифы/.test(await modalText(page)) && /Отчёт для производителя/.test(await modalText(page)), { lost: OLD_SHOP.filter(f => !fns.includes(f)) });
          await shot(page, '504-shop');
          const broken = [];
          for (const fn of OLD_SHOP.filter(f => f !== 'issueShopKey')) {
            await page.evaluate(() => openBusinessHub()); await until(page, () => !!document.querySelector('.desk-store-v164'));
            await page.click(`.desk-store-v164 [data-fn="${fn}"]`);
            if (!await until(page, () => !document.querySelector('.desk-store-v164') && !document.querySelector('#growthPanel.loader') && !/Нет доступа|Неизвестн/.test(document.getElementById('modal').textContent))) broken.push(fn + ': ' + (await modalText(page)).slice(0, 120));
          }
          check('504: каждое действие магазина открывает своё окно', !broken.length, broken);
          await page.evaluate(() => { closeModal(); return openSellerCabinetV36(); }); await until(page, () => !!document.querySelector('[data-action="desk-shop"][data-id]'));
          await page.click('.desk-tile-v164[data-fn=team]');
          check('504: «Команда» — в одно нажатие', await until(page, () => /Тест help\d+/.test(document.getElementById('modal').textContent)), await modalText(page));
          await page.evaluate(() => { closeModal(); return openSellerCabinetV36(); }); await page.click('.desk-all-v164>summary'); await page.click('[data-action="desk-who"]');
          await page.fill('.seller-form-v101 [name=name]', 'Велосити Пермь'); await page.locator('.seller-form-v101 [value=business]').check({ force: true }); await page.click('.seller-form-v101 [type=submit]');
          check('504: имя, город и тип продавца меняются из «Все инструменты»', await until(page, () => profile.seller_type === 'business' && profile.display_name === 'Велосити Пермь') && one(`select seller_type from public.profiles where id=${q(boss.id)}`) === 'business');
        }
        /* Аудит 116, п. 665: «Мой магазин» — список: слева название, справа состояние из того же ответа сервера */
        await page.evaluate(() => { closeModal(); return openBusinessHub(); }); await until(page, () => !!document.querySelector('.desk-store-v164'));
        const list = await page.evaluate(() => { const m = document.getElementById('modal'), r = [...m.querySelectorAll('.g-set-row')], at = f => m.querySelector(`[data-fn=${f}] .g-set-state`)?.textContent; return { low: r.filter(x => x.getBoundingClientRect().height < 44).length, n: r.length, buttons: m.querySelectorAll('.desk-store-v164 .btn').length, goods: at('openShopCatalog'), store: at('openStorefrontSettings'), team: at('openShopTeam'), plan: at('openBusinessPlans'), site: m.querySelector('a.g-set-row[href="https://shop.example/"][target=_blank]')?.innerText.replace(/\s+/g, ' ').trim(), cut: r.filter(x => x.scrollWidth > x.clientWidth + 1).length }; });
        check(`665, ${w}: строки не ниже 44, состояние товаров, витрины и команды верное, сайт — в новой вкладке`, list.n >= 17 && !list.low && !list.cut && !list.buttons && list.goods === '2 товара' && list.store === 'нет' && list.team === '1 человек' && list.plan === 'твой: Для бизнеса' && list.site === 'Сайт магазина новая вкладка', list);
        await shot(page, `665-${w}`);
        check(`504, ${w}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors); await st.close?.();
      }
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: helper, context: phone }), page = await st.open('');
      await ready(page); await page.waitForFunction(() => paidSaleV164(), null, {timeout:15000}); await page.evaluate(() => openBusinessHub()); await until(page, () => !!document.querySelector('.desk-store-v164'));
      const mine = await page.evaluate(() => ({ fns: [...document.querySelectorAll('.desk-store-v164 [data-fn]')].map(b => b.dataset.fn), text: document.getElementById('modal').textContent }));
      check('592: сотруднику — только разрешённые кнопки и «Менеджер · в команде»', /Менеджер · в команде/.test(mine.text) && mine.fns.sort().join() === ['openAiSeller', 'openCatalogImport', 'openQualifiedLeads', 'openRecurringCustomers', 'openShopTasks', 'openShopTeam'].join(), mine);
      await st.close?.();
    }
    S.admin(`update gimmi_v156_private.flags set enabled=false,needs_edition=true where key='platform_paid_sale'`);
    /* ── 592, 506: команда — строками, приглашение ссылкой, выход, роли и русские слова ── */
    if (part('592')) {
      const n = Date.now() % 1e6, boss = S.addUser('chief' + n), clerk = S.addUser('clerk' + n); plan(boss);
      const shop = shopOf(boss, 'Велосити', 'Пермь');
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: boss, context: phone }), page = await st.open('');
      await ready(page); await page.evaluate(id => openShopTeam(id), shop);
      await until(page, () => !!document.querySelector('[data-action=crew-link]')); await page.click('[data-action=crew-link]');
      const link = await until(page, () => /\?team=[0-9a-f]{64}$/.test(document.querySelector('[data-crew-link] input')?.value || '')) && await page.inputValue('[data-crew-link] input');
      check('506: приглашение — одной кнопкой с готовой ссылкой', !!link && !/ID|профиль сотрудника/.test(await page.evaluate(() => document.querySelector('.crew-link-v164').innerText)), link); await shot(page, '592-link');
      const guest = await S.openBrowser(browser, { origin: ORIGIN, context: phone }), g = await guest.open(new URL(link).search);
      check('592: гость по ссылке видит, зачем входить', await until(g, () => /Тебя зовут в команду магазина/.test(document.getElementById('modal').textContent)));
      await g.fill('#modal [name=email]', clerk.email); await g.fill('#modal [name=password]', 'secret-password'); await g.click('#modal button[type=submit][value=login]');
      check('592: после входа — магазин и роль, ничего не принято само', await until(g, () => /Велосити/.test(document.getElementById('modal').textContent) && !!document.querySelector('[data-action=crew-join]')) && one(`select count(*) from hochu_social_private.team where shop_id=${q(shop)}`) === '0', await modalText(g));
      await g.click('[data-action=crew-join]');
      check('592: вступил — «Менеджер · в команде», ссылка из адреса убрана', await until(g, () => /Менеджер · в команде/.test(document.getElementById('modal').textContent)) && !/team=/.test(g.url()), await modalText(g));
      await page.evaluate(id => openShopTeam(id), shop); await until(page, () => !!document.querySelector('.crew-row-v164'));
      const row = await page.evaluate(() => { const r = document.querySelector('.crew-row-v164'); return { text: r.querySelector('summary').innerText, h: r.getBoundingClientRect().height, shut: !r.open, del: !!r.querySelector('[data-action=crew-remove]'), all: document.getElementById('modal').textContent }; });
      check('506: сотрудник — одной строкой, удаление внутри строки, слов manager и active нет', /Менеджер/.test(row.text) && row.h <= 64 && row.shut && row.del && !/\b(manager|active|pending|viewer)\b/.test(row.all), row); await shot(page, '592-team');
      await page.click('.crew-row-v164>summary'); await shot(page, '592-row'); await page.click('[data-action=crew-role]');
      check('592: понижение — сразу', await until(page, () => /Наблюдатель/.test(document.querySelector('.crew-row-v164 summary')?.textContent || '')) && one(`select role from hochu_social_private.team where shop_id=${q(shop)}`) === 'viewer');
      await page.click('.crew-row-v164>summary'); await page.click('[data-action=crew-role]');
      check('592: повышение ждёт согласия, прежняя роль видна', await until(page, () => /Наблюдатель → Менеджер/.test(document.querySelector('.crew-row-v164 summary')?.textContent || '')));
      await g.evaluate(() => openBusinessHub());
      check('592: сотрудник видит предложение новой роли', await until(g, () => /Новая роль в команде «Велосити»/.test(document.getElementById('modal').textContent)), await modalText(g)); await shot(g, '592-invite');
      await g.click('[data-action=desk-invite][data-accept]'); await until(g, () => /Менеджер · в команде/.test(document.getElementById('modal').textContent));
      await g.evaluate(id => openShopTasks(id), shop); await until(g, () => !!document.querySelector('#growthPanel.growth-panel'));
      check('592: форму «Назначить заявку» сотрудник не видит', !/Назначить заявку/.test(await modalText(g)), await modalText(g));
      await g.evaluate(id => openShopTeam(id), shop); await until(g, () => !!document.querySelector('[data-action=crew-leave]'));
      const own = await g.evaluate(() => ({ text: document.getElementById('modal').textContent, forbidden: document.querySelectorAll('#modal :is([data-action=crew-link],[data-action=crew-remove],[data-action=crew-role],[data-action=crew-invite],[data-action-submit=crew-invite])').length }));
      check('592: кнопок владельца у сотрудника нет, есть «Выйти из команды»', own.forbidden === 0 && /Менеджер · в команде/.test(own.text), own); await shot(g, '592-clerk');
      await g.click('[data-action=crew-leave]'); await g.click('dialog.g-ask button[value=ok]');
      check('592: вышел — магазина в кабинете больше нет', await until(g, () => /Подключи магазин/.test(document.getElementById('modal').textContent)) && one(`select status from hochu_social_private.team where shop_id=${q(shop)}`) === 'declined', await modalText(g));
      await page.evaluate(id => openShopTeam(id), shop); await until(page, () => !!document.querySelector('[data-action=crew-link]'));
      check('592: владелец видит, когда можно позвать снова', /Позвать снова можно с \d\d\.\d\d\.\d{4}/.test(await modalText(page)), await modalText(page));
      check('592: ошибок страницы нет', !st.pageErrors.length && !guest.pageErrors.length, [st.pageErrors, guest.pageErrors]); await guest.close?.(); await st.close?.();
    }
    /* ── Аудит 116, пп. 704 и 709: действующие ссылки, отзыв, вопрос при удалении; повторное приглашение ── */
    if (part('704')) {
      const n = Date.now() % 1e6, boss = S.addUser('lead' + n), clerk = S.addUser('gone' + n), pal = S.addUser('pal' + n); plan(boss);
      const shop = shopOf(boss, 'Велосити', 'Пермь'), left = () => one(`select count(*) from hochu_social_private.gimmi_team_links where shop_id=${q(shop)}`);
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: boss, context: phone }), page = await st.open('');
      await ready(page); await page.evaluate(id => openShopTeam(id), shop);
      await until(page, () => !!document.querySelector('[data-action=crew-link]'));
      check('704: ссылок нет — лишнего раздела нет', await page.locator('[data-crew-links]').count() === 0);
      for (let i = 1; i <= 3; i++) { if (i === 3) await page.check('[name=crew_role][value=viewer]'); await page.click('[data-action=crew-link]'); await until(page, k => document.querySelectorAll('[data-action=crew-revoke]').length === k, i); }
      const box = await page.evaluate(() => { const b = document.querySelector('[data-crew-links]'); return { text: b?.innerText || '', rows: b?.querySelectorAll('[data-action=crew-revoke]').length, tall: [...b.querySelectorAll('button')].every(x => { const h = x.getBoundingClientRect().height; return h >= 40 && h < 60; }), wide: document.documentElement.scrollWidth <= innerWidth }; });
      check('704: действующие ссылки — роль, срок и «Отозвать»', /Действующие ссылки/.test(box.text) && /Менеджер · до \d\d\.\d\d\.\d{4}/.test(box.text) && /Наблюдатель · до/.test(box.text) && box.rows === 3 && box.tall && box.wide, box);
      await page.locator('[data-crew-links]').scrollIntoViewIfNeeded(); await shot(page, '704-links');
      await page.click('[data-action=crew-revoke]');
      check('704: одну отозвали — две остались', await until(page, () => document.querySelectorAll('[data-action=crew-revoke]').length === 2) && left() === '2', left());
      const invite = async () => { await page.evaluate(() => { document.querySelector('[data-action-submit=crew-invite]').closest('details').open = true; }); await page.fill('[data-action-submit=crew-invite] [name=user]', 'https://x.example/?user=' + pal.id); await page.click('[data-action-submit=crew-invite] button[type=submit]'); };
      await invite(); await until(page, () => /ждёт ответа/.test(document.querySelector('.crew-row-v164 summary')?.textContent || '')); await invite();
      check('709: такое же приглашение — «Уже приглашён»', await until(page, () => /Уже приглашён/.test(document.body.innerText)));
      admin(`insert into hochu_social_private.team (shop_id,user_id,role,status) values (${q(shop)},${q(clerk.id)},'manager','active')`);
      await page.evaluate(id => openShopTeam(id), shop);
      const remove = `[data-action=crew-remove][data-user="${clerk.id}"]`;
      await page.locator('.crew-row-v164', { has: page.locator(remove) }).locator('summary').click(); await page.click(remove); await page.click('dialog.g-ask button[value=ok]');
      check('704: после удаления — вопрос про остальные ссылки', await until(page, () => /Отозвать и остальные ссылки\?/.test(document.querySelector('dialog.g-ask[open]')?.innerText || '')) && one(`select status from hochu_social_private.team where user_id=${q(clerk.id)}`) === 'removed' && left() === '2', left()); await shot(page, '704-ask');
      await page.click('dialog.g-ask[open] button[value=ok]');
      check('704: согласился — действующих ссылок нет', await until(page, () => !!document.querySelector('[data-action=crew-link]') && !document.querySelector('[data-crew-links]')) && left() === '0', left());
      check('704: ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.close?.();
    }
    /* ── 506: состояния по-русски, цена в одну строку, «Очередь» строками, своё предложение в числе ── */
    if (part('506')) {
      const n = Date.now() % 1e6, boss = S.addUser('store' + n), author = S.addUser('buyr' + n); plan(boss); admin(`update public.profiles set seller_type='business' where id=${q(boss.id)}`);
      const shop = shopOf(boss, 'Велосити'), w = wish('Шлем велосипедный', 'Велосипеды', 'Пермь', 3000, 1, author);
      admin(`update public.requests set description='Срок покупки: На этой неделе'||chr(10)||'Дата выбора срока: 2026-12-26'||chr(10)||'Состояние: Новый'||chr(10)||chr(10)||'Размер M' where id=${q(w)}`);
      subscribe(boss, 'Велосипеды', '');
      for (const width of [390, 320]) {
        const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: boss, context: { ...phone, viewport: { width, height: 700 } } }), page = await st.open(''); await ready(page);
        if (width === 390) {
          await page.evaluate(() => refreshAll()); await page.evaluate(() => queueV149());
          await until(page, () => /Шлем велосипедный/.test(document.getElementById('modal').textContent));
          const queue = await page.evaluate(() => ({ rows: document.querySelectorAll('#modal dt').length, text: document.getElementById('modal').textContent }));
          check('506: описание в «Очереди» — отдельными строками', queue.rows >= 2 && !/На этой неделе Дата/.test(queue.text), queue); await shot(page, '506-queue');
          const o = offerOf(w, boss, 2800);
          admin(`insert into hochu_social_private.campaigns(shop_id,offer_id,title,body,advertiser,inn,erid,status,ends_at) select ${q(shop)},${q(o)},'Шлемы','Скидка на шлемы','ИП Тест','500100732259','erid12345',s,now()+interval '5 days' from unnest(array['pending','approved']) s`);
          await page.evaluate(id => openCampaigns(id), shop); await until(page, () => !!document.querySelector('#growthPanel.growth-panel'));
          const text = await modalText(page);
          check('506: кампании — «Ждёт проверки» и «Одобрено»', /Ждёт проверки/.test(text) && /Одобрено/.test(text) && !/\b(pending|approved|active)\b/.test(text), text);
        }
        await page.evaluate(() => { closeModal(); return refreshAll(); });
        await page.evaluate(id => { navigate('inbox'); gimmiCore.hooks.run('offer:sent', { requestId: id, offerId: '', price: 2800 }); }, w);
        await page.waitForSelector('.offer-sent-mini-v157 b', { timeout: 8000 }); // п. 501: карточка — файлом по требованию
        const price = await page.evaluate(() => { const b = document.querySelector('.offer-sent-mini-v157 b'), r = document.createRange(); r.selectNodeContents(b); return { lines: new Set([...r.getClientRects()].map(x => Math.round(x.top))).size, text: b.textContent, fits: b.getBoundingClientRect().right <= innerWidth }; });
        check(`506, ${width}: цена «2 800 ₽» в одну строку`, price.lines === 1 && price.fits && /2.800.₽/.test(price.text), price); await shot(page, '506-sent-' + width);
        const count = await page.evaluate(id => { const r = requests.find(x => x.id === id) || matchingRequests.find(x => x.id === id); const box = document.createElement('div'); box.innerHTML = r ? cardMarkup?.(r) || '' : ''; return { r: !!r, text: box.textContent }; }, w).catch(e => String(e));
        await page.evaluate(() => navigate('catalog')); await until(page, () => /есть твоё/.test(document.getElementById('catalog').textContent), null, 8000);
        const zero = await page.evaluate(() => /Предложений: 0 · есть твоё/.test(document.getElementById('catalog').textContent));
        check(`506, ${width}: своего предложения нет в виде «0»`, !zero, count);
        check(`506, ${width}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors); await st.close?.();
      }
    }
    /* ── 612: витрина гостю, «Написать» после входа, «Хочу такой», ссылка продавцу, выключенная витрина ── */
    if (part('612')) {
      const n = Date.now() % 1e6, boss = S.addUser('vitr' + n), buyer = S.addUser('gost' + n), slug = 'velo-' + n; plan(boss);
      const shop = shopOf(boss, 'Велосити', 'Пермь'); goods(shop, [['a1', 'Велосипед горный Stels', 32000], ['a2', 'Шлем', 2800]]);
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: boss, context: phone }), page = await st.open(''); await ready(page);
      await page.evaluate(id => openStorefrontSettings(id), shop); await until(page, () => !!document.querySelector('[data-action-submit=store-save]'));
      check('612: перед включением продавец предупреждён, что витрину увидят все', /увидит любой, даже без входа/.test(await modalText(page)));
      await page.fill('#modal [name=slug]', slug); await page.fill('#modal [name=about]', 'Велосипеды и ремонт'); await page.check('#modal [name=enabled]'); await page.click('#modal form [type=submit]');
      const link = await until(page, () => !!document.querySelector('.store-link-v164 input')) && await page.inputValue('.store-link-v164 input');
      check('612: после сохранения — полный адрес и «Скопировать ссылку»', link === ORIGIN + 'open/store/?store=' + slug && await page.locator('[data-action=store-copy]').isVisible(), link); await shot(page, '612-settings');
      for (const w of [390, 1280]) {
        const guest = await S.openBrowser(browser, { origin: ORIGIN, desktop: w > 700, context: w > 700 ? { viewport: { width: w, height: 800 } } : phone }), g = await guest.open('?store=' + slug);
        check(`612, ${w}: гость сразу видит магазин и товары, окна входа нет`, await until(g, () => /Велосипед горный Stels/.test(document.getElementById('modal').textContent)) && !await g.locator('#modal [name=password]').count(), await modalText(g)); await shot(g, '612-guest-' + w);
        if (w === 390) {
          await g.click('[data-action=store-want]');
          check('612: «Хочу такой» открывает желание с этим названием', await until(g, () => [...document.querySelectorAll('#modal input,#modal textarea')].some(x => x.value === 'Велосипед горный Stels')), await modalText(g)); await shot(g, '612-want');
          const again = await guest.open('?store=' + slug); await until(again, () => !!document.querySelector('[data-action=store-write]')); await again.click('[data-action=store-write]');
          check('612: «Написать» просит войти и объясняет зачем', await until(again, () => /написать магазину «Велосити»/.test(document.getElementById('modal').textContent)), await modalText(again));
          await again.fill('#modal [name=email]', buyer.email); await again.fill('#modal [name=password]', 'secret-password'); await again.click('#modal button[type=submit][value=login]');
          check('612: после входа открылась переписка с этим магазином', await until(again, () => !!document.querySelector('#modal.chat-modal #directMessagesV237')) && one(`select count(*) from public.hochu_direct_chats_v237 where ${q(boss.id)} in (user_low,user_high) and ${q(buyer.id)} in (user_low,user_high)`) === '1', await modalText(again)); await shot(again, '612-chat');
        }
        check(`612, ${w}: ошибок страницы нет`, !guest.pageErrors.length, guest.pageErrors); await guest.close?.();
      }
      /* Аудит 116, п. 662: товар — строка; 1, 7 и 20 товаров на 320, 390 и 1280 */
      let have = 2;
      for (const n of [1, 7, 20]) {
        if (n === 1) admin(`update hochu_growth_private.products set stock=0 where shop_id=${q(shop)} and sku='a2'`);
        else { goods(shop, Array.from({ length: n - have }, (_, i) => ['b' + (have + i), i % 3 ? 'Велосипед городской складной с корзиной, багажником и крыльями ' + i : 'Фара ' + i, i % 2 ? 1250000 : 990])); have = n; admin(`update hochu_growth_private.products set stock=3 where shop_id=${q(shop)}`); }
        for (const w of [320, 390, 1280]) {
          const guest = await S.openBrowser(browser, { origin: ORIGIN, desktop: w > 700, context: w > 700 ? { viewport: { width: w, height: 800 } } : { ...phone, viewport: { width: w, height: 700 } } }), g = await guest.open('?store=' + slug);
          await until(g, () => !!document.querySelector('.store-goods-v164 li'));
          const look = await g.evaluate(() => { const box = e => e.getBoundingClientRect(), li = [...document.querySelectorAll('.store-goods-v164 li')], cta = [...document.querySelectorAll('.store-cta-v164>*')].map(box); return { n: li.length, high: Math.max(...li.map(x => x.offsetHeight)), want: Math.min(...li.map(x => x.querySelector('[data-action=store-want]').offsetHeight)), links: li.filter(x => /^https:\/\/shop\.example\//.test(x.querySelector('a.mini-link')?.href)).length, hit: li.filter(x => box(x.querySelector('strong')).right > box(x.querySelector('.btn')).left).length, cut: li.filter(x => x.scrollWidth > x.clientWidth + 1).length, columns: new Set(li.map(x => box(x).left)).size, head: cta.length === 2 && Math.abs(cta[0].top - cta[1].top) < 1 && cta[0].height < 56, wide: document.getElementById('modal').scrollWidth <= document.getElementById('modal').clientWidth }; });
          check(`662, ${w}, товаров ${n}: строка до 120, «Хочу такой» от 44, цена не под кнопкой, ссылки на месте, «Написать» и «Сайт» в ряд`, look.n === n && look.high <= 120 && look.want >= 44 && look.links === n && !look.hit && !look.cut && look.head && look.wide && look.columns === (w > 700 && n > 1 ? 2 : 1), look);
          if (n === 7) await shot(g, '662-' + w); await guest.close?.();
        }
      }
      await page.uncheck('#modal [name=enabled]'); await page.click('#modal form [type=submit]'); await until(page, () => /Витрина закрыта/.test(document.getElementById('modal').textContent));
      const guest = await S.openBrowser(browser, { origin: ORIGIN, context: phone }), g = await guest.open('?store=' + slug);
      check('612: продавец закрыл витрину — гостю «Витрина выключена» и «Открыть каталог»', await until(g, () => /Витрина выключена/.test(document.getElementById('modal').textContent)) && /Открыть каталог/.test(await modalText(g)) && !/Велосити/.test(await modalText(g)), await modalText(g)); await shot(g, '612-off');
      await g.click('#modal .btn.block'); check('612: кнопка ведёт в каталог', await until(g, () => mode === 'catalog'));
      await guest.close?.();
      /* 614: из окна магазина и пустого каталога есть путь к инструкции */
      const empty = shopOf(boss, 'Пустой магазин'); await page.evaluate(id => openShopCatalog(id), empty); await until(page, () => !!document.querySelector('#growthPanel.growth-panel'));
      check('614: в пустом каталоге — кнопка на инструкцию и загрузка файлом', await page.locator('#modal a[href="./guide/shop-api/"]').count() === 1 && /Загрузить товары файлом/.test(await modalText(page)), await modalText(page));
      await page.evaluate(id => openBusinessHub(id), empty); await until(page, () => !!document.querySelector('.desk-store-v164'));
      check('614: в окне магазина — «Как подключить магазин»', await page.locator('.desk-store-v164 a[href="./guide/shop-api/"]').count() >= 1);
      await page.evaluate(id => issueShopKey(id, document.querySelector('#modal button')), empty); await until(page, () => !!document.querySelector('.growth-secret'));
      check('614: с ключом — адрес, публичный ключ, инструкция и «никому не показывай»', /никому не показывай/.test(await modalText(page)) && await page.locator('#modal a[href="./guide/shop-api/"]').count() === 1 && await page.locator('#modal input[readonly]').count() === 2, await modalText(page)); await shot(page, '614-key');
      const doc = await st.open('guide/shop-api/'); check('614: страница открывается, широких строк нет', /Как подключить магазин/.test(await doc.textContent('h1')) && await doc.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot(doc, '614-guide');
      check('612: ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.close?.();
    }
  } catch (error) { failed++; console.error(error); }
  finally { S.admin(`update gimmi_v156_private.flags set enabled=false,needs_edition=true where key='platform_paid_sale'`); await browser.close(); server.close(); }
  console.log(`Кабинет продавца: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
