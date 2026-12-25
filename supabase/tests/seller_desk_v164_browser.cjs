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
      await page.evaluate(s => { stopRestoreV36(); document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }); }, sel);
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
          for (const [go, want] of [['queue', /Желания для тебя/], ['hidden', /Скрытые желания/], ['discovery', /подборк/i], ['auctions', /торги/i]]) {
            await page.evaluate(() => { document.getElementById('matchMoreV164').open = true; });
            await page.click(`#matchMoreV164 [data-go="${go}"]`);
            check(`498: «Ещё» → ${go}`, await until(page, src => new RegExp(src, 'i').test((document.querySelector('.overlay.show .modal') || document.querySelector('.page.active')).textContent), want.source));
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
        check(`496, ${w}: вход просят на «Предложить» и говорят про подписки`, await until(page, () => /сохраним подписками: .*Пермь/.test(document.querySelector('#modal .auth-draft-v113')?.textContent || '')), await page.evaluate(() => document.getElementById('modal').textContent.slice(0, 400)));
        await page.fill('#modal input[name=email]', guest.email); await page.fill('#modal input[name=password]', 'secret-password'); await page.click('#modal button[type=submit][value=login]');
        check(`496, ${w}: после входа разделы и город стали подписками`, await until(page, () => subscriptions.length === 2) && one(`select string_agg(category||'/'||city, ',' order by category) from public.seller_subscriptions where seller_id=${q(guest.id)}`) === 'Мебель/Пермь,Услуги/Пермь', one(`select string_agg(category||'/'||city, ',') from public.seller_subscriptions where seller_id=${q(guest.id)}`));
        check(`496, ${w}: город второй раз не спрашиваем — он уже в профиле, выбор с телефона убран`, one(`select city from public.profiles where id=${q(guest.id)}`) === 'Пермь' && await page.evaluate(() => !localStorage.getItem('gimi-seller-pick-v164')));
        check(`496, ${w}: открыта форма предложения того же желания, анкеты нет`, await until(page, () => !!document.querySelector('.overlay.show #modal [name=price]')), await page.evaluate(() => document.getElementById('modal').textContent.slice(0, 200)));
        check(`496, ${w}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors);
        await st.close?.();
      }
    }
  } catch (error) { failed++; console.error(error); }
  finally { await browser.close(); server.close(); }
  console.log(`Кабинет продавца: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
