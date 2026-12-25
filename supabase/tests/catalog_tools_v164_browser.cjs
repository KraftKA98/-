// Новый аудит, каталог: поиск (п. 417), фильтры (п. 407) и жест по строке (п. 426). Только локальный стенд.
// 417: двадцать запросов — верные дают прежний ответ без подсказки; опечатка, чужая раскладка и цена исправляются сами,
//      честно подписаны и отменяются одним касанием; «%» и «_» ищутся буквально, счёт совпадает со списком.
//      Проверяется дважды: когда все желания уже загружены и когда каталог больше одной страницы (поиск на сервере).
// 407: лист «Фильтры» на телефоне 390×844 целиком на экране: строки «Город · Категория · Марка» со значением и стрелкой, бюджет «от — до»,
//      один порядок «Новые · Дешевле · Дороже · По шансу», «Кто покупает» и два переключателя торгов. Два условия — две тёмные метки
//      над лентой и «Фильтры 2»; «×» снимает условие. У совместных покупок — только их условия. 320 px и тёмная тема — без выхода за край.
//      На компьютере условие из колонки действует сразу, без кнопки.
// Запуск: STAND_DB=gimi_ci STAND_PORT=9320 node supabase/tests/catalog_tools_v164_browser.cjs
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8996), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('ct1b' + n), seller = S.addUser('ct1s' + n), q = S.q;
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 900))); if (!ok) failed++; };
  /* Каталог стенда — только эти желания: остальные открытые желания на время теста скрываются и возвращаются в конце. */
  const parked = S.admin(`set session_replication_role=replica; update public.requests set is_hidden = true where status = 'open' and not is_hidden returning id`).split('\n').filter(x => /^[0-9a-f-]{36}$/.test(x));
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,created_at)
    select ${q(buyer.id)}, x.t, x.d, x.c, x.g, x.b, now()+interval '10 days', 'open', now() - (x.o || ' minutes')::interval from (values
      ('Велосипед горный', 'Колёса 29 дюймов', 'Велосипеды', 'Екатеринбург', 45000, 1),
      ('Велосипед детский', 'Для ребёнка шести лет', 'Велосипеды', 'Казань', 9000, 2),
      ('Кофемашина рожковая', 'С капучинатором', 'Кофемашины и кофеварки', 'Екатеринбург', 40000, 3),
      ('Букет пионов', 'К празднику', 'Букеты и цветы', 'Екатеринбург', 3800, 4),
      ('Букет роз', 'Красные, 25 штук', 'Букеты и цветы', 'Казань', 5200, 5),
      ('Пылесос робот', 'С влажной уборкой', 'Пылесосы и уборочная техника', 'Екатеринбург', 30000, 6),
      ('iPhone 15 Pro 256 ГБ', 'Цвет натуральный титан', 'Телефоны и аксессуары', 'Екатеринбург', 98000, 7),
      ('Настольная лампа', 'Скидка 10% приветствуется', 'Освещение', 'Екатеринбург', 3500, 8),
      ('Ёлка искусственная', 'Макет в файле logo_final', 'Товары для праздника', 'Екатеринбург', 7000, 9)) x(t, d, c, g, b, o);
    set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  const state = p => p.evaluate(() => ({ note: document.querySelector('#catalogFixV164')?.textContent || '', fix: document.querySelector('#search').dataset.fixV164 || '',
    cards: [...document.querySelectorAll('#catalogRequests [data-wish-id] h3')].map(x => x.textContent.trim()).sort(), empty: document.querySelector('#catalogRequests .empty h3')?.textContent || '',
    summary: document.querySelector('#catalogFilterSummary')?.textContent || '', min: catalogFilterV2321.min, max: catalogFilterV2321.max, busy: !!document.querySelector('#catalogRequests [aria-busy="true"]') }));
  /* Дождаться покоя: полторы секунды подряд на экране ничего не меняется (пауза набора 0,6 с, ответ базы, перерисовка). */
  const calm = p => p.evaluate(() => new Promise(done => {
    let last = '', same = 0, left = 80;
    const tick = () => {
      const sig = [document.querySelector('#catalogFixV164')?.textContent, document.querySelector('#search').dataset.fixV164, document.querySelector('#catalogRequests').innerHTML.length, document.querySelector('#catalogFilterSummary')?.textContent].join('|');
      same = sig === last && !document.querySelector('#catalogRequests [aria-busy="true"]') ? same + 1 : 0; last = sig;
      if (same >= 6 || !--left) done(); else setTimeout(tick, 250);
    };
    tick();
  }));
  const ask = async (p, text) => { await p.fill('#search', text); await calm(p); return state(p); };
  const titles = list => list.map(x => x.replace(/\s+/g, ' ')).join(' | ');
  const count = st => Number((st.summary.match(/(\d+) желани/) || [])[1] ?? -1);
  const ALL = ['Велосипед горный', 'Велосипед детский', 'Кофемашина рожковая', 'Букет пионов', 'Букет роз', 'Пылесос робот', 'iPhone 15 Pro 256 ГБ', 'Настольная лампа', 'Ёлка искусственная'];
  const SHEET = '.mobile-filter-sheet:has(#catalogCityV2321)', SHOW = SHEET + ' .mobile-filter-footer .btn:last-child';
  const feedIs = (p, want) => p.waitForFunction(w => JSON.stringify([...document.querySelectorAll('#catalogRequests [data-wish-id] h3')].map(x => x.textContent.trim()).sort()) === JSON.stringify(w), [...want].sort(), { timeout: 8000 }).then(() => true, () => false);
  const bar = p => p.evaluate(() => ({ toggle: document.getElementById('catalogFiltersToggle').textContent.trim(), chips: [...document.querySelectorAll('#catalogAppliedFiltersV54 > button')].map(b => b.textContent.replace(/\s+/g, ' ').trim()) }));
  const barIs = (p, toggle, chips) => p.waitForFunction(([t, c]) => document.getElementById('catalogFiltersToggle').textContent.trim() === t && JSON.stringify([...document.querySelectorAll('#catalogAppliedFiltersV54 > button')].map(b => b.textContent.replace(/\s+/g, ' ').trim())) === JSON.stringify(c), [toggle, chips], { timeout: 8000 }).then(() => true, () => false);
  const toCatalog = async p => { await p.waitForSelector('#homeRequests .card', { timeout: 20000 }); await p.evaluate(() => navigate('catalog')); await p.waitForSelector('#catalogRequests [data-wish-id]', { timeout: 20000 }); await p.waitForFunction(() => !!window.catalogFeedV152 && !!document.getElementById('corpFilterV145'), null, { timeout: 15000 }); await S.settle(p, 12000, 1200); };
  const openSheet = async p => { await p.click('#catalogFiltersToggle'); await p.waitForSelector(SHOW, { state: 'visible', timeout: 5000 }); await p.waitForFunction(sel => document.querySelector(sel).getAnimations({ subtree: true }).every(a => a.playState !== 'running'), SHEET, { timeout: 5000 }).catch(() => {}); };
  const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + name + '.png' }); };
  try {
    /* ---------- 407 · телефон 390×844, светлая тема ---------- */
    {
      const st = await S.openBrowser(browser, { origin, startAs: seller, context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } }), p = await st.open();
      await toCatalog(p); await openSheet(p);
      const look = await p.evaluate(sel => {
        const sheet = document.querySelector(sel), box = sheet.querySelector('.mobile-filter-content'), r = sheet.getBoundingClientRect(), show = sheet.querySelector('.mobile-filter-footer .btn:last-child').getBoundingClientRect();
        const rows = [...box.querySelectorAll('.frow-v164')].map(x => (x.querySelector('summary > span, label, span')?.textContent || '').trim());
        const sort = [...document.querySelectorAll('#catalogSortChoicesV2321 button')];
        const arrow = id => { const a = getComputedStyle(document.querySelector('#' + id + ' > summary'), '::after'); return a.content !== 'none' && a.width === '8px'; };
        return { fits: box.scrollHeight <= box.clientHeight + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 && show.bottom <= innerHeight, scroll: [box.scrollHeight, box.clientHeight, Math.round(r.top), Math.round(r.bottom), innerHeight],
          rows, category: document.getElementById('categoryLabelV149').textContent, brand: document.getElementById('brandLabelV164').textContent, arrows: arrow('categoryV149') && arrow('brandRowV164'),
          city: document.getElementById('catalogCityV2321').placeholder, budget: [document.getElementById('catalogMinV2321').placeholder, document.getElementById('catalogMaxV2321').placeholder],
          sort: sort.map(b => b.textContent.trim()), sortLine: new Set(sort.map(b => Math.round(b.getBoundingClientRect().top))).size, oldSort: document.querySelectorAll('[data-sort-v152], #catalogFeedSortV157').length,
          who: [...sheet.querySelectorAll('#catalogCorpSlotV157:not([hidden]) [data-corp-filter-v145]')].map(b => b.textContent.trim()), whoLine: new Set([...sheet.querySelectorAll('[data-corp-filter-v145]')].map(b => Math.round(b.getBoundingClientRect().top))).size,
          toggles: [...sheet.querySelectorAll('#catalogAuctionTools input[type=checkbox]')].map(i => i.closest('label').textContent.trim()), menu: [...document.querySelectorAll('.catalog-menu-v37 > div > *')].map(x => x.tagName + ':' + x.textContent.trim()) };
      }, SHEET);
      check('407 · 390×844: лист «Фильтры» целиком на экране, без прокрутки', look.fits, look.scroll);
      check('407 · строки «Город · Категория · Марка» со значением и стрелкой, бюджет «от — до»', JSON.stringify(look.rows) === JSON.stringify(['Город', 'Категория', 'Марка и характеристики', 'Бюджет, ₽']) && look.category === 'Все категории' && look.brand === 'Любая' && look.arrows && look.city === 'Любой' && look.budget.join() === 'от,до', look);
      check('407 · порядок один: «Новые · Дешевле · Дороже · По шансу» в одну строку, прежнего второго списка нет', look.sort.join() === 'Новые,Дешевле,Дороже,По шансу' && look.sortLine === 1 && look.oldSort === 0, look);
      check('407 · «Кто покупает» и два переключателя торгов — в листе, из «⋯» они ушли', look.who.join() === 'Все,Компании,Частные лица' && look.whoLine === 1 && look.toggles.join() === 'Только активные торги,Заканчиваются за 24 часа' && look.menu.every(x => x.startsWith('BUTTON:')) && look.menu.includes('BUTTON:Мои торги'), look);
      await shot(p, '407-sheet-390');
      await p.fill('#catalogCityV2321', 'Казань'); await p.fill('#catalogMaxV2321', '6000'); await p.click(SHOW);
      const two = await feedIs(p, ['Букет роз']) && await barIs(p, 'Фильтры 2', ['Город: Казань ×', 'Цена до 6 000 ₽ ×']);
      const chips = await p.evaluate(() => { const host = document.getElementById('catalogAppliedFiltersV54'), lum = c => { const [r, g, b] = c.match(/[\d.]+/g).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
        return { where: host.getBoundingClientRect().bottom <= document.querySelector('#catalogRequests [data-wish-id]').getBoundingClientRect().top && host.getBoundingClientRect().top >= document.querySelector('.catalog-tools-v37').getBoundingClientRect().bottom,
          dark: [...host.children].map(b => { const cs = getComputedStyle(b); return [b.className, +lum(cs.backgroundColor).toFixed(2), +lum(cs.color).toFixed(2), Math.round(b.getBoundingClientRect().height)]; }) }; });
      check('407 · два условия — две метки над лентой и «Фильтры 2»', two, await bar(p));
      check('407 · метки тёмные (нажатый чип из набора), над лентой, под поиском, высотой под палец', chips.where && chips.dark.length === 2 && chips.dark.every(([cls, bg, fg, h]) => cls === 'g-chip is-on' && bg < 0.3 && fg > 0.8 && h >= 44), chips);
      await shot(p, '407-chips-390');
      await p.click('#catalogAppliedFiltersV54 > button:nth-child(2)');
      check('407 · «×» у метки снимает условие: одна метка, «Фильтры 1», лента шире', await feedIs(p, ['Букет роз', 'Велосипед детский']) && await barIs(p, 'Фильтры 1', ['Город: Казань ×']), await bar(p));
      await p.click('#catalogAppliedFiltersV54 > button');
      check('407 · сняты все условия: меток нет, на кнопке просто «Фильтры», вся лента', await feedIs(p, ALL) && await barIs(p, 'Фильтры', []), await bar(p));
      await openSheet(p);
      check('407 · лист после снятия меток пуст: город и бюджет очищены', await p.evaluate(() => !document.getElementById('catalogCityV2321').value && !document.getElementById('catalogMaxV2321').value));
      await p.click(SHEET + ' [data-corp-filter-v145="corp"]'); await p.click(SHEET + ' [data-auction-only]');
      await p.click(SHEET + ' .mobile-filter-close');
      check('407 · «Кто покупает» и торги — такие же метки и тот же счёт', await barIs(p, 'Фильтры 2', ['Покупают: компании ×', 'Активные торги ×']), await bar(p));
      await p.click('#catalogAppliedFiltersV54 > button'); await barIs(p, 'Фильтры 1', ['Активные торги ×']); await p.click('#catalogAppliedFiltersV54 > button');
      check('407 · метки «Кто покупает» и торгов снимаются; кнопка и галочка в листе возвращаются', await feedIs(p, ALL) && await barIs(p, 'Фильтры', []) && await p.evaluate(() => document.querySelector('#corpFilterV145 [aria-pressed=true]').dataset.corpFilterV145 === '' && !document.querySelector('#catalogAuctionTools [data-auction-only]').checked), await bar(p));
      await openSheet(p); await p.click('#catalogSortChoicesV2321 [data-sort="chance"]'); await p.click(SHOW);
      await p.waitForFunction(() => /По шансу/.test(document.getElementById('catalogFilterSummary').textContent), null, { timeout: 8000 }).catch(() => {});
      const chance = await p.evaluate(() => ({ f: catalogFilterV2321.sort, feed: catalogFeedV152.state().sort, summary: document.getElementById('catalogFilterSummary').textContent, toggle: document.getElementById('catalogFiltersToggle').textContent.trim(), chips: document.querySelectorAll('#catalogAppliedFiltersV54 > button').length }));
      check('407 · «По шансу» — обычный порядок из того же ряда; порядок не считается условием', chance.f === 'chance' && chance.feed === 'chance' && /По шансу/.test(chance.summary) && chance.toggle === 'Фильтры' && chance.chips === 0, chance);
      await openSheet(p);
      check('407 · лист помнит выбранный порядок', await p.evaluate(() => [...document.querySelectorAll('#catalogSortChoicesV2321 [aria-pressed=true]')].map(b => b.dataset.sort).join() === 'chance'));
      await p.click('#catalogSortChoicesV2321 [data-sort="new"]'); await p.click(SHEET + ' [data-auction-only]'); await p.click(SHEET + ' .mobile-filter-close');
      /* совместная покупка: только её условия */
      await p.evaluate(() => setCatalogKindV60('crowd')); await S.settle(p, 8000, 900);
      const crowdBar = await bar(p);
      await openSheet(p);
      const crowd = await p.evaluate(sel => { const sheet = document.querySelector(sel), seen = x => !!x && x.getClientRects().length > 0;
        return { title: document.getElementById('catalogFilterTitleV2321').textContent, sort: [...document.querySelectorAll('#catalogSortChoicesV2321 button')].map(b => b.textContent.trim()),
          who: seen(sheet.querySelector('#catalogCorpSlotV157')), toggles: seen(sheet.querySelector('#catalogAuctionTools')), rows: [...sheet.querySelectorAll('.frow-v164')].filter(seen).length }; }, SHEET);
      check('407 · совместная покупка: в листе только её условия (нет «По шансу», «Кто покупает», торгов)', crowd.title === 'Фильтры групп' && crowd.sort.join() === 'Новые,Дешевле,Дороже,Скоро завершатся,Почти собраны' && !crowd.who && !crowd.toggles && crowd.rows === 4, crowd);
      check('407 · совместная покупка: условие торгов из «Желаний» не показано меткой и не идёт в счёт', crowdBar.toggle === 'Фильтры' && !crowdBar.chips.length, crowdBar);
      await shot(p, '407-sheet-crowd-390');
      await p.click(SHEET + ' .mobile-filter-close');
      await p.evaluate(() => { auctionFeedFilters.catalog.only = false; setCatalogKindV60('wishes'); });
      check('407 · телефон: ошибок страницы нет', !st.pageErrors.length && !st.unhandled.length, st.pageErrors.concat(st.unhandled));
      await st.ctx.close();
    }
    /* ---------- 407 · 320 px, тёмная тема ---------- */
    {
      const st = await S.openBrowser(browser, { origin, startAs: seller, context: { viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } });
      await st.ctx.addInitScript(() => { try { localStorage.setItem('gimi-theme-v78', 'dark'); } catch { /* хранилище недоступно */ } });
      const p = await st.open();
      await toCatalog(p); await openSheet(p);
      await p.evaluate(() => chooseCatalogCategoryV2321('Пылесосы и уборочная техника')); await p.fill('#catalogCityV2321', 'Екатеринбург'); await p.fill('#catalogMaxV2321', '150000');
      const narrow = await p.evaluate(sel => { const sheet = document.querySelector(sel), box = sheet.querySelector('.mobile-filter-content'), w = box.getBoundingClientRect();
        const inside = [...box.querySelectorAll('.frow-v164, .frow-v164 input, .frow-v164 summary > *, #catalogSortChoicesV2321 button, [data-corp-filter-v145], #catalogAuctionTools label')].filter(x => x.getClientRects().length).every(x => { const r = x.getBoundingClientRect(); return r.left >= w.left - 1 && r.right <= w.right + 1; });
        return { inside, wide: box.scrollWidth <= box.clientWidth + 1, budget: ['catalogMinV2321', 'catalogMaxV2321'].map(id => Math.round(document.getElementById(id).getBoundingClientRect().width)), value: document.getElementById('categoryLabelV149').textContent, dark: document.documentElement.dataset.themeV78 }; }, SHEET);
      check('407 · 320 px, тёмная: строки листа не выходят за край, поля бюджета вмещают сумму', narrow.dark === 'dark' && narrow.inside && narrow.wide && narrow.budget.every(x => x >= 110) && narrow.value === 'Пылесосы и уборочная техника', narrow);
      await shot(p, '407-sheet-320-dark');
      await p.click(SHOW);
      const ok3 = await feedIs(p, ['Пылесос робот']) && await barIs(p, 'Фильтры 3', ['Категория: Пылесосы и уборочная техника ×', 'Город: Екатеринбург ×', 'Цена до 150 000 ₽ ×']);
      const fit = await p.evaluate(() => ({ page: document.documentElement.scrollWidth <= innerWidth, chips: [...document.querySelectorAll('#catalogAppliedFiltersV54 > button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }),
        toggle: (() => { const r = document.getElementById('catalogFiltersToggle').getBoundingClientRect(); return r.right <= innerWidth && r.height >= 44; })() }));
      check('407 · 320 px, тёмная: три условия — три метки и «Фильтры 3», всё в пределах экрана', ok3 && fit.page && fit.chips && fit.toggle, { bar: await bar(p), fit });
      await p.evaluate(() => document.getElementById('catalogAppliedFiltersV54').scrollIntoView({ block: 'center', behavior: 'instant' }));
      await shot(p, '407-chips-320-dark');
      check('407 · 320 px: ошибок страницы нет', !st.pageErrors.length && !st.unhandled.length, st.pageErrors.concat(st.unhandled));
      await st.ctx.close();
    }
    /* ---------- 407 · компьютер: условие из колонки действует сразу ---------- */
    {
      const st = await S.openBrowser(browser, { origin, startAs: seller, desktop: true, context: { viewport: { width: 1280, height: 860 } } }), p = await st.open();
      await toCatalog(p);
      await p.waitForSelector('#catalogSideV159 #catalogCityV2321', { timeout: 10000 });
      const side = await p.evaluate(() => ({ show: document.querySelector('#catalogSideV159 .mobile-filter-footer .btn:last-child').getClientRects().length, reset: document.querySelector('#catalogSideV159 .mobile-filter-footer .btn').textContent.trim() }));
      check('407 · компьютер: в колонке нет кнопки «Показать» — она не нужна, «Сбросить» осталась', side.show === 0 && side.reset === 'Сбросить', side);
      await p.fill('#catalogCityV2321', 'Казань');
      check('407 · компьютер: набрал город — лента изменилась сразу, без кнопки', await feedIs(p, ['Букет роз', 'Велосипед детский']) && await p.evaluate(() => catalogFilterV2321.city === 'Казань' && document.activeElement.id === 'catalogCityV2321'), await p.evaluate(() => JSON.stringify(catalogFilterV2321)));
      await p.click('#catalogSortChoicesV2321 [data-sort="cheap"]');
      await p.waitForFunction(() => [...document.querySelectorAll('#catalogRequests [data-wish-id] h3')].map(x => x.textContent.trim()).join() === 'Букет роз,Велосипед детский', null, { timeout: 8000 }).catch(() => {});
      check('407 · компьютер: порядок «Дешевле» действует сразу', await p.evaluate(() => catalogFilterV2321.sort === 'cheap' && [...document.querySelectorAll('#catalogRequests [data-wish-id] h3')].map(x => x.textContent.trim()).join() === 'Букет роз,Велосипед детский'));
      await p.fill('#catalogMaxV2321', '6000');
      check('407 · компьютер: бюджет «до» действует сразу', await feedIs(p, ['Букет роз']));
      await p.fill('#catalogMinV2321', '9000');
      const bad = await p.waitForFunction(() => document.getElementById('catalogMaxV2321').getAttribute('aria-invalid') === 'true' && /не меньше/.test(document.querySelector('#catalogSideV159 .field-error-v54')?.textContent || ''), null, { timeout: 4000 }).then(() => true, () => false);
      await calm(p);
      check('407 · компьютер: неверный диапазон не применяется, поле говорит почему, лента прежняя', bad && await p.evaluate(() => catalogFilterV2321.min === '' && catalogFilterV2321.max === '6000') && await feedIs(p, ['Букет роз']), await p.evaluate(() => JSON.stringify(catalogFilterV2321)));
      await shot(p, '407-side-1280');
      await p.fill('#catalogMinV2321', '');
      await p.waitForFunction(() => document.getElementById('catalogMaxV2321').getAttribute('aria-invalid') !== 'true', null, { timeout: 4000 }).catch(() => {});
      check('407 · компьютер: исправил сумму — замечание у поля ушло', await p.evaluate(() => document.getElementById('catalogMaxV2321').getAttribute('aria-invalid') !== 'true'));
      await p.click('#catalogAppliedFiltersV54 > button:first-child');
      check('407 · компьютер: «×» у метки города очищает и поле в колонке', await feedIs(p, ['Букет пионов', 'Настольная лампа', 'Букет роз']) && await p.evaluate(() => document.getElementById('catalogCityV2321').value === '' && document.getElementById('catalogMaxV2321').value === '6000'), await p.evaluate(() => [document.getElementById('catalogCityV2321').value, JSON.stringify(catalogFilterV2321)]));
      await p.click('#catalogSideV159 .mobile-filter-footer .btn');
      check('407 · компьютер: «Сбросить» возвращает всю ленту и пустую колонку', await feedIs(p, ALL) && await p.evaluate(() => !document.getElementById('catalogMaxV2321').value && catalogFilterV2321.sort === 'new' && !document.querySelectorAll('#catalogAppliedFiltersV54 > button').length));
      check('407 · компьютер: ошибок страницы нет', !st.pageErrors.length && !st.unhandled.length, st.pageErrors.concat(st.unhandled));
      await st.ctx.close();
    }
    for (const mode of ['все желания загружены', 'каталог больше страницы — поиск на сервере']) {
      if (mode !== 'все желания загружены') S.admin(`set session_replication_role=replica;
        insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,created_at)
        select ${q(buyer.id)}, 'Запас номер ' || g, 'Строка для объёма', 'Другое', 'Пермь', 500 + g, now()+interval '10 days', 'open', now() - ((100 + g) || ' minutes')::interval from generate_series(1, 60) g;
        set session_replication_role=origin`);
      const st = await S.openBrowser(browser, { origin, startAs: seller }), p = await st.open();
      await p.waitForSelector('#homeRequests .card', { timeout: 20000 });
      await p.evaluate(() => navigate('catalog')); await p.waitForSelector('#catalogRequests [data-wish-id]', { timeout: 20000 }); await S.settle(p, 12000, 1200);
      const remote = await p.evaluate(() => remoteV138());
      check(`${mode}: режим поиска тот, что проверяем`, remote === (mode !== 'все желания загружены'), remote);
      const run = async (text, cards, note, extra = () => true) => {
        const r = await ask(p, text), ok = titles(r.cards) === titles([...cards].sort()) && r.note === note && count(r) === cards.length && !/загружено/.test(r.summary) && (cards.length ? !r.empty : r.empty === 'Совпадений нет') && extra(r);
        check(`${mode}: «${text}» → ${cards.length ? cards.length + ' шт.' : 'пусто'}${note ? ', подсказка' : ''}`, ok, r);
      };
      const none = '';
      /* верные запросы: ответ прежний, подсказки нет */
      await run('велосипед', ['Велосипед горный', 'Велосипед детский'], none);
      await run('Велосипед горный', ['Велосипед горный'], none);
      await run('кофемашина', ['Кофемашина рожковая'], none);
      await run('букет', ['Букет пионов', 'Букет роз'], none);
      await run('iphone 15', ['iPhone 15 Pro 256 ГБ'], none);
      await run('айфон', ['iPhone 15 Pro 256 ГБ'], none);
      await run('елка', ['Ёлка искусственная'], none);
      await run('велосипет', ['Велосипед горный', 'Велосипед детский'], none);
      /* опечатки в две буквы */
      await run('велосипида', ['Велосипед горный', 'Велосипед детский'], 'Показаны желания по запросу «велосипед» · Искать «велосипида»');
      await run('кофимашына', ['Кофемашина рожковая'], 'Показаны желания по запросу «кофемашина» · Искать «кофимашына»');
      await run('пылисоз робот', ['Пылесос робот'], 'Показаны желания по запросу «пылесос робот» · Искать «пылисоз робот»');
      /* чужая раскладка */
      await run('rjatvfibyf', ['Кофемашина рожковая'], 'Показаны желания по запросу «кофемашина» · Искать «rjatvfibyf»');
      await run(',ertn', ['Букет пионов', 'Букет роз'], 'Показаны желания по запросу «букет» · Искать «,ertn»');
      await run('шзрщту', ['iPhone 15 Pro 256 ГБ'], 'Показаны желания по запросу «iphone» · Искать «шзрщту»');
      /* цена из слов — в бюджет; ушёл запрос — бюджет вернулся */
      await run('букет до 4000', ['Букет пионов'], 'Показаны желания по запросу «букет» до 4 000 ₽ · Искать «букет до 4000»', r => r.max === '4000' && r.min === '');
      await run('велосипед от 10 тыс', ['Велосипед горный'], 'Показаны желания по запросу «велосипед» от 10 000 ₽ · Искать «велосипед от 10 тыс»', r => r.min === '10000' && r.max === '');
      /* чего не исправляем: модели и слова, на которые ничего не похоже */
      await run('iphone 16', [], none, r => r.max === '' && r.min === '');
      await run('самолёт', [], none);
      /* знаки — обычные символы */
      await run('%', ['Настольная лампа'], none);
      await run('_', ['Ёлка искусственная'], none);
      await run('__', [], none);
      /* отмена исправления одним касанием: показываем как набрано и больше не исправляем этот запрос */
      await ask(p, 'велосипида');
      await p.click('#catalogFixV164 button'); await S.settle(p, 6000, 900);
      const asIs = await state(p);
      check(`${mode}: «Искать как набрано» — пусто, подсказки нет, поле не тронуто`, !asIs.cards.length && asIs.empty === 'Совпадений нет' && !asIs.note && !asIs.fix && await p.inputValue('#search') === 'велосипида', asIs);
      await calm(p);
      check(`${mode}: отменённый запрос повторно не исправляется`, !(await state(p)).note);
      const back = await ask(p, '');
      check(`${mode}: пустой запрос — весь каталог, бюджет не задет`, back.cards.length >= 9 && !back.note && back.min === '' && back.max === '', { n: back.cards.length, note: back.note, min: back.min, max: back.max });
      check(`${mode}: ошибок страницы нет`, !st.pageErrors.length && !st.unhandled.length, st.pageErrors.concat(st.unhandled));
      await st.ctx.close();
    }
  } catch (e) { console.error(e); failed++; }
  finally {
    await browser.close(); server.close();
    S.admin(`set session_replication_role=replica; delete from public.requests where buyer_id = ${q(buyer.id)};
      update public.requests set is_hidden = false where id in (${parked.map(q).join(',') || 'null'}); set session_replication_role=origin`);
  }
  console.log(failed ? `catalog_tools_v164: не пройдено ${failed}` : 'catalog_tools_v164: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
