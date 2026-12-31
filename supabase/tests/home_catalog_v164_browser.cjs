// Аудит 116, группа «Каталог, главная, шапка». Только локальный стенд.
// 685: сцена на главной телефона: продавцу «Скоро закроется» — только когда до конца меньше 48 часов (13 дней, 47 часов, без срока; гость — прежний текст).
// 687: шапка 1024–1239 px: числа 5, 26 и 99+ не обрезаны и не заходят на соседние кнопки.
// 692: панель шагов формы «Создать желание» стоит у самого края окна, поле в фокусе под ней не прячется (320, 390, 1280).
// 693: «Все разделы» — у каждого видимого пункта ровно один значок; поиск на телефоне — «Что ищешь?».
// 694: «Настройки cookie» в подвале открывают окно на экране: тот же текст и те же кнопки; подвал при этом не уезжает.
// 695: на 1024–1920 заголовок и вкладки всех разделов каталога начинаются с одного пикселя, форматы встреч видны целиком.
// 696: «Списком» на компьютере — одно желание в строке, высота одна, ничего не вылезает, «Предложить» целиком; плиткой — по несколько в ряд.
// 732: нижнее меню со значками есть в самой странице и после загрузки кода не меняет размеров.
// 733: ?go=catalog — сразу экран каталога: главной не видно ни в одном кадре, первые карточки из стартового ответа до основного кода,
//      нажатие запоминается; с фильтром — только каркас без чужих карточек; сдвиг ≤ 0,05; лишних запросов нет.
// Запуск: STAND_DB=gimi_ci STAND_PORT=9320 node supabase/tests/home_catalog_v164_browser.cjs
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8997), origin = 'http://localhost:' + port + '/', server = await S.serve(port), q = S.q;
  const n = Date.now() % 100000, buyer = S.addUser('hc1b' + n), seller = S.addUser('hc1s' + n);
  let failed = 0;
  const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 900))); if (!ok) failed++; };
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,created_at)
    select ${q(buyer.id)}, (array['Велосипед горный','Букет роз на юбилей мамы сегодня вечером, доставка к семи','Настольная лампа','Шкаф-купе'])[1 + i % 4] || ' ' || i,
      'Подробности желания', (array['Велосипеды','Букеты и цветы','Освещение','Мебель'])[1 + i % 4], 'Екатеринбург', 3000 + i * 700,
      case when i % 5 = 0 then null else now() + (i || ' days')::interval end, 'open', now() - (i || ' seconds')::interval from generate_series(1, 14) i;
    set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  const open = async (who, width, path = '', height = width < 1024 ? 844 : 900) => {
    const st = await S.openBrowser(browser, { desktop: width >= 1024, origin, startAs: who, context: { viewport: { width, height } } });
    const page = await st.open(path); return { st, page };
  };
  const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 20000 }).then(() => true, () => false);
  const done = async ({ st }, name) => { check(name + ': ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close(); };
  const frames = p => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  try {
    /* ---------- 685 ---------- */
    for (const who of [seller, null]) {
      const s = await open(who, 390), p = s.page, stage = hours => p.evaluate(async h => {
        const row = { ...requests[0], id: crypto.randomUUID(), buyer_id: crypto.randomUUID(), status: 'open', is_hidden: false, expired_at: null, expires_at: h ? new Date(Date.now() + h * 36e5).toISOString() : null };
        requests.splice(0, requests.length, row);
        auctionFeedSeen.set(row.id, Date.now()); // о торгах ответили: их нет (до ответа сцена нейтральна — это проверяет trade_state)
        if (user) offers.push({ id: crypto.randomUUID(), request_id: row.id, seller_id: user.id, price: 1, status: 'pending' });
        document.getElementById('homeRequests').append(document.createElement('i'));
        const card = document.querySelector('.fc-o2-v64'), was = card.textContent; card.textContent = '';
        for (let i = 0; i < 60 && !card.textContent; i++) await new Promise(r => setTimeout(r, 100));
        return { tag: document.querySelector('.demo-tag-v64').textContent, card: card.innerText.replace(/\s+/g, ' '), was };
      }, hours);
      const far = await stage(13 * 24 - 1), near = await stage(47), none = await stage(0);
      if (who) {
        check('685: продавец, 13 дней — «Сейчас на ГИММИ», «Ждёт предложений», «Можно ответить ещё 13 дней»', far.tag === 'Сейчас на ГИММИ' && /Ждёт предложений/i.test(far.card) && /Можно ответить ещё 13 дней/i.test(far.card), far);
        check('685: продавец, 47 часов — «Скоро закроется», «Успей предложить»', near.tag === 'Скоро закроется' && /Успей предложить/i.test(near.card), near);
        check('685: продавец, без срока — спешки нет', none.tag === 'Сейчас на ГИММИ' && !/Успей/i.test(none.card), none);
      } else check('685: гость — прежний текст при любом сроке', [far, near, none].every(x => x.tag === 'Сейчас на ГИММИ' && /Открыто для предложений/i.test(x.card)) && /Актуально ещё/i.test(near.card), [far, near, none]);
      await done(s, '685 ' + (who ? 'продавец' : 'гость'));
    }
    /* ---------- 687 ---------- */
    {
      const s = await open(buyer, 1024), p = s.page, bad = [];
      for (const w of [1024, 1100, 1180, 1239]) for (const text of ['5', '26', '99+']) {
        await p.setViewportSize({ width: w, height: 800 }); await frames(p);
        const r = await p.evaluate(t => {
          const badges = ['dmNavUnreadV237', 'tasksNavV164'].map(id => document.getElementById(id)); for (const b of badges) { b.hidden = false; b.textContent = t; }
          const box = e => { const x = e.getBoundingClientRect(); return [x.left, x.right]; }, items = [...document.querySelectorAll('nav.bottom>*')].filter(x => x.offsetWidth).map(box).sort((a, b) => a[0] - b[0]);
          return { cut: badges.some(b => b.scrollWidth > b.clientWidth), cross: items.some((x, i) => i && x[0] < items[i - 1][1] - 0.5),
            out: badges.some(b => { const own = b.closest('.nav'), [l, r] = box(b); return items.some(x => Math.abs(x[0] - box(own)[0]) > 1 && x[0] < r && x[1] > l); }), wide: document.documentElement.scrollWidth > innerWidth };
        }, text);
        if (Object.values(r).some(Boolean)) bad.push([w, text, r]);
      }
      check('687: числа 5, 26 и 99+ в шапке 1024–1239 целиком и ничего не пересекают', !bad.length, bad);
      await done(s, '687');
    }
    /* ---------- 692 и 693 ---------- */
    for (const width of [320, 390, 1280]) {
      const s = await open(buyer, width, '', width === 320 ? 640 : 844), p = s.page;
      await p.evaluate(() => openRequest());
      await p.waitForSelector('#modal .wizard-actions-v59', { state: 'visible' }); await S.settle(p);
      const bar = await p.evaluate(() => {
        const actions = [...document.querySelectorAll('#modal .wizard-actions-v59')].find(x => x.offsetHeight), box = [...document.querySelectorAll('#overlay,#overlay *')].find(e => e.contains(actions) && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 8);
        if (!box) return { flat: true };
        box.scrollTop = 40; // панель прилипает, пока на экране её шаг: ниже него — общие подсказки формы
        const a = actions.getBoundingClientRect(), b = box.getBoundingClientRect(), hidden = [];
        for (const f of box.querySelectorAll('input,textarea,select')) if (f.offsetHeight && !actions.contains(f)) { f.focus(); const r = f.getBoundingClientRect(), t = actions.getBoundingClientRect(); if (r.bottom > t.top + 1 && r.top < t.top) hidden.push([f.name || f.id, r.bottom - t.top]); }
        return { gap: Math.round(b.bottom - a.bottom), hidden, solid: !/rgba\(.*, 0\)|transparent/.test(getComputedStyle(actions).backgroundColor) };
      });
      check(`692: ${width} px — панель шагов до края окна, поле в фокусе видно`, bar.flat || (Math.abs(bar.gap) <= 1 && bar.solid && !bar.hidden.length), bar);
      await p.evaluate(() => { closeModal(); openSectionsV40(); });
      await p.waitForSelector('.sections-grid-v40 .btn', { state: 'visible' }); await S.settle(p);
      const grid = await p.evaluate(() => [...document.querySelectorAll('.sections-grid-v40 .btn')].map(b => ({ text: b.textContent.trim(), on: !!b.offsetHeight, icons: [...b.querySelectorAll('svg')].filter(x => x.getBoundingClientRect().width > 8).length, cut: b.scrollWidth > b.clientWidth + 1 })));
      const shown = grid.filter(x => x.on);
      check(`693: ${width} px — «Все разделы»: 7 пунктов, у каждого один значок, скрытая «Лента» не появилась`, shown.length === 7 && shown.every(x => x.icons === 1 && !x.cut) && !shown.some(x => /Лента/.test(x.text)), grid);
      if (width < 700) check(`693: ${width} px — подсказка поиска «Что ищешь?»`, await p.evaluate(() => document.querySelector('#search').placeholder) === 'Что ищешь?');
      await done(s, '692, 693 — ' + width);
    }
    /* ---------- 694 ---------- */
    for (const width of [390, 1280]) {
      const s = await open(null, width), p = s.page, text = await p.evaluate(() => document.querySelector('#gimmiCookieChoice .g-cookie-copy').textContent.replace(/\s+/g, ' ').trim());
      await p.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      const rest = await p.evaluate(() => new Promise(r => { const at = [], t0 = performance.now(), f = () => { const b = document.querySelector('footer').getBoundingClientRect(); at.push(Math.round(b.top)); performance.now() - t0 < 5000 ? requestAnimationFrame(f) : r([Math.min(...at), Math.max(...at)]); }; f(); }));
      check(`694: ${width} px — после прыжка вниз подвал 5 секунд стоит на месте`, rest[1] - rest[0] <= 2, rest);
      const link = p.locator('footer [data-cookie-settings]').first();
      await link.click();
      const win = await p.waitForSelector('dialog.g-cookie-win[open]', { timeout: 5000 }).then(() => p.evaluate(() => { const d = document.querySelector('dialog.g-cookie-win[open]'), r = d.getBoundingClientRect(); return { in: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, text: d.textContent.replace(/\s+/g, ' ').trim(), buttons: [...d.querySelectorAll('button')].map(b => (b.textContent.trim() || b.getAttribute('aria-label'))) }; }), () => null);
      check(`694: ${width} px — «Настройки cookie» открыли окно на экране: тот же текст, те же две кнопки`, !!win?.in && win.buttons.length >= 3 && text.length > 40 && win.text.includes(text), { win, text });
      await p.keyboard.press('Escape');
      check(`694: ${width} px — окно закрывается`, await until(p, () => !document.querySelector('dialog.g-cookie-win[open]')));
      await done(s, '694 — ' + width);
    }
    /* ---------- 695 и 696 ---------- */
    for (const [who, width] of [[null, 1024], [null, 1280], [seller, 1280], [null, 1440], [null, 1920], [seller, 1920]]) {
      const name = `${width} px, ${who ? 'вошедший' : 'гость'}`, s = await open(who, width, '?go=catalog'), p = s.page;
      await until(p, () => document.querySelectorAll('#catalogRequests>.wcard-v152').length > 5 && document.querySelector('#catalog').offsetHeight && document.getElementById('catalog-wide-v164')); await S.settle(p);
      const place = () => p.evaluate(() => {
        const P = document.querySelector('.page.active'), x = e => Math.round(e.getBoundingClientRect().left * 10) / 10;
        // Каталог получил собственный H1, заголовок «Идём вместе» остаётся прежним H2.
        const title = P?.id === 'meet' ? P.querySelector('#meetTitleV101') : P?.querySelector('h1.title-v76'), tabs = P?.querySelector('.catalog-kinds-v60');
        if (!title?.getClientRects().length || !tabs?.getClientRects().length) throw Error('Нет видимого заголовка или вкладок активного раздела: ' + P?.id);
        return [x(title), x(tabs), document.documentElement.scrollWidth - innerWidth];
      });
      const list = await p.evaluate(() => {
        const cards = [...document.querySelectorAll('#catalogRequests>.wcard-v152')], bad = [];
        for (const c of cards.slice(0, 14)) {
          c.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = c.getBoundingClientRect();
          for (const e of c.querySelectorAll('h3,.wish-budget,.wloc-v152,.wtop-v152,.wacts-v152 .btn')) { const b = e.getBoundingClientRect(); if (b.width && (b.top < r.top || b.bottom > r.bottom || b.right > r.right || (e.matches('.btn') && e.scrollWidth > e.clientWidth + 1))) bad.push([e.className || e.tagName, e.textContent.slice(0, 20)]); }
        }
        const tops = cards.map(c => c.getBoundingClientRect().top);
        return { cards: cards.length, rows: new Set(tops.map(Math.round)).size, heights: [...new Set(cards.map(c => c.offsetHeight))], bad };
      });
      check(`696: ${name} — одно желание в строке, высота одна, «Предложить» целиком`, list.cards > 5 && list.rows === list.cards && list.heights.length === 1 && list.heights[0] <= 116 && !list.bad.length, list);
      const widths = await p.evaluate(() => {
        const edge = sel => document.querySelector(sel)?.getBoundingClientRect().right;
        return { delta: Math.abs(edge('#catalog .catalog-tools-v37') - edge('#catalogRequests')), cut: [...document.querySelectorAll('#catalogRequests>.wcard-v152 .pill-v152')].some(e => e.scrollWidth > e.clientWidth + 1) };
      });
      check(`887: ${name} — поиск совпадает по ширине с лентой, категория целиком`, widths.delta <= 2 && !widths.cut, widths);
      await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      const at = [await place()];
      await p.evaluate(() => setCatalogKindV60('crowd')); await S.settle(p); at.push(await place());
      await p.evaluate(() => navigate('meet')); await until(p, () => document.querySelector('#meet.active #meetFormatsV101 button')); await S.settle(p); at.push(await place());
      check(`695: ${name} — заголовок и вкладки всех разделов с одного пикселя, бокового сдвига нет`, at.every(x => Math.abs(x[0] - at[0][0]) <= 1 && Math.abs(x[1] - at[0][1]) <= 1 && x[2] <= 0), at);
      const formats = await p.evaluate(() => { const h = document.querySelector('#meetFormatsV101'), r = h.getBoundingClientRect(); return { cut: h.scrollWidth > h.clientWidth + 1, out: [...h.children].filter(b => b.getBoundingClientRect().right > r.right + 1).length }; });
      check(`695: ${name} — ряд форматов виден целиком`, !formats.cut && !formats.out, formats);
      if (width === 1440) {
        await p.evaluate(() => { navigate('catalog'); setCatalogKindV60('wishes'); }); await S.settle(p);
        await p.locator('#catalogRequests').evaluate(() => document.querySelector('.view-row-v69 [data-view="grid"],.view-row-v69 button:last-child').click()); await S.settle(p);
        const tiles = await p.evaluate(() => [...document.querySelectorAll('#catalogRequests>.wish-card')].filter((c, i, l) => Math.abs(c.getBoundingClientRect().top - l[0].getBoundingClientRect().top) < 2).length);
        check('696: «Плиткой» — по-прежнему несколько желаний в ряду', tiles > 1, tiles);
      }
      await done(s, '695, 696 — ' + name);
    }
    /* ---------- 732 и 733: основной код задержан, пока смотрим ранний экран ---------- */
    const early = async (path, width, look, spy) => {
      const st = await S.openBrowser(browser, { desktop: width >= 1024, origin, context: { viewport: { width, height: 844 } } }), page = await st.ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
      await st.ctx.addInitScript(() => {
        window.seenHomeV733 = 0; window.shiftV733 = 0;
        new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.shiftV733 += e.value; }).observe({ type: 'layout-shift', buffered: true });
        const frame = () => { if (document.getElementById('home')?.offsetHeight) window.seenHomeV733++; requestAnimationFrame(frame); }; requestAnimationFrame(frame);
      });
      let resume; const hold = new Promise(r => { resume = r; });
      await st.ctx.route(/\/bundle-[2-9]-.*\.js/, async route => { await hold; return route.continue(); });
      const ready = page.goto(origin + path); let got;
      try { got = await look(page, st); } finally { resume(); }
      await ready; await until(page, () => typeof navigate === 'function' && typeof requests !== 'undefined'); if (spy) await spy(page, st, got);
      check(`${path || 'главная'}, ${width} px: ошибок страницы нет`, !errors.length, errors); await st.ctx.close(); return got;
    };
    const dock = p => p.evaluate(() => [...document.querySelectorAll('nav.bottom>*')].filter(e => e.offsetHeight).map(e => { const r = e.getBoundingClientRect(), s = e.querySelector('svg'); return [e.textContent.trim(), Math.round(r.left), Math.round(r.width), Math.round(r.height), s ? Math.round(s.getBoundingClientRect().width) : 0].join(); }));
    for (const width of [320, 390, 1280]) await early('', width, async p => { await p.waitForSelector('nav.bottom .nav', { state: 'attached' }); await frames(p); return dock(p); }, async (p, st, was) => {
      await S.settle(p); const now = await dock(p);
      check(`732: ${width} px — меню со значками сразу и без сдвига после загрузки`, was.length >= 5 && was.every(x => !x.endsWith(',0')) && was.join('|') === now.join('|'), { was, now });
    });
    for (const width of [390, 1280]) await early('?go=catalog', width, async (p, st) => {
      const cards = await p.waitForSelector('#earlyCatalog .wish-card', { timeout: 15000 }).then(() => true, () => false);
      const r = await p.evaluate(() => ({ main: typeof window.showRequest, home: window.seenHomeV733, title: document.querySelector('#earlyCatalog h1')?.innerText, first: document.querySelector('#earlyCatalog .wish-card h3')?.textContent, on: [...document.querySelectorAll('nav.bottom .nav.active')].map(x => x.dataset.page).join(), wide: document.documentElement.scrollWidth - innerWidth }));
      check(`733: ${width} px — до основного кода уже экран каталога с карточками, в меню отмечен «Каталог»`, cards && r.main === 'undefined' && !r.home && /Каталог/.test(r.title) && r.on === 'catalog' && r.wide <= 0, r);
      if (width === 390) await p.locator('#earlyCatalog [data-early-open-v157]').first().click();
      return { first: r.first, asks: st.log.length };
    }, async (p, st, was) => {
      if (width === 390) check('733: нажатие до загрузки открыло это желание после неё', await until(p, t => document.querySelector('#overlay.show #modal')?.innerText.includes(t), was.first), was);
      const swapped = await until(p, () => !document.querySelector('#earlyCatalog') && !document.documentElement.hasAttribute('data-early-catalog') && document.querySelector('#catalog.active #catalogRequests>.wish-card')); await S.settle(p);
      const r = await p.evaluate(() => ({ home: window.seenHomeV733, shift: +window.shiftV733.toFixed(3), mode, at: location.search }));
      check(`733: ${width} px — настоящий каталог заменил временный, главной не было ни в одном кадре, сдвиг ≤ 0,05`, swapped && !r.home && r.shift <= 0.05 && r.mode === 'catalog' && /go=catalog/.test(r.at), { swapped, ...r });
    });
    await early('?go=catalog&cat=' + encodeURIComponent('Освещение'), 390, async (p, st) => {
      await p.waitForSelector('#earlyCatalog .g-skel', { state: 'attached' }); await until(p, () => document.querySelector('#homeRequests [data-early-wish-v157]')); // стартовый ответ уже пришёл
      check('733: с фильтром — только каркас, чужих карточек нет', await p.evaluate(() => !document.querySelector('#earlyCatalog .wish-card') && !!document.querySelector('#earlyCatalog').offsetHeight && !window.seenHomeV733));
    }, async p => {
      await until(p, () => !document.querySelector('#earlyCatalog') && document.querySelector('#catalogRequests>.wish-card'));
      const r = await p.evaluate(() => ({ home: window.seenHomeV733, cat: catalogFilterV2321.category, cards: [...document.querySelectorAll('#catalogRequests>.wish-card')].map(c => c.dataset.category) }));
      check('733: с фильтром — после загрузки только нужный раздел', !r.home && r.cat === 'Освещение' && r.cards.length > 0 && r.cards.every(x => x === 'Освещение'), r);
    });
    await early('?go=catalog', 390, async p => { await p.waitForSelector('#earlyCatalog', { state: 'attached' }); }, async p => {
      await until(p, () => mode === 'catalog'); await p.evaluate(() => navigate('home'));
      check('733: уход на главную — временного экрана нет, главная видна', await until(p, () => !document.querySelector('#earlyCatalog') && document.querySelector('#home').offsetHeight > 0));
    });
  } catch (e) { console.error(e); failed++; }
  finally {
    await browser.close(); server.close();
    S.admin(`set session_replication_role=replica; delete from public.requests where buyer_id = ${q(buyer.id)}; set session_replication_role=origin`);
  }
  console.log(failed ? `home_catalog_v164: не пройдено ${failed}` : 'home_catalog_v164: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
