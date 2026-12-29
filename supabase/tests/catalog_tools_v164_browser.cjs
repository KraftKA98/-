// Новый аудит, каталог: поиск (п. 417), фильтры (п. 407) и жест по строке (п. 426). Только локальный стенд.
// 417: двадцать запросов — верные дают прежний ответ без подсказки; опечатка, чужая раскладка и цена исправляются сами,
//      честно подписаны и отменяются одним касанием; «%» и «_» ищутся буквально, счёт совпадает со списком.
//      Проверяется дважды: когда все желания уже загружены и когда каталог больше одной страницы (поиск на сервере).
// 407: лист «Фильтры» на телефоне 390×844 целиком на экране: строки «Город · Категория · Марка» со значением и стрелкой, бюджет «от — до»,
//      один порядок «Новые · Дешевле · Дороже · По шансу», «Кто покупает» и два переключателя торгов. Два условия — две тёмные метки
//      над лентой и «Фильтры 2»; «×» снимает условие. У совместных покупок — только их условия. 320 px и тёмная тема — без выхода за край.
//      На компьютере условие из колонки действует сразу, без кнопки.
// 807, 813 (аудит 119): цена по одной цифре в каталоге и на главной не блокирует «Показать»; число на кнопке — по только что выбранной категории.
// 426: сдвиг строки каталога влево (касание, вошедший продавец) открывает крупные «Слежу» и «Скрыть» и упруго встаёт на место;
//      после действия — сообщение с «Вернуть»; сердечко на фото — только у отслеживаемых; первый раз строка сама показывает жест.
//      Прокрутка вверх-вниз строки не цепляет, вправо и от края экрана жест не занят, оба действия есть в «⋯»,
//      при «меньше движения» — без пружины и с подсказкой текстом. Касания подаются через CDP: браузер сам решает,
//      прокрутка это или жест (touch-action), как на настоящем экране. Настоящий iPhone этим не заменяется.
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
  /* Меню «⋯» строки: пункты, и в каждый ли можно попасть (строка не обрезает меню, которое выше неё). Возвращает и точку пункта «Следить». */
  const rowMenu = (p, title) => p.evaluate(async t => {
    const c = [...document.querySelectorAll('#catalogRequests > .g-wish--row')].find(x => x.querySelector('h3').textContent.trim() === t);
    /* после «Вернуть» лента переставляет строки с движением (catalog-v76.js): соседняя строка на миг проезжает поверх — ждём, пока строки встанут */
    const stand = () => Promise.all(document.getAnimations().filter(a => a.effect?.target?.closest?.('#catalogRequests') && Number.isFinite(a.effect.getComputedTiming().endTime)).map(a => a.finished.catch(() => null)));
    await stand();
    c.scrollIntoView({ block: 'center', behavior: 'instant' });
    const d = c.querySelector('.wmore-v152'); if (!d.open) d.querySelector('summary').click();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    await stand();
    /* кто перекрыл пункт: цепочка от узла вверх с тем, что влияет на порядок слоёв (для разбора отказа) */
    const chain = el => { const out = []; for (let x = el; x && x !== document.body && out.length < 7; x = x.parentElement) { const cs = getComputedStyle(x); const bits = [cs.position !== 'static' ? cs.position : '', cs.zIndex !== 'auto' ? 'z' + cs.zIndex : '', cs.animationName !== 'none' ? 'anim:' + cs.animationName : '', cs.transform !== 'none' ? 'tf' : '', cs.translate !== 'none' ? 'tr:' + cs.translate : '', cs.opacity !== '1' ? 'op' + cs.opacity : '', cs.contain !== 'none' ? 'contain:' + cs.contain : '', cs.contentVisibility !== 'visible' ? 'cv:' + cs.contentVisibility : '', cs.overflow !== 'visible' ? 'ov:' + cs.overflow : ''].filter(Boolean).join(','); out.push((x.id ? '#' + x.id : '.' + String(x.className).split(' ')[0]) + (x.matches('.g-wish') ? '«' + (x.querySelector('h3')?.textContent.trim().slice(0, 12) || '') + '»' : '') + (bits ? '[' + bits + ']' : '')); } return out.join(' < '); };
    const items = [...d.querySelectorAll('.wmenu-v152 [role=menuitem]')].filter(x => x.getClientRects().length).map(x => { const b = x.getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return { text: x.textContent.trim(), hit: !!hit && x.contains(hit), by: hit && !x.contains(hit) ? chain(hit) : '', x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), follow: x.hasAttribute('data-follow-v164') }; });
    return { items, texts: items.map(x => x.text), reach: items.length > 0 && items.every(x => x.hit), follow: items.find(x => x.follow), above: Math.round(c.getBoundingClientRect().top - d.querySelector('.wmenu-v152').getBoundingClientRect().top), row: chain(d.querySelector('.wmenu-v152')) };
  }, title);
  const SHEET = '.mobile-filter-sheet:has(#catalogCityV2321)', SHOW = SHEET + ' .mobile-filter-footer .btn:not(.ghost)';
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
        const sheet = document.querySelector(sel), box = sheet.querySelector('.mobile-filter-content'), r = sheet.getBoundingClientRect(), show = sheet.querySelector('.mobile-filter-footer .btn:not(.ghost)').getBoundingClientRect();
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
      /* Аудит 119, п. 807: цена набирается по одной цифре — кнопка не застревает серой; п. 813: число считается по выбранной категории, а не по прежней. */
      const shows = (sel, re) => p.waitForFunction(([s, r]) => { const b = document.querySelector(s); return !!b && !b.disabled && new RegExp(r).test(b.textContent); }, [sel, re], { timeout: 6000 }).then(() => true, () => false);
      const blocked = sel => p.waitForFunction(s => { const b = document.querySelector(s); return b.disabled && b.textContent === 'Проверь диапазон' && !!b.parentElement.querySelector('.disabled-note-v54'); }, sel, { timeout: 6000 }).then(() => true, () => false);
      const look807 = sel => p.evaluate(s => { const b = document.querySelector(s); return [b.textContent, b.disabled, b.parentElement.textContent]; }, sel);
      await p.click('#catalogMinV2321'); await p.keyboard.type('20000', { delay: 60 }); await p.click('#catalogMaxV2321'); await p.keyboard.type('5', { delay: 60 });
      const mid = await look807(SHOW);
      check('807 · пока человек печатает «до», кнопка не серая', mid[1] === false && !/Проверь/.test(mid[0]), mid);
      check('807 · остановился на неверном «до» — кнопка серая, под ней пояснение', await blocked(SHOW), await look807(SHOW));
      await p.keyboard.type('0000', { delay: 60 });
      check('807 · диапазон стал верным — «Показать 3 желания», пояснения под кнопкой и у поля нет', await shows(SHOW, '^Показать 3 желания$') && await p.waitForFunction(s => { const b = document.querySelector(s); return !b.parentElement.querySelector('.disabled-note-v54') && !b.closest('.mobile-filter-sheet').querySelector('.field-error-v54:not(:empty)'); }, SHOW, { timeout: 4000 }).then(() => true, () => false), await look807(SHOW));
      await p.click(SHOW);
      check('807 · кнопка нажимается: в ленте те же три желания', await feedIs(p, ['Велосипед горный', 'Кофемашина рожковая', 'Пылесос робот']));
      await openSheet(p); await p.fill('#catalogMaxV2321', '100'); await p.locator('#catalogMaxV2321').blur(); await blocked(SHOW);
      await p.click(SHEET + ' .mobile-filter-footer .btn.ghost');
      check('807 · «Сбросить» после неверного диапазона возвращает кнопку: «Показать 9 желаний»', await shows(SHOW, '^Показать 9 желаний$'), await look807(SHOW));
      await p.click('#categoryV149 > summary');
      const parents = await p.evaluate(() => ({ flowers: categoryGroup('Букеты и цветы')[1], bikes: categoryGroup('Велосипеды')[1] }));
      const pickCat = (name, v) => p.selectOption('#catalogCategoryChipsV2321 [name=' + name + ']', v);
      await pickCat('categoryParent', parents.flowers);
      check('813 · выбран раздел — на кнопке число этого раздела', await shows(SHOW, '^Показать 3 желания$'), await look807(SHOW));
      await pickCat('categoryParent', parents.bikes);
      check('813 · раздел сменили — число нового раздела, а не прежнего', await shows(SHOW, '^Показать 2 желания$'), await look807(SHOW));
      await pickCat('categoryParent', parents.flowers); await shows(SHOW, '^Показать 3 ');
      await pickCat('categoryChild', 'Букеты и цветы');
      check('813 · подкатегория тоже: два букета без ёлки', await shows(SHOW, '^Показать 2 желания$'), await look807(SHOW));
      await p.click(SHOW);
      check('813 · число на кнопке равно числу карточек', await feedIs(p, ['Букет пионов', 'Букет роз']));
      await openSheet(p); await p.click(SHEET + ' .mobile-filter-footer .btn.ghost'); await shows(SHOW, '^Показать 9 '); await p.click(SHOW); await feedIs(p, ALL);
      /* то же окно на главной */
      const HOME = '#homeFiltersV231 .mobile-filter-footer .btn:not(.ghost)';
      await p.evaluate(() => navigate('home')); await p.waitForSelector('#homeRequests .card', { timeout: 20000 });
      await p.evaluate(() => toggleHomeFiltersV231()); await p.waitForSelector(HOME, { state: 'visible' });
      await p.click('#homeMinV231'); await p.keyboard.type('20000', { delay: 60 }); await p.click('#homeMaxV231'); await p.keyboard.type('50000', { delay: 60 });
      check('807 · главная: «от 20000», «до 50000» по одной цифре — «Показать N желаний» и нажимается', await shows(HOME, '^Показать \\d+ желани'), await look807(HOME));
      await p.fill('#homeMaxV231', '100');
      check('807 · главная: неверный диапазон после паузы — серая с пояснением', await blocked(HOME), await look807(HOME));
      await p.fill('#homeMaxV231', '50000');
      check('807 · главная: исправил — кнопка вернулась', await shows(HOME, '^Показать \\d+ желани'), await look807(HOME));
      await p.click(HOME); await p.evaluate(() => { resetHomeFiltersV231(); navigate('catalog'); }); await feedIs(p, ALL);
      await openSheet(p);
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
      const productCalls = [];
      p.on('request',req=>{ if(/rpc\/gimi_catalog_v138/.test(req.url())) productCalls.push(req.postDataJSON()?.p_filter); });

      const side = await p.evaluate(() => ({ show: document.querySelector('#catalogSideV159 .mobile-filter-footer .btn:not(.ghost)').getClientRects().length, reset: document.querySelector('#catalogSideV159 .mobile-filter-footer .btn').textContent.trim() }));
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
      const desk = await p.evaluate(() => ({ hearts: [...document.querySelectorAll('#catalogRequests .wfav-v152')].filter(x => x.getClientRects().length).length, rows: document.querySelectorAll('#catalogRequests > .g-wish--row').length, panel: !!document.querySelector('.wswipe-v164:not([hidden])') }));
      const deskMenu = await rowMenu(p, 'Букет роз');
      check('426 · компьютер: жеста нет, сердечко на фото у каждой строки, «Следить» и «Скрыть из ленты» — в «⋯»', desk.rows === 9 && desk.hearts === 9 && deskMenu.texts.includes('Следить') && deskMenu.texts.includes('Скрыть из ленты') && !desk.panel, { desk, menu: deskMenu.texts });
      check('426 · компьютер: меню «⋯» строка не обрезает, в каждый пункт можно попасть', deskMenu.reach, deskMenu);
      await p.keyboard.press('Escape');
      check('907 · компьютер: нет запросов каталога с пустым product', productCalls.every(f=>!f?.product || f.product.brands.length || f.product.model || Object.values(f.product.details).some(Boolean)),productCalls);
      check('407 · компьютер: ошибок страницы нет', !st.pageErrors.length && !st.unhandled.length, st.pageErrors.concat(st.unhandled));
      await st.ctx.close();
    }
    /* ---------- 426 · сдвиг строки: телефон 390×844, касания ---------- */
    const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
    const touches = async p => { const cdp = await p.context().newCDPSession(p), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
      return async (x1, y1, x2, y2, steps = 8, hold = 0) => { await send('touchStart', [{ x: x1, y: y1 }]); if (hold) await p.evaluate(ms => new Promise(r => setTimeout(r, ms)), hold); for (let i = 1; i <= steps; i++) { await send('touchMove', [{ x: x1 + (x2 - x1) * i / steps, y: y1 + (y2 - y1) * i / steps }]); await p.evaluate(() => new Promise(r => requestAnimationFrame(() => r()))); } await send('touchEnd', []); }; };
    const rowBox = (p, title) => p.evaluate(t => { const c = [...document.querySelectorAll('#catalogRequests > .g-wish--row')].find(x => x.querySelector('h3').textContent.trim() === t); c.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, id: c.dataset.wishId }; }, title);
    const swipeState = (p, title) => p.evaluate(t => { const c = [...document.querySelectorAll('#catalogRequests > .g-wish--row')].find(x => x.querySelector('h3').textContent.trim() === t), panel = document.querySelector('.wswipe-v164'), seen = x => !!x && x.getClientRects().length > 0;
      return { shift: c ? getComputedStyle(c).translate : 'нет строки', moved: [...document.querySelectorAll('#catalogRequests > .g-wish--row')].filter(x => x.style.translate).length, panel: seen(panel) && !panel.hidden && panel.getBoundingClientRect().width > 1 ? [...panel.children].map(b => { const r = b.getBoundingClientRect(); return [b.textContent.trim(), Math.round(r.width), Math.round(r.height), b.getAttribute('aria-pressed')]; }) : null,
        y: Math.round(scrollY), x: Math.round(scrollX), heart: seen(c?.querySelector('.wfav-v152')), saved: c ? favorites.has(c.dataset.wishId) : null, undo: (() => { const u = document.querySelector('.undo-v57'); return u ? [u.querySelector('span').textContent, u.querySelector('button').textContent] : null; })() }; }, title);
    const settled = (p, title, want) => p.waitForFunction(([t, w]) => { const c = [...document.querySelectorAll('#catalogRequests > .g-wish--row')].find(x => x.querySelector('h3').textContent.trim() === t); const now = getComputedStyle(c).translate; return !!c && (w === 'none' ? !c.style.translate && /^(none|0px)$/.test(now) : now === w) && !c.getAnimations().length; }, [title, want], { timeout: 4000 }).then(() => true, () => false);
    /* Открыть кнопки у нужной строки. Лента после действий дорисовывается (статусы строк приходят позже) и строки сдвигаются,
       поэтому ждём покоя, меряем и проверяем, что сдвинулась именно эта строка; случайно задетую соседнюю закрывает прокрутка на точку. */
    const openRow = async (p, drag, title) => { for (let i = 0; i < 3; i++) { await S.settle(p, 6000, 700); const b = await rowBox(p, title); await drag(300, b.y + 60, 150, b.y + 64); if (await settled(p, title, '-164px')) return b; await p.evaluate(() => scrollBy(0, 2)); } return rowBox(p, title); };
    const watchHint = p => p.evaluate(() => new Promise(done => { const t0 = performance.now(); let far = 0, back = false; const tick = () => { const c = [...document.querySelectorAll('#catalogRequests > .g-wish--row')].find(x => x.style.translate), x = c ? Math.abs(parseFloat(getComputedStyle(c).translate) || 0) : 0;
      if (x > far) far = x; if (far > 20 && !c) back = true; if (back || performance.now() - t0 > 6000) done({ far: Math.round(far), back, flag: localStorage.getItem('gimmi-swipe-hint-v164'), toast: document.getElementById('toast').textContent }); else requestAnimationFrame(tick); }; tick(); }));
    {
      const st = await S.openBrowser(browser, { origin, startAs: seller, context: PHONE }), p = await st.open();
      await p.waitForSelector('#homeRequests .card', { timeout: 20000 }); await p.evaluate(() => navigate('catalog')); await p.waitForSelector('#catalogRequests > .g-wish--row', { timeout: 20000 });
      const hint = await watchHint(p);
      check('426 · первый раз жест показывает сама строка: сдвинулась и встала на место, один раз', hint.far >= 40 && hint.far <= 90 && hint.back && hint.flag === '1', hint);
      await S.settle(p, 8000, 900);
      const drag = await touches(p);
      const hearts = await p.evaluate(() => ({ shown: [...document.querySelectorAll('#catalogRequests .wfav-v152')].filter(x => x.getClientRects().length).length, all: document.querySelectorAll('#catalogRequests .wfav-v152').length }));
      check('426 · сердечка на фото нет, пока не следишь (фото чистое)', hearts.all >= 9 && hearts.shown === 0, hearts);
      await S.settle(p, 6000, 700);
      let b = await rowBox(p, 'Букет роз');
      const y0 = (await swipeState(p, 'Букет роз')).y;
      await drag(200, b.y + 40, 204, b.y - 220);
      await p.waitForFunction(y => Math.abs(scrollY - y) > 100, y0, { timeout: 4000 }).catch(() => {});
      const scrolled = await swipeState(p, 'Букет роз');
      check('426 · прокрутка вверх-вниз по строкам листает страницу и строки не цепляет', Math.abs(scrolled.y - y0) > 100 && scrolled.moved === 0 && !scrolled.panel, { y0, scrolled });
      b = await rowBox(p, 'Букет роз');
      await drag(150, b.y + 60, 300, b.y + 62);
      const right = await swipeState(p, 'Букет роз');
      check('426 · вправо жест не занят: строка на месте', right.moved === 0 && !right.panel && right.x === 0, right);
      await drag(8, b.y + 60, 200, b.y + 62); const edgeL = await swipeState(p, 'Букет роз');
      await drag(384, b.y + 60, 200, b.y + 62); const edgeR = await swipeState(p, 'Букет роз');
      check('426 · касание от края экрана не берём — там системные «назад» и «вперёд»', edgeL.moved === 0 && !edgeL.panel && edgeR.moved === 0 && !edgeR.panel, { edgeL, edgeR });
      await drag(300, b.y + 60, 270, b.y + 61, 8);
      check('426 · короткое движение — не жест: строка упруго возвращается', await settled(p, 'Букет роз', 'none') && !(await swipeState(p, 'Букет роз')).panel, await swipeState(p, 'Букет роз'));
      b = await openRow(p, drag, 'Букет роз');
      const opened = await settled(p, 'Букет роз', '-164px'), open = await swipeState(p, 'Букет роз');
      check('426 · сдвиг влево открывает две крупные кнопки «Слежу» и «Скрыть»', opened && open.panel && open.panel.map(x => x[0]).join() === 'Слежу,Скрыть' && open.panel.every(x => x[1] >= 64 && x[2] >= 100) && open.moved === 1 && open.x === 0, open);
      await shot(p, '426-open-390');
      const other = await p.evaluate(() => { const r = [...document.querySelectorAll('#catalogRequests > .g-wish--row')].find(x => !x.style.translate && x.getBoundingClientRect().top > 120 && x.getBoundingClientRect().top < innerHeight - 220).getBoundingClientRect(); return { x: r.left + 30, y: r.top + 12 }; });
      await p.touchscreen.tap(other.x, other.y);
      check('426 · касание мимо закрывает кнопки и ничего не открывает, строка встаёт на место', await settled(p, 'Букет роз', 'none') && await p.waitForFunction(() => document.querySelector('.wswipe-v164').hidden, null, { timeout: 3000 }).then(() => true, () => false) && await p.evaluate(() => !document.getElementById('overlay').classList.contains('show') && !document.querySelector('#overlay.show, .wmore-v152[open]')), await swipeState(p, 'Букет роз'));
      b = await openRow(p, drag, 'Букет роз');
      await p.touchscreen.tap(60, b.y + 30);
      check('426 · касание самой сдвинутой строки тоже только закрывает кнопки', await settled(p, 'Букет роз', 'none') && await p.evaluate(() => !document.querySelector('#overlay.show')), await swipeState(p, 'Букет роз'));
      /* долгое касание мимо (палец лежит дольше, чем живёт защита от случайного нажатия): тоже только закрывает кнопки */
      b = await openRow(p, drag, 'Букет роз');
      const slow = await p.evaluate(() => { const r = [...document.querySelectorAll('#catalogRequests > .g-wish--row')].find(x => !x.style.translate && x.getBoundingClientRect().top > 120 && x.getBoundingClientRect().top < innerHeight - 220).getBoundingClientRect(); return { x: r.left + 64, y: r.top + 40 }; });
      await drag(slow.x, slow.y, slow.x, slow.y, 0, 420);
      await calm(p);
      check('426 · долгое касание мимо тоже только закрывает кнопки: желание под пальцем не открывается', await settled(p, 'Букет роз', 'none') && await p.evaluate(() => document.querySelector('.wswipe-v164').hidden && !document.querySelector('#overlay.show, .wmore-v152[open]')), await p.evaluate(() => ({ overlay: !!document.querySelector('#overlay.show'), panelHidden: document.querySelector('.wswipe-v164').hidden })));
      if (await p.evaluate(() => !!document.querySelector('#overlay.show'))) await p.evaluate(() => closeModal());
      /* «Слежу» → сердечко и «Вернуть» */
      b = await openRow(p, drag, 'Букет роз');
      await p.click('.wswipe-v164 [data-action="swipe-follow"]');
      await p.waitForFunction(() => !!document.querySelector('.undo-v57'), null, { timeout: 8000 }).catch(() => {});
      const follow = await swipeState(p, 'Букет роз');
      check('426 · «Слежу»: желание в избранном, сердечко появилось только у него, сообщение с «Вернуть»', follow.saved === true && follow.heart && follow.undo?.join('|') === 'Слежу за желанием|Вернуть' && !follow.panel && await p.evaluate(() => [...document.querySelectorAll('#catalogRequests .wfav-v152')].filter(x => x.getClientRects().length).length === 1), follow);
      await shot(p, '426-follow-390');
      await p.click('.undo-v57 button');
      await p.waitForFunction(id => !favorites.has(id), b.id, { timeout: 8000 }).catch(() => {});
      const unfollow = await swipeState(p, 'Букет роз');
      check('426 · «Вернуть» после «Слежу» снимает отслеживание, сердечко уходит', unfollow.saved === false && !unfollow.heart, unfollow);
      /* «Скрыть» → строка ушла, «Вернуть» возвращает */
      await p.evaluate(() => document.querySelector('.undo-v57 button')?.closest('.undo-v57').remove());
      b = await openRow(p, drag, 'Букет роз');
      await p.click('.wswipe-v164 [data-action="swipe-hide"]');
      const hiddenOk = await feedIs(p, ALL.filter(x => x !== 'Букет роз')) && await p.waitForFunction(() => /Желание скрыто/.test(document.querySelector('.undo-v57')?.textContent || ''), null, { timeout: 8000 }).then(() => true, () => false);
      const bar2 = await p.evaluate(() => { const u = document.querySelector('.undo-v57'); return u && [u.querySelector('span').textContent, u.querySelector('button').textContent]; });
      check('426 · «Скрыть»: строка ушла из ленты, сообщение с «Вернуть»', hiddenOk && bar2?.[1] === 'Вернуть' && await p.evaluate(() => document.querySelector('.wswipe-v164').hidden), { bar2, hiddenOk, panel: await p.evaluate(() => document.querySelector('.wswipe-v164').hidden), feed: await p.$$eval('#catalogRequests [data-wish-id] h3', a => a.map(x => x.textContent.trim())) });
      await shot(p, '426-hidden-390');
      await p.click('.undo-v57 button');
      check('426 · «Вернуть» возвращает скрытое желание в ленту', await feedIs(p, ALL));
      /* без жеста: оба действия в «⋯» */
      await rowBox(p, 'Букет роз');
      const menu = await rowMenu(p, 'Букет роз');
      check('426 · оба действия остаются в «⋯»: «Следить» и «Скрыть из ленты»', menu.texts.includes('Следить') && menu.texts.includes('Скрыть из ленты'), menu.texts);
      check('426 · меню «⋯» выше короткой строки: строка его не обрезает, в каждый пункт можно попасть', menu.above > 0 && menu.reach, menu);
      await p.mouse.click(menu.follow.x, menu.follow.y);
      await p.waitForFunction(id => favorites.has(id), b.id, { timeout: 8000 }).catch(() => {});
      const viaMenu = await swipeState(p, 'Букет роз');
      const menu2 = await p.evaluate(() => [...document.querySelectorAll('#catalogRequests > .g-wish--row')].find(x => x.querySelector('h3').textContent.trim() === 'Букет роз').querySelector('.wmenu-v152 [data-follow-v164]').textContent.trim());
      check('426 · «Следить» из «⋯» делает то же: избранное и сердечко; пункт становится «Не следить»', viaMenu.saved === true && viaMenu.heart && menu2 === 'Не следить', { viaMenu, menu2 });
      b = await openRow(p, drag, 'Букет роз');
      check('426 · у отслеживаемого кнопка «Слежу» показана нажатой', (await swipeState(p, 'Букет роз')).panel?.[0]?.[3] === 'true', await swipeState(p, 'Букет роз'));
      await p.click('.wswipe-v164 [data-action="swipe-follow"]');
      await p.waitForFunction(id => !favorites.has(id), b.id, { timeout: 8000 }).catch(() => {});
      check('426 · повторное «Слежу» снимает отслеживание (с «Вернуть»)', await p.evaluate(id => !favorites.has(id) && document.querySelector('.undo-v57 button')?.textContent === 'Вернуть', b.id));
      /* п. 401: после обновления страница остаётся в каталоге — главную не ждём */
      await p.reload(); await p.waitForFunction(() => typeof navigate === 'function' && [...document.querySelectorAll('#homeRequests .card, #catalogRequests > .g-wish--row')].some(x => x.offsetParent), null, { timeout: 20000 }); await p.evaluate(() => { if (mode !== 'catalog') navigate('catalog'); }); await p.waitForSelector('#catalogRequests > .g-wish--row', { timeout: 20000 });
      const again = await p.evaluate(() => new Promise(done => { const t0 = performance.now(); let seen = false; const tick = () => { if ([...document.querySelectorAll('#catalogRequests > .g-wish--row')].some(x => x.style.translate)) seen = true; if (performance.now() - t0 > 2600) done(seen); else requestAnimationFrame(tick); }; tick(); }));
      check('426 · во второй раз подсказка жеста не повторяется', again === false);
      check('426 · телефон: ошибок страницы нет', !st.pageErrors.length && !st.unhandled.length, st.pageErrors.concat(st.unhandled));
      await st.ctx.close();
    }
    /* меньше движения: без пружины, подсказка — текстом */
    {
      const st = await S.openBrowser(browser, { origin, startAs: seller, context: { ...PHONE, reducedMotion: 'reduce' } }), p = await st.open();
      await p.waitForSelector('#homeRequests .card', { timeout: 20000 }); await p.evaluate(() => navigate('catalog')); await p.waitForSelector('#catalogRequests > .g-wish--row', { timeout: 20000 });
      const calmHint = await p.waitForFunction(() => /Сдвинь строку влево/.test(document.getElementById('toast').textContent) && ![...document.querySelectorAll('#catalogRequests > .g-wish--row')].some(x => x.style.translate), null, { timeout: 6000 }).then(() => true, () => false);
      check('426 · «меньше движения»: подсказка текстом, строка не двигается сама', calmHint, await p.evaluate(() => document.getElementById('toast').textContent));
      await S.settle(p, 8000, 900);
      const drag = await touches(p), b = await rowBox(p, 'Букет роз');
      await drag(300, b.y + 60, 150, b.y + 64);
      const still = await p.evaluate(() => { const c = [...document.querySelectorAll('#catalogRequests > .g-wish--row')].find(x => x.style.translate); return c && { shift: getComputedStyle(c).translate, transition: c.style.transition, anim: c.getAnimations().length, panel: document.querySelector('.wswipe-v164').style.transition }; });
      check('426 · «меньше движения»: кнопки открываются сразу, без пружины', !!still && still.shift === '-164px' && /none/.test(still.transition) && still.anim === 0 && /none/.test(still.panel), still);
      check('426 · «меньше движения»: ошибок страницы нет', !st.pageErrors.length && !st.unhandled.length, st.pageErrors.concat(st.unhandled));
      await st.ctx.close();
    }
    /* гость: жеста нет («Скрыть» ему недоступно), сердечко остаётся на фото */
    {
      const st = await S.openBrowser(browser, { origin, context: PHONE }), p = await st.open();
      await p.waitForSelector('#homeRequests .card', { timeout: 20000 }); await p.evaluate(() => navigate('catalog')); await p.waitForSelector('#catalogRequests > .g-wish--row', { timeout: 20000 }); await S.settle(p, 8000, 900);
      const drag = await touches(p), b = await rowBox(p, 'Букет роз');
      await drag(300, b.y + 60, 150, b.y + 64);
      const guest = await p.evaluate(() => ({ moved: [...document.querySelectorAll('#catalogRequests > .g-wish--row')].filter(x => x.style.translate).length, panel: !!document.querySelector('.wswipe-v164:not([hidden])'), hearts: [...document.querySelectorAll('#catalogRequests .wfav-v152')].filter(x => x.getClientRects().length).length, flag: localStorage.getItem('gimmi-swipe-hint-v164') }));
      check('426 · гость: жеста и подсказки нет, сердечко на фото остаётся', guest.moved === 0 && !guest.panel && guest.hearts >= 9 && !guest.flag, guest);
      check('426 · гость: ошибок страницы нет', !st.pageErrors.length && !st.unhandled.length, st.pageErrors.concat(st.unhandled));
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
      /* аудит 116, п. 670: слова «тысяч», число словом и множитель у обеих сумм — как в форме и голосом */
      await run('велосипед до 20 тысяч', ['Велосипед детский'], 'Показаны желания по запросу «велосипед» до 20 000 ₽ · Искать «велосипед до 20 тысяч»', r => r.max === '20000' && r.min === '');
      await run('велосипед от 30 до 50 тысяч', ['Велосипед горный'], 'Показаны желания по запросу «велосипед» от 30 000 ₽ до 50 000 ₽ · Искать «велосипед от 30 до 50 тысяч»', r => r.max === '50000' && r.min === '30000');
      await run('букет до четырёх тысяч', ['Букет пионов'], 'Показаны желания по запросу «букет» до 4 000 ₽ · Искать «букет до четырёх тысяч»', r => r.max === '4000');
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
